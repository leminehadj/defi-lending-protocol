// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC20Metadata} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IPriceOracle} from "./interfaces/IPriceOracle.sol";

/// @title Aurelius Lending Pool
/// @notice Multi-asset, overcollateralized lending with index-based interest accounting.
/// @dev Reference implementation only. This contract has not received a production security audit.
contract AureliusLendingPool is Ownable, Pausable, ReentrancyGuard {
    using SafeERC20 for IERC20;

    uint256 public constant WAD = 1e18;
    uint256 public constant RAY = 1e27;
    uint256 public constant BPS = 10_000;
    uint256 public constant SECONDS_PER_YEAR = 365 days;
    uint256 public constant MAX_PRICE_AGE = 1 hours;
    uint256 public constant MIN_HEALTH_FACTOR = WAD;
    uint256 public constant CLOSE_FACTOR_BPS = 5_000;

    struct ReserveConfig {
        uint16 loanToValueBps;
        uint16 liquidationThresholdBps;
        uint16 liquidationBonusBps;
        uint16 reserveFactorBps;
        uint64 baseRatePerYear;
        uint64 slopePerYear;
        bool active;
    }

    struct ReserveData {
        uint128 supplyIndex;
        uint128 borrowIndex;
        uint128 totalSupplyShares;
        uint128 totalBorrowShares;
        uint128 accruedToTreasury;
        uint64 lastUpdate;
    }

    struct AccountData {
        uint256 collateralUsd;
        uint256 debtUsd;
        uint256 borrowCapacityUsd;
        uint256 availableBorrowsUsd;
        uint256 healthFactor;
    }

    IPriceOracle public immutable oracle;
    address public treasury;
    address[] private reserveList;

    mapping(address asset => ReserveConfig) public reserveConfigs;
    mapping(address asset => ReserveData) public reserveData;
    mapping(address asset => bool) public isListed;
    mapping(address user => mapping(address asset => uint256)) public supplyShares;
    mapping(address user => mapping(address asset => uint256)) public borrowShares;
    mapping(address user => mapping(address asset => bool)) public collateralEnabled;

    error ZeroAddress();
    error ZeroAmount();
    error ReserveAlreadyListed();
    error ReserveNotActive();
    error InvalidConfiguration();
    error UnsupportedDecimals();
    error InsufficientBalance();
    error InsufficientLiquidity();
    error BorrowCapacityExceeded();
    error CollateralNotEnabled();
    error HealthFactorTooLow();
    error PositionHealthy();
    error StalePrice(address asset);
    error InvalidPrice(address asset);
    error TransferMismatch();
    error CastOverflow();

    event ReserveAdded(address indexed asset);
    event ReserveConfigurationUpdated(address indexed asset);
    event Supplied(address indexed asset, address indexed user, uint256 assets, uint256 shares);
    event Withdrawn(address indexed asset, address indexed user, uint256 assets, uint256 shares);
    event Borrowed(address indexed asset, address indexed user, uint256 assets, uint256 shares);
    event Repaid(address indexed asset, address indexed payer, address indexed borrower, uint256 assets, uint256 shares);
    event CollateralStatusChanged(address indexed user, address indexed asset, bool enabled);
    event InterestAccrued(address indexed asset, uint256 supplyIndex, uint256 borrowIndex, uint256 treasuryAccrual);
    event Liquidated(
        address indexed liquidator,
        address indexed borrower,
        address indexed debtAsset,
        address collateralAsset,
        uint256 repaid,
        uint256 collateralSeized
    );
    event TreasuryUpdated(address indexed previousTreasury, address indexed newTreasury);
    event TreasuryClaimed(address indexed asset, uint256 amount);

    constructor(IPriceOracle oracle_, address treasury_, address initialOwner) Ownable(initialOwner) {
        if (address(oracle_) == address(0) || treasury_ == address(0) || initialOwner == address(0)) {
            revert ZeroAddress();
        }
        oracle = oracle_;
        treasury = treasury_;
    }

    function addReserve(address asset, ReserveConfig calldata config) external onlyOwner {
        if (asset == address(0)) revert ZeroAddress();
        if (isListed[asset]) revert ReserveAlreadyListed();
        if (IERC20Metadata(asset).decimals() > 18) revert UnsupportedDecimals();
        _validateConfig(config);

        isListed[asset] = true;
        reserveConfigs[asset] = config;
        reserveData[asset] = ReserveData({
            supplyIndex: uint128(RAY),
            borrowIndex: uint128(RAY),
            totalSupplyShares: 0,
            totalBorrowShares: 0,
            accruedToTreasury: 0,
            lastUpdate: uint64(block.timestamp)
        });
        reserveList.push(asset);
        emit ReserveAdded(asset);
    }

    function setReserveConfig(address asset, ReserveConfig calldata config) external onlyOwner {
        if (!isListed[asset]) revert ReserveNotActive();
        _validateConfig(config);
        accrueInterest(asset);
        reserveConfigs[asset] = config;
        emit ReserveConfigurationUpdated(asset);
    }

    function setTreasury(address newTreasury) external onlyOwner {
        if (newTreasury == address(0)) revert ZeroAddress();
        emit TreasuryUpdated(treasury, newTreasury);
        treasury = newTreasury;
    }

    function setPaused(bool paused) external onlyOwner {
        paused ? _pause() : _unpause();
    }

    function claimTreasury(address asset, uint256 amount) external nonReentrant {
        if (msg.sender != treasury && msg.sender != owner()) revert OwnableUnauthorizedAccount(msg.sender);
        accrueInterest(asset);
        ReserveData storage reserve = reserveData[asset];
        if (amount == 0 || amount > reserve.accruedToTreasury) revert InsufficientBalance();
        reserve.accruedToTreasury -= uint128(amount);
        IERC20(asset).safeTransfer(treasury, amount);
        emit TreasuryClaimed(asset, amount);
    }

    function supply(address asset, uint256 assets) external nonReentrant whenNotPaused returns (uint256 shares) {
        _requireActive(asset);
        if (assets == 0) revert ZeroAmount();
        accrueInterest(asset);
        ReserveData storage reserve = reserveData[asset];
        shares = Math.mulDiv(assets, RAY, reserve.supplyIndex);
        if (shares == 0) revert ZeroAmount();

        _pullExact(asset, msg.sender, assets);

        reserve.totalSupplyShares = _toUint128(uint256(reserve.totalSupplyShares) + shares);
        supplyShares[msg.sender][asset] += shares;
        emit Supplied(asset, msg.sender, assets, shares);
    }

    function withdraw(address asset, uint256 assets) external nonReentrant whenNotPaused returns (uint256 shares) {
        _requireActive(asset);
        if (assets == 0) revert ZeroAmount();
        accrueInterest(asset);
        ReserveData storage reserve = reserveData[asset];
        shares = Math.mulDiv(assets, RAY, reserve.supplyIndex, Math.Rounding.Ceil);
        if (shares > supplyShares[msg.sender][asset]) revert InsufficientBalance();
        if (assets > availableLiquidity(asset)) revert InsufficientLiquidity();

        supplyShares[msg.sender][asset] -= shares;
        reserve.totalSupplyShares -= uint128(shares);
        if (collateralEnabled[msg.sender][asset] && getAccountData(msg.sender).healthFactor < MIN_HEALTH_FACTOR) {
            revert HealthFactorTooLow();
        }

        IERC20(asset).safeTransfer(msg.sender, assets);
        emit Withdrawn(asset, msg.sender, assets, shares);
    }

    function setUseAsCollateral(address asset, bool enabled) external whenNotPaused {
        _requireActive(asset);
        if (enabled && supplyShares[msg.sender][asset] == 0) revert InsufficientBalance();
        collateralEnabled[msg.sender][asset] = enabled;
        if (!enabled && getAccountData(msg.sender).healthFactor < MIN_HEALTH_FACTOR) revert HealthFactorTooLow();
        emit CollateralStatusChanged(msg.sender, asset, enabled);
    }

    function borrow(address asset, uint256 assets) external nonReentrant whenNotPaused returns (uint256 shares) {
        _requireActive(asset);
        if (assets == 0) revert ZeroAmount();
        accrueInterest(asset);
        if (assets > availableLiquidity(asset)) revert InsufficientLiquidity();
        ReserveData storage reserve = reserveData[asset];
        shares = Math.mulDiv(assets, RAY, reserve.borrowIndex, Math.Rounding.Ceil);

        reserve.totalBorrowShares = _toUint128(uint256(reserve.totalBorrowShares) + shares);
        borrowShares[msg.sender][asset] += shares;
        AccountData memory account = getAccountData(msg.sender);
        if (account.healthFactor < MIN_HEALTH_FACTOR) revert HealthFactorTooLow();
        if (account.debtUsd > account.borrowCapacityUsd) revert BorrowCapacityExceeded();

        IERC20(asset).safeTransfer(msg.sender, assets);
        emit Borrowed(asset, msg.sender, assets, shares);
    }

    function repay(address asset, uint256 assets) external nonReentrant returns (uint256 repaid) {
        return _repay(asset, msg.sender, assets);
    }

    function repayFor(address asset, address borrower, uint256 assets) external nonReentrant returns (uint256 repaid) {
        if (borrower == address(0)) revert ZeroAddress();
        return _repay(asset, borrower, assets);
    }

    function liquidate(
        address borrower,
        address debtAsset,
        address collateralAsset,
        uint256 requestedRepay
    ) external nonReentrant whenNotPaused returns (uint256 repaid, uint256 collateralSeized) {
        _requireActive(debtAsset);
        _requireActive(collateralAsset);
        if (borrower == address(0)) revert ZeroAddress();
        if (requestedRepay == 0) revert ZeroAmount();
        if (!collateralEnabled[borrower][collateralAsset]) revert CollateralNotEnabled();
        if (supplyShares[borrower][collateralAsset] == 0) revert InsufficientBalance();
        accrueInterest(debtAsset);
        if (debtAsset != collateralAsset) accrueInterest(collateralAsset);
        if (getAccountData(borrower).healthFactor >= MIN_HEALTH_FACTOR) revert PositionHealthy();

        ReserveData storage debtReserve = reserveData[debtAsset];
        uint256 debt = borrowBalanceOf(borrower, debtAsset);
        repaid = Math.min(requestedRepay, Math.mulDiv(debt, CLOSE_FACTOR_BPS, BPS));
        uint256 debtSharesToBurn = Math.mulDiv(repaid, RAY, debtReserve.borrowIndex);
        if (debtSharesToBurn == 0) revert ZeroAmount();

        (uint256 debtPrice,) = _validatedPrice(debtAsset);
        (uint256 collateralPrice,) = _validatedPrice(collateralAsset);
        uint256 debtValueUsd = Math.mulDiv(repaid, debtPrice, _unit(debtAsset));
        uint256 baseCollateral = Math.mulDiv(debtValueUsd, _unit(collateralAsset), collateralPrice);
        collateralSeized = Math.mulDiv(
            baseCollateral,
            BPS + reserveConfigs[collateralAsset].liquidationBonusBps,
            BPS
        );

        ReserveData storage collateralReserve = reserveData[collateralAsset];
        uint256 collateralSharesToBurn = Math.mulDiv(
            collateralSeized,
            RAY,
            collateralReserve.supplyIndex,
            Math.Rounding.Ceil
        );
        uint256 borrowerCollateralShares = supplyShares[borrower][collateralAsset];
        if (collateralSharesToBurn > borrowerCollateralShares) {
            collateralSharesToBurn = borrowerCollateralShares;
            collateralSeized = Math.mulDiv(collateralSharesToBurn, collateralReserve.supplyIndex, RAY);
        }

        _pullExact(debtAsset, msg.sender, repaid);
        borrowShares[borrower][debtAsset] -= debtSharesToBurn;
        debtReserve.totalBorrowShares -= uint128(debtSharesToBurn);
        supplyShares[borrower][collateralAsset] -= collateralSharesToBurn;
        collateralReserve.totalSupplyShares -= uint128(collateralSharesToBurn);
        IERC20(collateralAsset).safeTransfer(msg.sender, collateralSeized);

        emit Liquidated(msg.sender, borrower, debtAsset, collateralAsset, repaid, collateralSeized);
    }

    function accrueInterest(address asset) public {
        if (!isListed[asset]) revert ReserveNotActive();
        ReserveData storage reserve = reserveData[asset];
        uint256 elapsed = block.timestamp - reserve.lastUpdate;
        if (elapsed == 0) return;
        reserve.lastUpdate = uint64(block.timestamp);
        if (reserve.totalBorrowShares == 0) return;

        uint256 borrowed = Math.mulDiv(reserve.totalBorrowShares, reserve.borrowIndex, RAY);
        uint256 supplied = Math.mulDiv(reserve.totalSupplyShares, reserve.supplyIndex, RAY);
        uint256 utilization = supplied == 0 ? 0 : Math.min(Math.mulDiv(borrowed, WAD, supplied), WAD);
        ReserveConfig memory config = reserveConfigs[asset];
        uint256 borrowRate = uint256(config.baseRatePerYear) + Math.mulDiv(config.slopePerYear, utilization, WAD);
        uint256 borrowFactor = Math.mulDiv(borrowRate, elapsed, SECONDS_PER_YEAR);
        uint256 borrowInterest = Math.mulDiv(borrowed, borrowFactor, WAD);
        uint256 treasuryAccrual = Math.mulDiv(borrowInterest, config.reserveFactorBps, BPS);

        uint256 newBorrowIndex = uint256(reserve.borrowIndex) + Math.mulDiv(reserve.borrowIndex, borrowFactor, WAD);
        uint256 supplierInterest = borrowInterest - treasuryAccrual;
        uint256 newSupplyIndex = supplied == 0
            ? reserve.supplyIndex
            : uint256(reserve.supplyIndex) + Math.mulDiv(reserve.supplyIndex, supplierInterest, supplied);
        reserve.borrowIndex = _toUint128(newBorrowIndex);
        reserve.supplyIndex = _toUint128(newSupplyIndex);
        reserve.accruedToTreasury = _toUint128(uint256(reserve.accruedToTreasury) + treasuryAccrual);
        emit InterestAccrued(asset, newSupplyIndex, newBorrowIndex, treasuryAccrual);
    }

    function currentRates(address asset) external view returns (uint256 supplyRate, uint256 borrowRate) {
        ReserveConfig memory config = reserveConfigs[asset];
        uint256 supplied = totalSupplyAssets(asset);
        uint256 utilization = supplied == 0 ? 0 : Math.min(Math.mulDiv(totalBorrowAssets(asset), WAD, supplied), WAD);
        borrowRate = uint256(config.baseRatePerYear) + Math.mulDiv(config.slopePerYear, utilization, WAD);
        supplyRate = Math.mulDiv(
            Math.mulDiv(borrowRate, utilization, WAD),
            BPS - config.reserveFactorBps,
            BPS
        );
    }

    function totalSupplyAssets(address asset) public view returns (uint256) {
        return Math.mulDiv(reserveData[asset].totalSupplyShares, _previewSupplyIndex(asset), RAY);
    }

    function totalBorrowAssets(address asset) public view returns (uint256) {
        return Math.mulDiv(
            reserveData[asset].totalBorrowShares,
            _previewBorrowIndex(asset),
            RAY,
            Math.Rounding.Ceil
        );
    }

    function availableLiquidity(address asset) public view returns (uint256) {
        uint256 balance = IERC20(asset).balanceOf(address(this));
        uint256 reserved = reserveData[asset].accruedToTreasury;
        return balance > reserved ? balance - reserved : 0;
    }

    function supplyBalanceOf(address user, address asset) public view returns (uint256) {
        return Math.mulDiv(supplyShares[user][asset], _previewSupplyIndex(asset), RAY);
    }

    function borrowBalanceOf(address user, address asset) public view returns (uint256) {
        return Math.mulDiv(
            borrowShares[user][asset],
            _previewBorrowIndex(asset),
            RAY,
            Math.Rounding.Ceil
        );
    }

    function getAccountData(address user) public view returns (AccountData memory data) {
        uint256 liquidationCapacity;
        for (uint256 i; i < reserveList.length; ++i) {
            address asset = reserveList[i];
            bool hasDebt = borrowShares[user][asset] != 0;
            bool hasCollateral = collateralEnabled[user][asset] && supplyShares[user][asset] != 0;
            if (!hasDebt && !hasCollateral) continue;

            (uint256 price,) = _validatedPrice(asset);
            if (hasDebt) {
                data.debtUsd += Math.mulDiv(borrowBalanceOf(user, asset), price, _unit(asset));
            }

            if (hasCollateral) {
                uint256 collateralValue = Math.mulDiv(supplyBalanceOf(user, asset), price, _unit(asset));
                data.collateralUsd += collateralValue;
                data.borrowCapacityUsd += Math.mulDiv(
                    collateralValue,
                    reserveConfigs[asset].loanToValueBps,
                    BPS
                );
                liquidationCapacity += Math.mulDiv(
                    collateralValue,
                    reserveConfigs[asset].liquidationThresholdBps,
                    BPS
                );
            }
        }
        data.availableBorrowsUsd = data.borrowCapacityUsd > data.debtUsd
            ? data.borrowCapacityUsd - data.debtUsd
            : 0;
        data.healthFactor = data.debtUsd == 0
            ? type(uint256).max
            : Math.mulDiv(liquidationCapacity, WAD, data.debtUsd);
    }

    function getReserves() external view returns (address[] memory) {
        return reserveList;
    }

    function _repay(address asset, address borrower, uint256 assets) internal returns (uint256 repaid) {
        _requireActive(asset);
        if (assets == 0) revert ZeroAmount();
        accrueInterest(asset);
        ReserveData storage reserve = reserveData[asset];
        uint256 userShares = borrowShares[borrower][asset];
        if (userShares == 0) revert ZeroAmount();
        uint256 debt = Math.mulDiv(userShares, reserve.borrowIndex, RAY, Math.Rounding.Ceil);
        repaid = Math.min(assets, debt);
        uint256 sharesToBurn = repaid == debt ? userShares : Math.mulDiv(repaid, RAY, reserve.borrowIndex);
        if (sharesToBurn == 0) revert ZeroAmount();

        _pullExact(asset, msg.sender, repaid);
        borrowShares[borrower][asset] -= sharesToBurn;
        reserve.totalBorrowShares -= uint128(sharesToBurn);
        emit Repaid(asset, msg.sender, borrower, repaid, sharesToBurn);
    }

    function _previewBorrowIndex(address asset) internal view returns (uint256) {
        ReserveData memory reserve = reserveData[asset];
        uint256 elapsed = block.timestamp - reserve.lastUpdate;
        if (elapsed == 0 || reserve.totalBorrowShares == 0) return reserve.borrowIndex;
        uint256 borrowed = Math.mulDiv(reserve.totalBorrowShares, reserve.borrowIndex, RAY);
        uint256 supplied = Math.mulDiv(reserve.totalSupplyShares, reserve.supplyIndex, RAY);
        uint256 utilization = supplied == 0 ? 0 : Math.min(Math.mulDiv(borrowed, WAD, supplied), WAD);
        ReserveConfig memory config = reserveConfigs[asset];
        uint256 rate = uint256(config.baseRatePerYear) + Math.mulDiv(config.slopePerYear, utilization, WAD);
        return uint256(reserve.borrowIndex) + Math.mulDiv(
            reserve.borrowIndex,
            Math.mulDiv(rate, elapsed, SECONDS_PER_YEAR),
            WAD
        );
    }

    function _previewSupplyIndex(address asset) internal view returns (uint256) {
        ReserveData memory reserve = reserveData[asset];
        uint256 elapsed = block.timestamp - reserve.lastUpdate;
        if (elapsed == 0 || reserve.totalBorrowShares == 0 || reserve.totalSupplyShares == 0) {
            return reserve.supplyIndex;
        }
        uint256 borrowed = Math.mulDiv(reserve.totalBorrowShares, reserve.borrowIndex, RAY);
        uint256 supplied = Math.mulDiv(reserve.totalSupplyShares, reserve.supplyIndex, RAY);
        uint256 utilization = Math.min(Math.mulDiv(borrowed, WAD, supplied), WAD);
        ReserveConfig memory config = reserveConfigs[asset];
        uint256 rate = uint256(config.baseRatePerYear) + Math.mulDiv(config.slopePerYear, utilization, WAD);
        uint256 interest = Math.mulDiv(
            borrowed,
            Math.mulDiv(rate, elapsed, SECONDS_PER_YEAR),
            WAD
        );
        uint256 supplierInterest = Math.mulDiv(interest, BPS - config.reserveFactorBps, BPS);
        return uint256(reserve.supplyIndex) + Math.mulDiv(reserve.supplyIndex, supplierInterest, supplied);
    }

    function _validatedPrice(address asset) internal view returns (uint256 price, uint256 updatedAt) {
        (price, updatedAt) = oracle.getPrice(asset);
        if (price == 0) revert InvalidPrice(asset);
        if (updatedAt > block.timestamp || block.timestamp - updatedAt > MAX_PRICE_AGE) revert StalePrice(asset);
    }

    function _pullExact(address asset, address from, uint256 amount) internal {
        IERC20 token = IERC20(asset);
        uint256 beforeBalance = token.balanceOf(address(this));
        token.safeTransferFrom(from, address(this), amount);
        if (token.balanceOf(address(this)) - beforeBalance != amount) revert TransferMismatch();
    }

    function _requireActive(address asset) internal view {
        if (!reserveConfigs[asset].active) revert ReserveNotActive();
    }

    function _validateConfig(ReserveConfig calldata config) internal pure {
        if (
            config.loanToValueBps == 0 ||
            config.loanToValueBps >= config.liquidationThresholdBps ||
            config.liquidationThresholdBps >= BPS ||
            config.liquidationBonusBps > 2_000 ||
            config.reserveFactorBps > 3_000 ||
            config.baseRatePerYear > WAD ||
            config.slopePerYear > 3 * WAD
        ) revert InvalidConfiguration();
    }

    function _unit(address asset) internal view returns (uint256) {
        return 10 ** IERC20Metadata(asset).decimals();
    }

    function _toUint128(uint256 value) internal pure returns (uint128) {
        if (value > type(uint128).max) revert CastOverflow();
        return uint128(value);
    }
}

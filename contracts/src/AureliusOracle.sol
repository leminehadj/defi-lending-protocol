// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {IPriceOracle} from "./interfaces/IPriceOracle.sol";

/// @title AureliusOracle
/// @notice Owner-managed oracle for local development and testnet deployments.
/// @dev Production deployments should replace this contract with validated Chainlink adapters.
contract AureliusOracle is Ownable, IPriceOracle {
    struct PriceData {
        uint192 price;
        uint64 updatedAt;
    }

    mapping(address asset => PriceData data) private prices;

    error InvalidAsset();
    error InvalidPrice();
    error PriceUnavailable(address asset);

    event PriceUpdated(address indexed asset, uint256 previousPrice, uint256 newPrice);

    constructor(address initialOwner) Ownable(initialOwner) {}

    function setPrice(address asset, uint256 price) external onlyOwner {
        if (asset == address(0)) revert InvalidAsset();
        if (price == 0 || price > type(uint192).max) revert InvalidPrice();

        uint256 previousPrice = prices[asset].price;
        prices[asset] = PriceData({price: uint192(price), updatedAt: uint64(block.timestamp)});
        emit PriceUpdated(asset, previousPrice, price);
    }

    function getPrice(address asset) external view returns (uint256 price, uint256 updatedAt) {
        PriceData memory data = prices[asset];
        if (data.price == 0) revert PriceUnavailable(asset);
        return (data.price, data.updatedAt);
    }
}

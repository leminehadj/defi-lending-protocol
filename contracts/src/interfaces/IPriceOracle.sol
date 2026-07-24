// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

interface IPriceOracle {
    /// @notice Returns the asset price in USD with 8 decimals and its update time.
    function getPrice(address asset) external view returns (uint256 price, uint256 updatedAt);
}

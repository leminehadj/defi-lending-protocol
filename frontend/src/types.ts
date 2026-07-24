export type AssetSymbol = "ETH" | "USDC" | "WBTC" | "DAI";

export interface Market {
  symbol: AssetSymbol;
  name: string;
  price: number;
  supplyApy: number;
  borrowApy: number;
  totalSupplied: number;
  totalBorrowed: number;
  liquidity: number;
  utilization: number;
  ltv: number;
  color: string;
  icon: string;
}

export interface Position {
  symbol: AssetSymbol;
  supplied: number;
  supplyUsd: number;
  borrowed: number;
  borrowUsd: number;
  collateral: boolean;
}

export type TransactionMode = "supply" | "borrow";

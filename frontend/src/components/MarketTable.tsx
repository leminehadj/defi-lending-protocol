import { ArrowRight } from "lucide-react";
import type { Market, TransactionMode } from "../types";
import { TokenIcon } from "./TokenIcon";

interface MarketTableProps {
  markets: Market[];
  onAction: (mode: TransactionMode, market: Market) => void;
}

const money = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  notation: "compact",
  maximumFractionDigits: 1,
});

const price = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 2,
});

export function MarketTable({ markets, onAction }: MarketTableProps) {
  return (
    <div className="market-table-wrap">
      <table className="market-table">
        <thead>
          <tr>
            <th>Asset</th>
            <th>Supplied</th>
            <th>Borrowed</th>
            <th>Available</th>
            <th>Supply APY</th>
            <th>Borrow APY</th>
            <th>Utilization</th>
            <th aria-label="Actions" />
          </tr>
        </thead>
        <tbody>
          {markets.map((market) => (
            <tr key={market.symbol}>
              <td>
                <div className="asset-cell">
                  <TokenIcon symbol={market.symbol} />
                  <div>
                    <strong>{market.symbol}</strong>
                    <span>{market.name} · {price.format(market.price)}</span>
                  </div>
                </div>
              </td>
              <td data-label="Supplied">
                <strong>{money.format(market.totalSupplied * 1_000_000)}</strong>
              </td>
              <td data-label="Borrowed">{money.format(market.totalBorrowed * 1_000_000)}</td>
              <td data-label="Available">{money.format(market.liquidity * 1_000_000)}</td>
              <td data-label="Supply APY" className="positive">{market.supplyApy.toFixed(2)}%</td>
              <td data-label="Borrow APY">{market.borrowApy.toFixed(2)}%</td>
              <td data-label="Utilization">
                <div className="utilization">
                  <span>{market.utilization.toFixed(1)}%</span>
                  <div>
                    <i style={{ width: `${market.utilization}%` }} />
                  </div>
                </div>
              </td>
              <td>
                <div className="market-actions">
                  <button onClick={() => onAction("supply", market)}>Supply</button>
                  <button onClick={() => onAction("borrow", market)}>Borrow <ArrowRight size={14} /></button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

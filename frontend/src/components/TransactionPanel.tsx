import { ArrowDown, Check, Info, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { Market, TransactionMode } from "../types";
import { TokenIcon } from "./TokenIcon";

interface TransactionPanelProps {
  market: Market;
  mode: TransactionMode;
  connected: boolean;
  onClose: () => void;
  onConnect: () => void;
}

const usd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 2,
});

export function TransactionPanel({ market, mode, connected, onClose, onConnect }: TransactionPanelProps) {
  const [amount, setAmount] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const numericAmount = Number(amount) || 0;
  const yearlyReturn = useMemo(
    () => numericAmount * (mode === "supply" ? market.supplyApy : market.borrowApy) / 100,
    [numericAmount, mode, market],
  );

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  const updateAmount = (value: string) => {
    const cleaned = value.replace(/[^0-9.]/g, "");
    const [whole, ...decimalParts] = cleaned.split(".");
    setAmount(decimalParts.length ? `${whole}.${decimalParts.join("")}` : whole);
  };

  const submit = () => {
    if (!connected) {
      onConnect();
      return;
    }
    if (numericAmount > 0) setSubmitted(true);
  };

  return (
    <div className="sheet-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <aside className="transaction-panel" role="dialog" aria-modal="true" aria-label={`${mode} ${market.symbol}`}>
        <div className="transaction-panel__header">
          <div>
            <span className="eyebrow">Position preview</span>
            <h2>{mode === "supply" ? "Supply" : "Borrow"} {market.symbol}</h2>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Close panel"><X size={20} /></button>
        </div>

        {submitted ? (
          <div className="success-state">
            <span><Check size={30} /></span>
            <h3>Preview ready</h3>
            <p>No transaction was sent. This screen only shows how the position would look with a deployed contract.</p>
            <button className="primary-button" onClick={onClose}>Back to dashboard</button>
          </div>
        ) : (
          <>
            <div className="amount-box">
              <label htmlFor="amount">Amount</label>
              <div>
                <input
                  id="amount"
                  inputMode="decimal"
                  placeholder="0.00"
                  value={amount}
                  onChange={(event) => updateAmount(event.target.value)}
                  aria-describedby="amount-note"
                  autoFocus
                />
                <span><TokenIcon symbol={market.symbol} size="sm" /> {market.symbol}</span>
              </div>
              <small id="amount-note">Preview only · wallet balances are not read from chain</small>
            </div>

            <div className="flow-arrow"><ArrowDown size={17} /></div>

            <div className="transaction-summary">
              <div><span>{mode === "supply" ? "Supply" : "Borrow"} APY</span><strong>{mode === "supply" ? market.supplyApy : market.borrowApy}%</strong></div>
              <div><span>Estimated value</span><strong>{usd.format(numericAmount * market.price)}</strong></div>
              <div><span>Yearly {mode === "supply" ? "earnings" : "interest"}</span><strong>{yearlyReturn.toFixed(4)} {market.symbol}</strong></div>
              <div><span>Collateral factor</span><strong>{market.ltv}%</strong></div>
              {mode === "borrow" && <div><span>Health factor after</span><strong className="positive">1.84</strong></div>}
            </div>

            <p className="notice"><Info size={16} /> Rates change with utilization. Values shown here use sample market data.</p>
            <button className="primary-button" onClick={submit} disabled={connected && numericAmount <= 0}>
              {connected ? `Preview ${mode}` : "Connect wallet"}
            </button>
          </>
        )}
      </aside>
    </div>
  );
}

import { markets } from "../data";
import type { AssetSymbol } from "../types";

interface TokenIconProps {
  symbol: AssetSymbol;
  size?: "sm" | "md" | "lg";
}

export function TokenIcon({ symbol, size = "md" }: TokenIconProps) {
  const market = markets.find((item) => item.symbol === symbol)!;

  return (
    <span
      className={`token-icon token-icon--${size}`}
      style={{ "--token-color": market.color } as React.CSSProperties}
      aria-hidden="true"
    >
      {market.icon}
    </span>
  );
}

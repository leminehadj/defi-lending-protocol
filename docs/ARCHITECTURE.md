# Aurelius architecture

## System boundaries

Aurelius has three trust domains:

1. **The lending pool** owns reserve accounting and user positions.
2. **The oracle** supplies normalized USD prices and timestamps.
3. **ERC-20 reserves** hold the underlying assets transferred by users.

The React application currently displays sample data and local transaction previews. It does not call the contracts yet. Once a contract adapter is added, the client should still be treated as untrusted; every balance and risk check belongs in the contracts.

## Reserve accounting

For each asset, the pool stores:

- `supplyIndex`: asset value represented by one supply share
- `borrowIndex`: debt represented by one borrow share
- total supply and borrow shares
- accrued treasury reserves
- the last accrual timestamp

User balances are derived rather than stored as changing token amounts:

```text
supply balance = supply shares × supply index / 1e27
borrow balance = borrow shares × borrow index / 1e27
```

Interest accrual updates each index once per reserve interaction. This avoids loops over users and keeps accrual cost constant.

## Interest-rate model

The current implementation uses a linear utilization model:

```text
utilization = total borrowed / total supplied
borrow APR = base APR + slope × utilization
supply APR = borrow APR × utilization × (1 − reserve factor)
```

The reserve factor diverts a configurable portion of borrower interest to the protocol treasury.

## Solvency model

Each collateral reserve has two thresholds:

- **Loan-to-value (LTV)** controls initial borrowing capacity.
- **Liquidation threshold** controls when an existing position becomes liquidatable.

The pool enforces these thresholds independently: new debt cannot exceed aggregate
LTV borrowing capacity, while liquidation remains unavailable until the lower
health-factor boundary is crossed.

All asset values are normalized to 8-decimal USD units before aggregation.

```text
health factor = liquidation-adjusted collateral / total debt
```

A health factor below `1e18` is unsafe. The pool rejects operations that would create an unsafe position and permits liquidators to repay up to 50% of an unhealthy account's debt per call.

## Rounding policy

Rounding is intentionally asymmetric:

- Supply share minting rounds down.
- Borrow and withdrawal share requirements round up.
- Balance previews make debt conservative.
- Full repayment burns all remaining debt shares.

These choices prevent rounding dust from giving users a free claim on reserves.

## Contract call flow

```text
supply
  └─ accrue reserve → transfer exact assets → mint supply shares

borrow
  └─ accrue reserve → mint debt shares → validate health → transfer assets

withdraw
  └─ accrue reserve → burn supply shares → validate health → transfer assets

liquidate
  └─ accrue both reserves → validate unhealthy account
     → receive debt asset → burn debt and collateral shares
     → transfer discounted collateral
```

## Frontend

The frontend is a Vite + React + TypeScript single-page application. Components are intentionally dependency-light:

- `MarketTable` presents reserve utilization and rates.
- `PortfolioChart` uses native SVG rather than a charting runtime.
- `TransactionPanel` handles supply and borrow previews.
- `TokenIcon` provides a consistent, code-native asset system.

Sample data lives in `frontend/src/data.ts`. The components are kept separate from that data so a contract adapter can replace it later.

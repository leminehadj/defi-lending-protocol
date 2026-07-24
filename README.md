# Aurelius

### An overcollateralized lending protocol with index-based interest and clear risk controls.

[![Solidity](https://img.shields.io/badge/Solidity-0.8.28-363636?logo=solidity)](contracts/src/AureliusLendingPool.sol)
[![React](https://img.shields.io/badge/React-19-149eca?logo=react)](frontend/src/App.tsx)
[![CI](https://github.com/leminehadj/aurelius-defi/actions/workflows/ci.yml/badge.svg)](https://github.com/leminehadj/aurelius-defi/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/License-MIT-d7ff5f)](LICENSE)

[Live dashboard](https://leminehadj.github.io/aurelius-defi/) · [Architecture](docs/ARCHITECTURE.md) · [Security model](SECURITY.md)

Aurelius is a multi-asset lending protocol built with Solidity and React. Users can supply ERC-20 assets to earn variable interest, use supplied assets as collateral, and borrow from the available liquidity. When a borrower's collateral can no longer safely cover their debt, the protocol allows part of the position to be liquidated.

The lending pool uses shared supply and borrow indexes, so interest accrues without updating every account individually. Borrowing limits, liquidation thresholds, oracle freshness, reserve fees, and rounding rules are enforced by the contracts. The repository includes a Hardhat test suite and a responsive dashboard for exploring markets, positions, and transaction previews.

<p align="center">
  <img src="docs/assets/aurelius-dashboard.png" alt="Aurelius dashboard on desktop" width="72%" />
  <img src="docs/assets/aurelius-mobile.png" alt="Aurelius dashboard on mobile" width="24%" />
</p>

The contracts currently target local development and testnets. The dashboard uses sample market data and can detect an injected browser wallet, but it does not read contract state or send transactions yet. Transaction screens are clearly labeled as previews.

## What is implemented

- Index-based supply and borrow accounting without iterating over users
- Multi-asset collateral valuation with decimal normalization
- Utilization-driven variable interest rates and protocol reserves
- Independent LTV and health-factor enforcement on risk-increasing actions
- Collateral-scoped liquidations with close-factor and bonus controls
- Stale-price isolation, reentrancy guards, exact transfers, pausing, and conservative rounding
- Responsive dashboard with searchable markets, portfolio summaries, transaction previews, and injected-wallet detection
- Automated contract tests, frontend linting, production builds, and GitHub Actions

## Architecture

```text
┌──────────────────────── React dashboard ────────────────────────┐
│ Markets · Portfolio · Sample account · Transaction previews    │
└──────────────────────────────┬──────────────────────────────────┘
                               │ contract adapter not wired yet
┌──────────────────────────────▼──────────────────────────────────┐
│                    AureliusLendingPool                          │
│ Supply · Withdraw · Borrow · Repay · Liquidate · Risk controls │
├───────────────────────┬──────────────────────┬──────────────────┤
│   ERC-20 reserves     │   AureliusOracle     │ Protocol treasury│
│ WETH · USDC · WBTC... │ USD price + freshness│ Reserve share    │
└───────────────────────┴──────────────────────┴──────────────────┘
```

See [Architecture](docs/ARCHITECTURE.md) for the accounting model and [Security](SECURITY.md) for the threat model and production limitations.

## Repository layout

```text
.
├── contracts/
│   ├── src/
│   │   ├── AureliusLendingPool.sol   # Core lending protocol
│   │   ├── AureliusOracle.sol        # Local/testnet price oracle
│   │   └── mocks/                     # Token test doubles
│   ├── scripts/deploy.ts
│   └── test/AureliusLendingPool.test.ts
├── frontend/
│   ├── src/components/
│   ├── src/App.tsx
│   └── src/styles.css
├── docs/ARCHITECTURE.md
└── .github/workflows/ci.yml
```

## Quick start

Requirements: Node.js 20 or newer and npm 10 or newer.

```bash
git clone https://github.com/leminehadj/aurelius-defi.git
cd aurelius-defi
npm install
npm run dev
```

Open `http://localhost:5173`. The dashboard starts with a sample account and market data.

### Verify everything

```bash
npm test          # Solidity behavior tests
npm run build     # Contract compile + frontend production build
npm run check     # Tests + lint + frontend build
```

### Local contract deployment

Start a local Hardhat node in one terminal:

```bash
npx hardhat node --config contracts/hardhat.config.ts
```

Deploy the oracle and lending pool from another terminal:

```bash
npm run deploy:local --workspace contracts
```

This script deploys the base contracts only. Reserve setup and frontend contract integration are still listed in the roadmap below.

## Tested behavior

The 11-test contract suite covers:

1. Initial one-to-one supply share minting
2. Borrow authorization through enabled collateral
3. Borrower interest and supplier yield accrual
4. Unsafe collateral-withdrawal rejection
5. Partial liquidation and liquidator bonus
6. Stale oracle rejection
7. Emergency pause controls
8. LTV enforcement below the liquidation threshold
9. Protection of deposits not enabled as collateral
10. Isolation from stale prices in unused reserves
11. Exact-asset repayment checks for fee-on-transfer tokens

## Technical decisions

**Index accounting.** Each reserve stores supply and borrow indexes. User balances are shares multiplied by the current index, allowing interest to accrue globally in constant time.

**Rounding direction.** Shares are rounded against the user when withdrawing or borrowing, preventing dust from creating unbacked claims. Repayment and liquidation burn shares conservatively.

**Oracle validation.** Every solvency-sensitive account calculation validates price freshness. The included owner-managed oracle is suitable for demos and local/testnet work; production requires hardened Chainlink adapters and sequencer checks.

**Sample dashboard.** Market and account values live in `frontend/src/data.ts`. Wallet connection only identifies the selected account; previews remain local and never submit a transaction.

## Roadmap

- Chainlink feed adapters and L2 sequencer uptime checks
- wagmi/viem contract reads and transaction submission
- Property-based invariant tests and Slither reports
- Governance timelock and isolated reserve caps
- Public testnet deployment with verified contracts

## Disclaimer

This repository is educational, unaudited software and is not financial advice. Do not use it to custody real funds without independent security review, production oracle adapters, governance controls, and comprehensive invariant testing.

## License

[MIT](LICENSE)

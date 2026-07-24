# Security policy and threat model

## Status

Aurelius is a learning project. It has **not** been audited and must not be used with real funds.

## Implemented controls

- Reentrancy protection around token-moving entry points
- SafeERC20 transfers and exact-transfer checks on supply, repayment, and liquidation
- Owner-controlled emergency pause
- Stale and future oracle timestamp rejection
- Conservative share rounding
- Separate LTV and liquidation-threshold enforcement after risk-increasing actions
- Liquidation restricted to assets explicitly enabled as collateral
- Maximum 50% debt close factor per liquidation
- Configuration bounds for LTV, liquidation threshold, bonus, and reserve factor
- Checks-effects-interactions ordering

## Trust assumptions

- Listed ERC-20 tokens follow standard balance and transfer semantics.
- The oracle owner is trusted to publish accurate prices.
- The protocol owner and treasury keys are trusted.
- Reserve configuration is reviewed before activation.

## Known production gaps

- The demo oracle is centrally managed and is not a production price source.
- There are no per-asset supply or borrow caps.
- There is no governance timelock or multisig enforcement.
- Rebasing and fee-on-transfer assets are unsupported.
- Bad-debt socialization is not implemented.
- The linear rate model has no kink at optimal utilization.
- Formal verification and invariant fuzzing are not yet included.

## Responsible disclosure

If you find a vulnerability, please open a private GitHub security advisory rather than a public issue. Include reproduction steps, affected functions, and the expected impact.

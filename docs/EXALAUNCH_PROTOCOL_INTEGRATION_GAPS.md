# ExaLaunch Protocol Integration Gap Report

## Existing infrastructure

- Laravel API gateway and authenticated route controls.
- Blockchain-service internal HTTP service with secret verification.
- Existing `@solana/web3.js` dependency.
- Existing Helius/Solana configuration paths.
- ExaLaunch project/token persistence.
- ExaLaunch sandbox preview.
- Existing Listing Platform, ledger, custody and transaction authorization.

## Missing or unverified

- Official Raydium LaunchLab SDK version and program identifiers.
- Official Meteora Dynamic Bonding Curve SDK version and program identifiers.
- Audited program versions and security reviews.
- Platform configuration accounts, fee recipients and authority models.
- Launch transaction construction and simulation.
- Buy/sell quote and transaction construction.
- Bonding curve state decoding.
- Graduation and liquidity migration verification.
- Creator fee entitlement and claim implementation.
- Reconciliation and event decoding.
- External provider indexing and visibility integrations.

## Safety decision

Raydium LaunchLab and Meteora DBC are registered as `UNVERIFIED` and remain unavailable. The system rejects these providers rather than substituting another protocol.

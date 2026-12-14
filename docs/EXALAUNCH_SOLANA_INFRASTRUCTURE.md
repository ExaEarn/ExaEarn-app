# ExaLaunch Solana Infrastructure

## Implemented

- Explicit Solana network registry for localnet, devnet, testnet and mainnet-beta.
- Network identity and enablement checks before use.
- Internal sandbox-only launch provider adapter.
- Blockchain-service `/launchpad/preview` internal endpoint.
- Laravel-to-blockchain-service preview adapter.
- Simulation-only responses with no mint address or transaction signature.
- Unsigned SPL token mint preview construction with validated supply and authorities.
- The preview requires a recent blockhash and returns no signed or submitted transaction.

## Existing dependencies

- `@solana/web3.js` is already installed and pinned in the blockchain-service.
- Existing Helius and Solana configuration is centralized in the blockchain-service.
- Existing Laravel authentication, ledger, custody and transaction authorization remain authoritative.

## Required before on-chain launch

- Pin and audit SPL Token and Token-2022 libraries.
- Add approved metadata-program construction and on-chain verification.
- Add Metaplex metadata construction and validation.
- Add Raydium, Meteora and Jupiter provider SDKs only after approved integration designs.
- Implement authenticated signing and fee-payer custody.
- Implement transaction simulation, submission, confirmation and reconciliation.
- Implement token account, mint, metadata, bonding curve and liquidity state monitoring.
- Implement audited vesting and liquidity-lock contracts.
- Implement provider-specific idempotency and rollback controls.
- Configure and verify devnet RPC, Helius and WebSocket endpoints.

## Explicit non-goals

- No mainnet deployment.
- No transaction signing.
- No mint creation.
- No liquidity creation or migration.
- No purchase, sale or creator claim.

# Custody Implementation Progress

| Area | Status |
|---|---|
| Existing custody inspection | Complete |
| Serialized intent policy verification | Implemented |
| External isolated signer | Implemented, credentials absent |
| AWS KMS signer boundary | Implemented as fail-closed adapter |
| Wallet lifecycle | Implemented for pending/dual activation/suspension |
| Withdrawal unknown-broadcast recovery | Implemented |
| Automatic sweeping | Execution safely blocked; network-specific signing remains external |
| TON configuration | Added to Laravel and Node custody registries |
| Arbitrum configuration | Added to Laravel and Node registries |
| Production private-key guards | Implemented in Node EVM/non-EVM/HD-wallet paths |
| Full serialized-chain adapters | External/signing testnet work remains |
| Live provider credentials | Not available |
| AWS infrastructure | Not provisioned |
| Real-money operations | Disabled |

Resume next: complete PostgreSQL feature tests, network-specific transaction encoders/decoders, approved AWS key enrollment, and signed testnet broadcasts.

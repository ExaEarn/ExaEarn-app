# External Dependencies Checklist

## Missing API credentials

| Dependency | Required immediately | Required after AWS |
|---|---|---|
| Helius | Testnet RPC/WSS | Production RPC/WSS |
| Alchemy | Testnet EVM RPC/WSS | Production RPC/WSS |
| Chainstack/drpc | Optional test backup | Production backup |
| Bitcoin RPC | Testnet node/token | Mainnet node/token |
| TronGrid | Testnet key | Production key |
| XRPL public/test node | Testnet endpoint | Mainnet endpoint |
| TON Center/TONAPI | Testnet endpoint/key | Production endpoint/key |
| External signer | Isolated test certificate/HMAC | Production certificate/HMAC |
| AWS KMS | Test account/key | Production account/key |

## External approvals

- Custody independent security review.
- Blockchain provider terms and production access.
- Regulatory/KYC/AML approval.
- Controlled real-money test authorization.

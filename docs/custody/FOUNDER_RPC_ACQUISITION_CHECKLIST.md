# Founder RPC Acquisition Checklist

Updated 2026-12-14 after local engineering validation.

| Network | Required provider | Exact variables | Status |
|---|---|---|---|
| Ethereum | Alchemy primary, Chainstack backup | `ETH_RPC_URL`, `ETH_WSS_URL`, `ETH_RPC_BACKUP`, `ETH_WSS_BACKUP` | Credentials missing |
| BNB | Alchemy primary, drpc backup | `BNB_RPC_URL`, `BNB_WSS_URL`, `BNB_RPC_BACKUP`, `BNB_WSS_BACKUP` | Credentials missing |
| Base | Alchemy primary, drpc backup | `BASE_RPC_URL`, `BASE_WSS_URL`, `BASE_RPC_BACKUP`, `BASE_WSS_BACKUP` | Credentials missing |
| Polygon | Alchemy primary, drpc backup | `POLYGON_RPC_URL`, `POLYGON_WSS_URL`, `POLYGON_RPC_BACKUP`, `POLYGON_WSS_BACKUP` | Credentials missing |
| Arbitrum | Alchemy primary, drpc backup | `ARBITRUM_RPC_URL`, `ARBITRUM_WSS_URL`, `ARBITRUM_RPC_BACKUP`, `ARBITRUM_WSS_BACKUP` | Credentials missing |
| Solana | Helius primary, Alchemy backup | `SOL_RPC_URL`, `SOL_WSS_URL`, `SOL_RPC_BACKUP` | Credentials missing |
| Bitcoin | QuikNode/full node | `BTC_RPC_URL`, `BTC_RPC_AUTH_TOKEN` | Credentials missing |
| Tron | Production Tron RPC | `TRON_RPC_URL`, `TRON_RPC_BACKUP`, `TRON_API_KEY` | Missing |
| XRPL | Licensed XRPL RPC/indexer | `XRP_RPC_URL`, `XRP_WSS_URL`, `XRP_RPC_BACKUP` | Missing |
| TON | TON Center or TONAPI | `TON_RPC_URL`, `TON_RPC_BACKUP_API_KEY`, `TONAPI_BASE_URL` | Missing |

Official registration references:

- Alchemy: https://dashboard.alchemy.com/
- Helius: https://dashboard.helius.dev/
- Chainstack: https://console.chainstack.com/
- drpc: https://drpc.org/
- QuickNode: https://www.quicknode.com/
- TronGrid: https://www.trongrid.io/
- XRP public servers: https://xrpl.org/public-servers.html
- TON Center: https://toncenter.com/

- Helius: Solana RPC and WSS plus production capability
- Alchemy: Ethereum, BNB, Base, Polygon and Arbitrum
- Chainstack: backup EVM endpoint
- Tron: production RPC and energy/bandwidth provider
- XRPL: licensed/approved RPC and WSS provider
- TON: production endpoint/API credentials
- Bitcoin: production full node or API provider
- AWS: approved KMS key setup and workload identity
- External custody signer: production endpoint and mTLS certificate enrollment

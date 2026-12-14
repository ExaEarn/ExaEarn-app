# ExaLaunch Distribution Provider Matrix

| Provider | Category | API verified | Automatic sync | Verification mode |
|---|---|---|---|---|
| DEX Screener | Market analytics | Yes, read-only token/pair endpoint | Enabled, 60-second cache | Automated |
| Axiom Trade | Trading terminal | No | Disabled | Manual |
| GMGN | Trading terminal | No | Disabled | Manual |
| Photon | Trading terminal | No | Disabled | Manual |
| Birdeye | Market analytics | Yes, API key required | Disabled until credentials | Credentials required |
| GeckoTerminal | Market analytics | Yes, public on-chain API | Enabled, 60-second cache | Automated |
| DEXTools | Market analytics | No | Disabled | Manual |
| Jupiter | DEX aggregator | Yes, token lookup and quote endpoints | Enabled, 60-second cache | Automated; API key optional for production |
| Raydium | DEX | No | Disabled | Manual |
| Meteora | DEX | No | Disabled | Manual |
| Phantom | Wallet | No | Disabled | Manual |
| Solflare | Wallet | No | Disabled | Manual |
| Solscan | Explorer | Canonical explorer links and read-only Solana RPC mint/supply/signature verification | Enabled, 60-second cache | Automated blockchain verification; Solscan API indexing remains credential-gated |
| CoinMarketCap | Listing platform | No | Disabled | Manual |
| CoinGecko | Listing platform | No | Disabled | Manual |
| BullX | Trading terminal | No | Disabled | Manual |
| OKX DEX | DEX aggregator | No | Disabled | Manual |
| Defined | Market analytics | No | Disabled | Manual |

## Workflow

1. Project owner submits a provider status and evidence.
2. A pending verification request is stored.
3. An authorized reviewer must approve or reject it in a later admin workflow.
4. Only approved evidence may update the public distribution record.

No provider API credential, endpoint, listing requirement or commercial capability is assumed.

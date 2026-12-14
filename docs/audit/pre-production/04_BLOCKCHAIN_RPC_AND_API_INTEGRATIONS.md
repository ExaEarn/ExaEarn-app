# Blockchain RPC and API Integrations

| Provider/integration | Classification | Evidence |
|---|---|---|
| Ethereum/Base/BNB/Polygon/Arbitrum | Partially implemented / credentials present only in examples | Root [environment example](../../../.env.example) |
| Solana/Helius | Implemented but credentials missing or unverified | Helius service and root RPC variables |
| Tron | Not implemented/config missing | `TRON_RPC_URL` and backup blank |
| XRP | Not implemented/config missing | XRP RPC/WSS variables blank |
| TON | Partially implemented | TON provider code, RPC key blank |
| Bitcoin | Partially implemented | BTC RPC variables and custody UTXO service |
| Alchemy/Chainstack | Credentials missing; endpoints unverified | Root environment example |
| Infinihash AML | Credentials missing | AML variables blank |
| Sumsub KYC | Partially implemented | `SumsubKycProvider.php`; onboarding/credentials missing |
| Nomba/Nilos/DeCard | Nomba sandbox variables; others not evidenced | Fiat/payment provider code |
| Brevo/Resend/Postmark | Configured templates; credentials missing | Mail environment variables |
| Twilio | Account placeholders; verification config partially present | Twilio variables |
| Firebase | Config files ignored; native credentials not evidenced | Mobile app config |
| Bill/gift/card providers | Fake/sandbox implementations | Fake and sandbox provider classes |
| Liquidity/market data | Partial adapters | Binance, Helius, market data services |

Missing provider credentials must remain in the secret manager and must not be copied into frontend bundles.

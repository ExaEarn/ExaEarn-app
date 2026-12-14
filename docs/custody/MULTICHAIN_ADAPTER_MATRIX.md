# Multichain Adapter Matrix

| Network | Existing implementation | Status |
|---|---|---|
| Ethereum | EVM provider/HD-wallet and Laravel policy | Partially implemented |
| BNB Smart Chain | EVM provider/HD-wallet and Laravel policy | Partially implemented |
| Base | EVM provider/HD-wallet and Laravel policy | Partially implemented |
| Polygon | EVM provider/HD-wallet and Laravel policy | Partially implemented |
| Arbitrum | Added registry/provider configuration | Partially implemented |
| Solana | Solana SDK, address and transfer routines | Partially implemented; production signer blocked |
| Bitcoin | UTXO and bitcoinjs routines | Partially implemented; PSBT/live custody incomplete |
| Tron | TronWeb routines | Partially implemented; production signer blocked |
| XRP Ledger | XRPL SDK/address monitoring | Partially implemented; destination tag policy incomplete |
| TON | TON SDK/address routines | Partially implemented; production signer blocked |

No adapter is Complete and Verified until official SDK test vectors, serialized payload decoding, testnet broadcasting and reconciliation pass.

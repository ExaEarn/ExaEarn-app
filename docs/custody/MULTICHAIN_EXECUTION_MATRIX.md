# Multichain Execution Matrix

Updated 2026-12-14 after final local implementation closure.

| Network | Address/config | Transaction construction | Signing/broadcast | Status |
|---|---|---|---|---|
| Ethereum | Implemented validation/HD address foundations | EIP-1559/native/ERC-20 serializer and decoder added | External/HSM signer required | Construction-ready; live broadcast unverified |
| BNB Smart Chain | Implemented validation/HD address foundations | EIP-1559/native/BEP-20 serializer and decoder added | External/HSM signer required | Construction-ready; live broadcast unverified |
| Base | Implemented validation/HD address foundations | EIP-1559/native/ERC-20 serializer and decoder added | External/HSM signer required | Construction-ready; live broadcast unverified |
| Polygon | Implemented validation/HD address foundations | EIP-1559/native/ERC-20 serializer and decoder added | External/HSM signer required | Construction-ready; live broadcast unverified |
| Arbitrum | Registry/provider support added | EIP-1559/native/ERC-20 serializer and decoder added | External/HSM signer required | Construction-ready; live broadcast unverified |
| Solana | SDK/address support | Native transfer serializer/signing payload added; SPL builder remains external | External Ed25519 signer required | Partially implemented |
| Bitcoin | UTXO/fee/address foundations | PSBT assembly/decode remains external | Alternative HSM/MPC required | Partially implemented |
| Tron | TronWeb support | Native/TRC-20 construction remains external | External signer required | Partially implemented |
| XRP Ledger | XRPL SDK support | Payment construction/validation partially implemented | External signer required | Partially implemented |
| TON | SDK/address support | Wallet message construction remains external | Ed25519 external signer required | Partially implemented |

No network is Complete and Verified without official test vectors, independent decoding, live testnet confirmation and reconciliation.

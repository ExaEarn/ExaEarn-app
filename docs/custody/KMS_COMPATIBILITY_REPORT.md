# KMS Compatibility Report

## Implemented

- Fail-closed AWS KMS provider adapter.
- Exact key ARN and wallet-reference mapping configuration.
- ECDSA and Ed25519 algorithm declarations.
- 32-byte intent digest requirement.
- Ed25519 path currently rejects signing pending independent verification.
- Health requires explicit `CUSTODY_KMS_CONNECTIVITY_VERIFIED=true`.

## Not verified

- Live AWS credentials and key IDs.
- AWS regional key specifications.
- Public-key derivation and address compatibility.
- ECDSA DER/signature recovery conversion.
- Solana Ed25519 interoperability.
- TON Ed25519 interoperability.
- Live EVM/Secp256k1 testnet transactions.

AWS KMS is mock/locally tested only. No live AWS or KMS connectivity was claimed.

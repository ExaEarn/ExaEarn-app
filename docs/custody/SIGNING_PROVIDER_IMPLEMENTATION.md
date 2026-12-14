# Signing Provider Implementation

Development, external remote signer and AWS KMS providers are registered.

AWS KMS:

- Uses AWS workload identity and AWS CLI.
- Requires exact key ARN and wallet-reference mapping.
- Requires a 32-byte intent digest.
- Blocks Ed25519 until payload compatibility is independently verified.
- Requires `CUSTODY_PRODUCTION_ENABLED=true`.
- Does not derive HD wallets or accept arbitrary opaque hashes.

External signer:

- Requires HTTPS, mTLS certificates and HMAC key file.
- Rejects invalid public-key and signing responses.
- Requires a healthy `signing_enabled=true` response.

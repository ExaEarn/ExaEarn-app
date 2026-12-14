# Exposed Credential Detection Report

**Status:** Completed 2026-12-14.

This report intentionally contains credential names and commit/path evidence only.
No credential values are recorded.

## Required rotations

The redacted history scanner found credential-like patterns in tracked paths and
historical commits. No values were recorded. Detected detector categories:

- `alchemy_rpc_key`
- `bitcoin_rpc_auth`
- `chainstack_rpc_key`
- `drpc_rpc_key`
- `generic_access_token`
- `helius_rpc_key`
- `provider_api_keys`
- `twilio_credentials`

Affected tracked paths in the scanner evidence include `.env.example`,
`backend/services/blockchain-service/.env.example`,
`exaearn-node/.env.example`,
`infrastructure/staging/staging.env.example`, and select test or documentation
paths. Rotate credentials where the affected name is or was live; test-only
fixture matches require owner confirmation rather than automatic revocation.

Review the live scanner output and rotate any credential whose name appears in a
historical commit or tracked environment template:

- Alchemy/EVM RPC API key and embedded RPC URLs.
- Helius/Solana RPC and WSS API key and embedded URLs.
- Chainstack project/RPC credentials.
- drpc endpoint identifiers.
- TronGrid API key.
- XRP/Validation Cloud endpoint credentials.
- Dwellir Bitcoin RPC endpoint token.
- Twilio authentication, OAuth or service credentials.
- Firebase service account JSON/private key if ever populated.
- Infinihash, Brevo, Resend, Postmark, Nomba, Flutterwave or webhook secrets.
- GitHub, Vercel, Cloudflare, AWS access or deployment tokens.

Do not rewrite Git history or revoke credentials without owner authorization.

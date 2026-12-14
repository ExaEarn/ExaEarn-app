# Production Custody Architecture

## Boundaries

- Laravel prepares withdrawal intents and reserves ledger balances.
- The custody policy service verifies the intent against the withdrawal record and network/asset policy.
- The isolated signer receives only an exact intent digest and policy context.
- AWS KMS signing is available through a fail-closed CLI adapter only in production policy and requires exact key mappings.
- The Node blockchain service refuses private-key and mnemonic operations in production.
- Automatic sweeping and all real-money operations remain disabled until independent approval.

## Key locations

- [SigningProviderInterface](../../backend/api-gateway/app/Services/Custody/SigningProviderInterface.php)
- [Serialized policy verifier](../../backend/api-gateway/app/Services/Custody/SerializedTransactionPolicyVerifier.php)
- [Remote signer](../../backend/api-gateway/app/Services/Custody/RemoteSigningProvider.php)
- [AWS KMS signer](../../backend/api-gateway/app/Services/Custody/AwsKmsSigningProvider.php)

# Transaction Policy Verification

The serialized intent verifier rejects incomplete, negative, modified or unauthorized withdrawal intents and verifies:

- Network and asset enablement
- Withdrawal amount and fee limits
- Exact withdrawal destination and memo
- Withdrawal record identity
- Withdrawal intent digest
- Policy approval binding
- Hexadecimal serialized payload format

The verifier is not a substitute for network-specific decoding of final serialized chain bytes. Those decoders remain required before signing activation.

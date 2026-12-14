# Wallet and Deposit-Key Architecture

Production raw seed phrases and private keys must remain outside Laravel and Node. The implementation now:

- Requires wallet public-key and key-identifier enrollment.
- Supports HOT, WARM, COLD and USER_DEPOSIT classifications.
- Requires dual approval for activation.
- Audits wallet activation and suspension.
- Blocks Node production HD-wallet and private-key derivation.

Existing customer addresses and assignments are preserved. New key/address migrations require separately approved recovery and cutover plans.

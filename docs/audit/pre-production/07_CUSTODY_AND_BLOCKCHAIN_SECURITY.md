# Custody and Blockchain Security

## Evidence

- Custody and deposit/withdrawal services exist.
- Production custody defaults false.
- Development signing is restricted to local/testing.
- Remote signer requires HTTPS and exact-body HMAC.
- Network withdrawal controls default false.
- The remote signer health report does not claim enabled signing.

## Remaining requirements

- Implement and approve chain-specific transaction construction and policy verification.
- Enroll approved HSM/MPC/KMS signer identities.
- Prove key rotation, key recovery, treasury limits and maker-checker separation.
- Add deposit sweeping and reorg/finality handling.
- Complete hot/cold custody separation and withdrawal reconciliation.
- Exercise emergency freeze and incident key revocation.

No custody private key or signer was unlocked or enabled.

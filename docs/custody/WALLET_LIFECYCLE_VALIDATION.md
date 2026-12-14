# Wallet Lifecycle Validation

## Implemented and tested

- Wallet/key enrollment uniqueness.
- Public-key duplication rejection.
- Pending enrollment state.
- Dual activation.
- Distinct approvers cannot include the enrollment initiator.
- Wallet activation is non-retryable.
- Wallet suspension with reason.
- Suspension/activation audit events.
- Custody key enrollment and lifecycle records.

## Remaining

- Live key generation or external custody enrollment.
- Public-key ownership proof against chain address.
- Key rotation and address migration procedure.
- KMS/HSM enrollment certification.
- Lost infrastructure and suspected compromise recovery drills.

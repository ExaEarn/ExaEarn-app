# ExaEarn Phase 6 - Secure-Hardware-Ready ExaPay

## Scope

This implementation adds secure-hardware boundaries and tests while preserving simulation-only behavior. It does not enable real funds, real redemption, programmable Java Card operation, production attestation promotion, or real-money finality.

## Existing Components Reused

- Existing Android KeyStore and StrongBox attestation evidence.
- Existing iOS Secure Enclave and App Attest native modules.
- Existing issuer and device P-256 signatures.
- Existing SQLCipher transfer journal.
- Existing signed prepare/acknowledge/commit protocol.
- Existing Laravel device trust, attestation, risk policy, fraud, reconciliation and issuer controls.
- Existing ExaCard provider-backed card flows.

## Trusted Monetary Device Interface

The mobile implementation now defines `TrustedMonetaryDevice` with:

- protected-state reads
- transfer preparation
- atomic commit
- prepared-transfer cancellation
- interrupted-transfer recovery
- reconciliation evidence
- capability classification

A test-only in-memory implementation enforces:

- balance and prepared-output locks
- protected monotonic counters
- nonce replay rejection
- suspension
- transfer and policy limits
- multi-hop conservation in the A -> B -> C simulator

This simulator is not anti-rollback hardware and does not become real-money eligible.

## Android

Android capability classification distinguishes:

- software/unknown
- TEE attested hardware-backed signing
- StrongBox attested hardware-backed signing

StrongBox remains classified as signing-key protection only. It does not provide verified programmable monetary state, anti-rollback monetary state, or real-money eligibility.

## Java Card

A Java Card applet is not present. The adapter:

- exposes an explicit capability model
- fails every prepare/commit operation
- does not report applet support or real-money eligibility

The applet requires a compatible card, Java Card SDK, reader, issuer credentials, persistent-memory transaction verification and independent security validation.

## iOS

The Secure Enclave/App Attest classifier does not promote a device to protected monetary-state support. Apple third-party applications cannot assume arbitrary secure-element applet installation. NFC is subject to entitlements, vendor agreements and Core NFC restrictions.

## ExaCard

The existing ExaCard implementation is provider-managed virtual/card processing. It is explicitly marked incompatible with the custom ExaPay offline applet protocol until a vendor-supported programmable card is audited and an issuer applet is available.

## Backend

The existing attestation endpoints and `exapay_offline_devices` trust fields remain authoritative. A migration adds server-recorded monetary capability evidence:

- device kind
- protected monetary state
- atomic debit/credit support
- monotonic counter support
- anti-rollback support
- real-money eligibility
- capability evidence and verification timestamp

The unsupported backend secure-device adapter now reports all protected monetary capabilities as false.

## Testing

The mobile test suite includes:

- StrongBox and software capability classification
- Java Card blocked-operation behavior
- nonce replay rejection
- suspension
- spending-limit rejection
- protected prepared-state locking
- interrupted-transfer recovery
- A -> B -> C simulated transfer conservation
- ExaCard compatibility rejection

## Physical Test Status

No Java Card, physical Android, physical iOS, NFC, or secure-element hardware was available for final security verification. Emulator and in-memory simulation results must not be interpreted as anti-cloning or anti-rollback proof.

## Remaining Security Limitations

- No distributed protocol can claim cross-device atomicity without a complete safety proof and tested hardware.
- Key backup, restore, cloning and factory reset require platform and secure-element specific verification.
- Hardware-backed signing is not hardware-enforced monetary storage.
- Positive Android/Apple attestation vectors remain pending.
- Java Card persistent-memory transactions require physical applet deployment and independent testing.
- Apple vendor entitlement and Java Card issuer tooling remain external requirements.

## Phase 7 Requirements

1. Deploy and test a programmable Java Card applet or equivalent certified secure element.
2. Obtain positive Android and Apple attestation vectors.
3. Add server validation that verified hardware capability fields cannot be self-reported.
4. Execute power-loss and only-one-device-commits testing.
5. Complete independent cryptographic and financial security review.
6. Promote real-money eligibility only after verified hardware, anti-rollback, anti-cloning and distributed atomicity evidence exists.

# ExaEarn Phase 6 - ExaPay Offline Integration and Financial Authorization

## Scope and restriction

Phase 6 remains simulation-only:

- asset: `SIMUSDT`
- real-funds access: disabled
- online redemption: not performed
- no Android/iOS build, deployment, push, merge or real-fund operation was requested or performed

## Audit of Phases 1-5

The existing worktree already contained substantial Phase 1-5 implementation:

- Smart Access passkey, passcode, trusted-device and signed offline-application-authorization paths
- account-bound native P-256 or Secure Enclave/Keystore signing
- SQLCipher-backed offline journal storage
- SQLCipher atomic key/value updates
- signed SIMUSDT issuance, transfer, acknowledgment and commit protocols
- protected transfer counters and replay sets
- P-256 recipient requests and issuer certificates
- native Android and iOS BLE GATT/CoreBluetooth modules
- Laravel/PostgreSQL offline instruments, reserves, claims, redemption and reconciliation
- signed risk policy, device trust epoch and spending-limit enforcement
- exactly-once and idempotency-oriented reconciliation records

## Phase 6 implementation

The mobile implementation now has an explicit independent ExaPay payment-authorization model. It requires all of the following:

- `SIMUSDT` asset
- independent offline payment authorization
- verified device trust
- verified provisioned value
- transaction authentication
- valid spending limit
- valid signed risk policy
- non-expired, non-malformed authorization identity

Application authentication, the saved Smart Access session and cached or journal balance state cannot independently authorize spending.

The offline payment adapter rejects an offline draft without independent payment authorization. Existing signed transfer journals, recipient verification and reconciliation evidence remain fail-closed and do not create funds or online settlement.

The native BLE permission path now checks native BLE capabilities consistently on Android and iOS instead of reporting a positive iOS permission before the native module is known.

The native Android and iOS modules retain bonded/encrypted-link requirements and signed protocol envelope requirements. Discovery and unverified devices remain unavailable for financial acceptance until signed, issuer-certified peer evidence passes.

## Existing financial safeguards preserved

- no real-funds flag or real-funds issuance path enabled
- SIMUSDT-only protocol and API validation
- account-isolated journal storage keys
- atomic SQLCipher writes and journal replay state
- signed issuer instruments and recipient certificates
- value-conserving input/output/change commitments
- protected counter single-step advance checks
- recipient acknowledgment replay recovery
- unresolved pending evidence retained in the journal
- account removal and Smart Access removal do not erase the SQLCipher transfer journal
- logout and sign-out preserve pending evidence unless the separate server authorization is explicitly revoked

## Test evidence

Actual local results:

- mobile TypeScript typecheck: passed
- mobile `test:errors` suite: passed
- Smart Access independent-payment-authorization checks: added and passing
- BLE absence and unverified-peer fail-closed test: passing
- SQLCipher and native signed journal unit coverage: included in the mobile runner
- PostgreSQL concurrency test: skipped because the dedicated `exaearn_sim_phase3_concurrency_*` database was not configured
- Laravel ExaPay simulation test: could not run because PostgreSQL at `127.0.0.1:5432` was unavailable; 26 tests failed at database setup with `SQLSTATE[08006]`, with no assertions reached

PostgreSQL startup was attempted using `start-postgres.ps1`, but the local server did not become ready within the bounded startup attempt.

## Remaining blockers

1. A dedicated loopback PostgreSQL instance/database must be available for reconciliation and concurrency evidence.
2. The current payment review UI has no server-issued independent payment authorization payload wired into it; offline simulator actions therefore remain authorization-blocked instead of being treated as spend authority.
3. Android Key Attestation and Apple App Attest roots must be configured by operations for hardware-trust promotion.
4. Native BLE must be exercised on real development-build hardware; the unit runner does not provide BLE RF, pairing or hardware events.
5. The native SQLCipher implementation requires an Expo development build with SQLCipher enabled; Expo Go is not sufficient.
6. Reconciliation and exactly-once redemption need the dedicated PostgreSQL database and live Laravel worker/queue evidence.

## Android/iOS interoperability preparation

Before Phase 7 hardware certification:

1. Run one Android Central and one Android Peripheral bonded pair.
2. Run one iOS Central and one iOS Peripheral pair.
3. Cross Android/iOS GATT/CoreBluetooth send/receive for each signed protocol envelope:
   - prepare
   - acknowledgment
   - commit
   - retry/replay
   - interrupted receive
4. Verify both peers require an issuer-certificate-bound P-256 identity.
5. Verify bonded/encrypted characteristic state is present before the transport emits a write ack.
6. Verify value conservation and output uniqueness after crash/restart on both platforms.
7. Verify account switching, logout and account removal preserve pending evidence.

## Rollback

Rollback is non-destructive:

- revert the independent authorization gate before any new commit if the review UI cannot yet supply server evidence
- leave existing SQLCipher journal records, pending transfers and account registry unchanged
- revoke Smart Access and ExaPay offline authorizations at the server
- suspend offline issuance/redemption through existing issuer controls
- do not delete SQLite/SQLCipher databases or SecureStore evidence after an interrupted transfer
- do not run migrations or risk-policy changes while unresolved evidence exists

## Phase 7 readiness

Phase 7 is ready for development-build and interoperability planning, not real deployment:

- consolidated native capability and attestation requirements are identified
- Android, iOS, SQLCipher and Laravel boundaries are fail-closed
- Phase 7 should add server-issued independent payment-authority evidence to the payment review flow
- Phase 7 must execute hardware BLE and attestation certification before any trust promotion
- real funds, production keys, release builds and store submission remain explicitly out of scope

# ExaEarn Phase 7 - Enterprise Security, Native Testing and Production Readiness

## Scope

Phase 7 work is limited to source remediation, local test infrastructure, native-build preparation and documentation. It does not enable real funds, perform a production deployment, trigger an EAS build, publish, push or merge.

SIMUSDT-only behavior, offline simulation safeguards and existing UI/financial behavior are preserved.

## PostgreSQL restoration

Local PostgreSQL is restored and accepting loopback connections on `127.0.0.1:5432`.

Configured isolated databases:

- `exaearn_testing`: authentication, unit and ExaPay feature tests
- `exaearn_sim_phase3_concurrency_20261129`: destructive PostgreSQL cross-process concurrency tests

The dedicated concurrency database name follows the repository's required `exaearn_sim_phase3_concurrency_*` guard.

## Security findings resolved

| # | Severity | File | Lines | Vulnerability | Confidence |
|---|----------|------|-------|---------------|------------|
| 1 | 🟠 HIGH | KeyBoundOfflineDeviceAttestationVerifier.php | 151-153 | iOS App Attest evidence could be combined with a separate enrollment key and promoted as hardware trust | 9/10 |
| 2 | 🟠 HIGH | AuthController.php | 1821-1829 | Revoked or disabled offline-trusted devices could renew signed offline authorization | 9/10 |
| 3 | 🟠 HIGH | AuthController.php | 1412-1475 | Passkey authentication could issue a session without account-status, TOTP or login-risk enforcement | 8/10 |

## Implemented fixes

### iOS

iOS App Attest is now explicitly fail-closed with `NOT_VERIFIED / SOFTWARE_ONLY` because App Attest attests an App Attest key and the current implementation does not cryptographically prove that key equals the separately enrolled Secure Enclave key.

It will not be classified as verified hardware until the exact attested key and enrolled key identity is enforced.

### Android

Android promotion is fail-closed until a real Android Key Attestation ASN.1 extension parser is integrated. Substring matching certificate DER is not accepted as attestation verification.

Android remains unverified hardware until the verifier parses OID `1.3.6.1.4.1.11129.2.1.17`, challenge, key purpose, security level and the enrolled certificate/public key.

### Offline authorization

Renewal now:

- rejects disabled or locked accounts
- requires the linked device credential to exist
- requires `revoked_at IS NULL`
- requires verified hardware attestation status and trust class
- binds renewal to the account and authorization owner

Device revocation now revokes matching offline authorizations. Full sign-out without trusted-device retention and account removal also revoke offline authorization evidence.

### Passkeys

Passkey authentication now applies:

- account status checks
- TOTP checks when 2FA is enabled
- login-risk blocking
- existing challenge, credential and sign-count replay protections

## Android/iOS cryptographic status

Verified in source/tests:

- P-256 device-key binding signatures
- issuer-certificate transfer signatures
- passkey challenge and sign-count verification
- offline authorization signature verification
- SQLCipher availability and atomic transaction usage
- account-bound SecureStore/Secure Enclave/Keystore key operations
- bonded/encrypted BLE gating and signed envelope replay checks

Not yet verified hardware-complete:

- Android Key Attestation ASN.1 extension parsing and security-level enforcement
- Google Play attestation root/revocation configuration
- iOS App Attest exact enrolled-key/attested-key identity
- Apple App Attest root/team/bundle/revocation verification
- real-device biometric and passkey ceremony behavior
- physical Android/iOS BLE interoperability

## Test evidence

### Mobile

- `pnpm --filter @exaearn/mobile test:errors`: passed
- `pnpm --filter @exaearn/mobile typecheck`: passed
- Mobile suite includes SQLCipher, signed transfer, replay, BLE fail-closed, Smart Access and independent payment authorization coverage.

### Laravel unit suite

- 5 passed
- 18 assertions

### Authentication

- `AuthFlowTest`: 13 passed
- 106 assertions

### ExaPay

- `ExaPayOfflineSimulationTest`: 26 passed
- 479 assertions
- `ExaPayMerchantPlatformTest`: 7 passed
- `ExaPayOfflineAdminOperationsTest`: 4 passed
- All ExaPay named feature tests: 37 passed, 1 PostgreSQL concurrency test handled separately, 518 assertions

### PostgreSQL concurrency

- `ExaPayOfflinePostgresConcurrencyTest`: passed
- 54 assertions
- verified exactly-once redemption, conflicting-key double-consumption protection and injected PostgreSQL rollback/deadlock behavior

### Dependency security

- `composer audit`: passed
- `pnpm audit --prod`: passed

### Workspace source check

The source-corruption check found pre-existing conflict markers in [apps/web/src/pages/ExaCard/ExaCardPage.jsx](/C:/Users/MY%20PC/Desktop/EXAEARN/apps/web/src/pages/ExaCard/ExaCardPage.jsx). This was left untouched because it is unrelated to the Phase 7 mobile/Smart Access/ExaPay changes.

## External credentials and configuration required

No external credentials are stored or used by this implementation. The following must be supplied by the authorized owner/operator before hardware verification or build approval.

### EAS and Expo

- EAS account login or token with access to owner `exaearn9470`
- approval to use project ID `b26b731a-9072-440a-9d26-a2e827a2d0bb`
- Android and iOS signing credentials stored in EAS or explicitly supplied
- distribution consent and internal-device registration

### Android

- Package remains `exaearn.com`
- Google Play/App signing or upload-keystore credential
- Firebase `google-services.json` and matching package signing metadata
- Android attestation trust-root PEM or PEM path
- Google attestation revoked-certificate serial list
- minimum security level: TEE or StrongBox
- Android release/dev signing SHA-256/SHA-1 values
- authorized physical Android devices

### iOS

- Apple Developer account enrolled for App Attest and App IDs
- Team ID
- Bundle ID `exaearn.com`
- Apple App Attest root configuration
- App Attest revoked-leaf serial list
- App Attest environment
- signing certificate, provisioning profile and registered physical devices
- Firebase `GoogleService-Info.plist` for the matching bundle
- Face ID/biometric entitlements as required by the signing profile

### Laravel

- `SMART_ACCESS_OFFLINE_PRIVATE_KEY`
- `SMART_ACCESS_OFFLINE_PRIVATE_KEY_PASSPHRASE`, if used
- `SMART_ACCESS_OFFLINE_ALLOW_24H_LOW_RISK`
- offline authorization default and extended validity settings
- `EXAPAY_OFFLINE_ISSUER_PRIVATE_KEY`
- `EXAPAY_OFFLINE_ISSUER_PRIVATE_KEY_PASSPHRASE`
- `EXAPAY_OFFLINE_REDEMPTION_ENABLED=false` for the simulation environment
- `EXAPAY_OFFLINE_SIMULATION_ENABLED=true` only for an authorized simulation environment
- WebAuthn RP ID and allowed origins
- Android Apple attestation configuration described above

No real-fund credentials or production redemption secrets are required or requested.

## EAS development-build preparation

Existing [eas.json](/C:/Users/MY%20PC/Desktop/EXAEARN/apps/mobile/eas.json) contains a development build profile with:

- development client
- internal distribution
- development environment

Existing [app.json](/C:/Users/MY%20PC/Desktop/EXAEARN/apps/mobile/app.json) contains the SQLCipher plugin and native BLE, biometric and Firebase configuration.

No build was triggered.

Once approved, run only after credentials are confirmed:

```powershell
pnpm --filter @exaearn/mobile typecheck
pnpm --filter @exaearn/mobile test:errors
pnpm --filter @exaearn/mobile eas build --profile development --platform android
pnpm --filter @exaearn/mobile eas build --profile development --platform ios
```

The commands above are for planning only; they must not be run until explicit build approval.

## Physical-device test instructions

1. Install the Android development build and verify SQLCipher opens and the native module reports BLE support.
2. Enroll Smart Access by password/recent-auth, then enroll passcode, biometric and hardware credential.
3. Verify offline startup restores the signed application authorization only after a valid local authenticator.
4. Verify passcodes cannot establish a session or payment authority.
5. Verify passkeys require account status, challenge, local authenticator and TOTP where enabled.
6. Verify Android Key Attestation is marked `NOT_VERIFIED` until the external trust-root/ASN.1 verifier is configured.
7. Verify iOS Secure Enclave/App Attest is marked `NOT_VERIFIED` until exact key identity can be proven.
8. Create one bonded Android peripheral and one bonded Android central.
9. Repeat with iOS central/peripheral.
10. Cross Android/iOS where supported: prepare, acknowledgment, commit, retransmission, replay and restart recovery.
11. Verify every rejected, unbonded or unverified peer cannot receive or accept financial evidence.
12. Crash after prepare and after recipient acknowledgment; verify original evidence resumes without duplicate output.
13. Logout, switch accounts and remove an account; verify unresolved evidence remains isolated and preserved.
14. Verify POST on reconnection reconciles exactly once and no balance is credited twice.

## Remaining external blockers

- authoritative Android Key Attestation ASN.1 parser and Google trust root
- authoritative iOS App Attest enrollment-key binding and Apple trust root
- Apple signing credentials and registered physical devices
- Android signing credentials and registered physical devices
- EAS approval and build credentials
- live PostgreSQL reconciliation worker/queue evidence beyond the local concurrency harness
- physical RF/Bluetooth cross-platform testing

## Rollback

- revoke all Smart Access offline authorizations
- revoke affected trusted device credentials
- suspend ExaPay offline issuance and redemption
- do not delete SQLCipher, SecureStore or pending evidence journals
- rollback source changes with scoped diffs only; do not revert unrelated worktree changes
- leave the isolated PostgreSQL databases disposable and non-production
- do not restart authority without archive/review of unresolved financial evidence

## Production readiness

Production readiness is not complete.

The source remediation, local backend suites and local mobile suites are materially stronger. Hardware attestation, real-device BLE interoperability and live reconciliation-worker evidence remain external and unverified.

Current status: `SIMULATION-ONLY / SECURITY-HARDENED SOURCE / PHYSICAL HARDWARE AND APP STORE CREDENTIALS BLOCKED`.

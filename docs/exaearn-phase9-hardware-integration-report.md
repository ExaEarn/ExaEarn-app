# ExaEarn Phase 9 — Hardware Integration and EAS Readiness

**Review date:** 2026-11-29<br>
**Scope:** Smart Access and SIMUSDT-only ExaPay hardware/build preparation. No EAS build, deployment, signing operation, credential change, or financial activation was performed.

## Phase 9 implementation follow-up — 2026-11-29

This follow-up supersedes the initial code-gap findings and stale dependency/test results later in this report. It records the implementation now present in this worktree; it does not claim a valid production device attestation or physical-device result.

### Source fixes completed

- Replaced leaf-certificate signature checking with complete X.509 path validation using `spomky-labs/pki-framework`: untrusted peer certificates are kept separate from configured trust anchors; the leaf-to-root order is normalized; certificate time validity, path constraints, hardened signature algorithms, and a 2048-bit minimum RSA key size are enforced. Missing roots, malformed paths, expired paths, and roots that are not configured are rejected.
- Android Key Attestation now reads the challenge, security levels, origin/purpose, `allApplications`, package name, and signing-certificate digest from signed certificate extensions. Caller-supplied app identity and security labels cannot establish trust. Configured package/signing-digest allowlists are required. Google’s fixed attestation status endpoint is refreshed with bounded timeouts; missing, malformed, stale, or unknown status fails closed, and every certificate serial in the presented chain is checked against both Google status and the configured emergency denylist.
- Apple App Attest now requires a configured Apple root, App ID prefix, bundle ID, environment and fresh revocation snapshot. It validates the certificate path, nonce derived from authenticator data and the one-time server challenge, RP ID hash (`SHA-256(App ID prefix + "." + bundle ID)`), environment-specific AAGUID, initial counter, credential ID/key ID/public-key hash equality, app-attestation assertion signature and positive assertion counter. The application bundle field from the client is not treated as proof; the signed RP ID hash is checked against server configuration.
- Apple attestation validation also checks the signed application validation category and bundle version in authenticator data. Configured revoked certificate serials are denied; absent or stale Apple revocation metadata fails closed. Android checks an operator denylist in addition to the official Google status feed.
- Hardware promotion remains disabled by default with `EXAPAY_OFFLINE_ALLOW_VERIFIED_HARDWARE=false`; the SIMUSDT simulation and redemption flags remain false by default. No test promoted a device to `VERIFIED_HARDWARE`.
- The attestation verifier is bound in `AppServiceProvider`, so the checks run through Laravel’s service container in the application path rather than only as a directly instantiated helper.
- Added negative PHPUnit coverage for tampered key challenge binding, malformed and untrusted chains, expired paths, Android identity mismatch and stale/revoked status, missing Apple configuration, wrong Apple environment/App ID/credential binding, and invalid StrongBox security levels.

### Compatible dependency remediation

- Composer lockfile updates cleared all currently reported Composer advisories while staying within the existing Laravel 12 / Symfony 7.4 constraints. `composer audit` currently exits 0 with `No security vulnerability advisories found`.
- Compatible pnpm lock updates removed all HIGH and CRITICAL advisories. Current full audit reports 2 LOW and 13 MODERATE; production-only reports 12 MODERATE. `pnpm audit --audit-level high` exits 0 for both scopes, while the unthresholded audit exits nonzero because genuine findings remain; this is not a clean audit.
- Remaining pnpm advisories include the NestJS 10 / `file-type` path, UUID 7–10 paths, Solana `jayson` → `stream-json`, Expo config-plugin `glob`/`minimatch`, Hardhat `cookie`/`elliptic`, and web Vite/esbuild. Available fixes involve parent or major-version compatibility changes for several paths. They remain visible and are not suppressed. No HIGH/CRITICAL pnpm findings remain in the latest audit.

### Latest verification

| Check | Current result |
|---|---|
| Laravel focused auth, attestation and ExaPay tests | PASS — 48 tests, 673 assertions, PostgreSQL, exit 0. Four existing PHPUnit doc-comment metadata deprecations were reported by an unrelated GiftCard test. |
| PostgreSQL cross-process redemption/concurrency | PASS — 1 test, 54 assertions, exit 0. |
| Laravel full PostgreSQL suite | NOT VERIFIED. An initial full run shared its test database with a concurrent Laravel run using `RefreshDatabase`; the schema was reset mid-run and the result (322 failures, 372 passed, 2 skipped) is invalid for code-level conclusions. A fresh serial rerun passed the first 11 tests (including all attestation tests) but ended without a PHPUnit summary or reliable exit code; it is not counted as a full-suite pass. The pre-existing `exaearn_testing` database was left untouched; validation databases were preserved. |
| Composer manifest validation | PASS — `composer.json` valid. |
| Composer audit | PASS — no advisories, exit 0, using a task-local cache after the global Composer cache was found unwritable. |
| pnpm frozen install | PASS — pnpm 10.34.5, frozen lockfile, install scripts ignored; exit 0. |
| pnpm full audit | 2 LOW + 13 MODERATE, 0 HIGH/CRITICAL. `--audit-level high` exit 0; no-threshold audit exit 1 due to genuine findings. |
| pnpm production audit | 12 MODERATE, 0 HIGH/CRITICAL. `--audit-level high` exit 0; no-threshold audit remains nonzero. |
| Blockchain Jest and lint | PASS — 2 suites, 8 tests; lint passed. |
| Mobile TypeScript and ExaPay/error regression | PASS — typecheck and `test:errors`; previous run against this lock state. No native build or physical device verification. |
| `git diff --check` | PASS. Git emitted only line-ending conversion warnings for existing modified files. |

### External trust configuration still required

Keep hardware promotion disabled until an operator installs and reviews the exact environment-specific configuration in an isolated staging secret/config store. The relevant Laravel configuration keys are:

- **Android:** `EXAPAY_ANDROID_ATTESTATION_ROOT_PEM` (or `_ROOT_PEM_TEXT`) must point to the reviewed public Google root bundle; `EXAPAY_ANDROID_PACKAGE_NAME=exaearn.com`; `EXAPAY_ANDROID_ALLOWED_SIGNING_CERT_SHA256` must contain the public SHA-256 digest(s) of the actual approved build signer; set `EXAPAY_ANDROID_MIN_SECURITY_LEVEL=TEE` or `STRONGBOX` by policy; configure `EXAPAY_ANDROID_REVOCATION_MAX_AGE_SECONDS` and `EXAPAY_ANDROID_ATTESTATION_REVOKED_SERIALS` for the emergency denylist. The verifier retrieves Google's status feed itself and rejects stale/unavailable status; client-supplied package/digest is never trusted.
- **Apple:** `EXAPAY_APPLE_APP_ATTEST_ROOT_PEM` (or `_ROOT_PEM_TEXT`) must point to the reviewed public Apple App Attestation root; configure `EXAPAY_APPLE_TEAM_ID`, `EXAPAY_APPLE_APP_ID_PREFIX`, `EXAPAY_APPLE_BUNDLE_ID=exaearn.com`, and `EXAPAY_APPLE_APP_ATTEST_ENVIRONMENT=development` or `production`. Configure `EXAPAY_APPLE_APP_ATTEST_REVOCATION_CHECKED_AT`, `EXAPAY_APPLE_APP_ATTEST_REVOCATION_MAX_AGE_SECONDS`, and `EXAPAY_APPLE_APP_ATTEST_REVOKED_SERIALS` from a reviewed, timestamped operator revocation snapshot. The verifier fails closed if that snapshot is absent/stale. Never place private signing keys in this repository or chat.
- `EXAPAY_OFFLINE_ALLOW_VERIFIED_HARDWARE` must remain false until positive Android and Apple vectors have been independently validated in the intended staging build, roots/rotation/revocation operations are monitored, and a security owner approves the policy. Apple development and production App Attest keys are separate.
- Positive vectors from real supported devices, certificate rotation exercises, live revocation checks, native builds, and two-device BLE/QR tests remain unverified. No EAS build was triggered. Physical Android/iOS devices and Apple signing/team access are still needed for those checks.

Official validation references: [Android Key Attestation](https://developer.android.com/privacy-and-security/security-key-attestation), [Google root feed](https://android.googleapis.com/attestation/root), [Google status feed](https://android.googleapis.com/attestation/status), [Apple server validation](https://developer.apple.com/documentation/devicecheck/validating-apps-that-connect-to-your-server), [Apple App Attest validation guide](https://developer.apple.com/documentation/devicecheck/attestation-object-validation-guide), [Apple App Attestation Root CA](https://www.apple.com/certificateauthority/Apple_App_Attestation_Root_CA.pem).

## Executive result

**Status: NOT READY for hardware trust promotion or physical-device payment trials.** The source-level gaps described in the follow-up above have been addressed and negative tests pass. Hardware promotion remains disabled by default. No valid platform attestation vector, native build, or physical-device payment was generated or verified in this environment.

This report supersedes the hardware-attestation conclusion in the [Phase 8 report](./exaearn-phase8-hardware-attestation-readiness-report.md). Historical statements below about verifier gaps and prior test/audit results are retained for traceability; the Phase 9 implementation follow-up above is current.

## Work completed in this review

- Verified Node `v22.23.5`, pnpm `10.34.5`, Temurin JDK `17.0.21.1`, `C:\AndroidSdk`, NDK `27.1.12297006`, CMake `3.22.1`, Android Build Tools `35.0.0` and `36.0.0`, and Gradle wrapper `8.13`.
- Confirmed Android platforms `android-35` and `android-37.0` contain `android.jar`. `sdkmanager --list_installed` itself exited `1` with a Java stack trace; installed components were checked by their local paths instead.
- Confirmed the project uses Expo SDK 53, Android package and iOS bundle ID `exaearn.com`, EAS project ID `b26b731a-9072-440a-9d26-a2e827a2d0bb`, and Firebase identifiers matching both app IDs. The app ID is preserved; the Apple team and App ID prefix still need verification.
- Reviewed existing `eas.json`, Expo plugins, native modules, Android manifest, Laravel attestation configuration, and the staged reconciliation command/scheduler.
- Added BLE runtime permissions, legacy Android permission bounds, the optional BLE hardware feature, disabled Android app backup, and aligned the checked-in OTA launch policy with `app.json` (`NEVER`). Added the same Android manifest rules to the already-registered `withFirebaseAndroid` config plugin so future Expo prebuilds retain them.
- Fixed two TypeScript errors in the existing Smart Access worktree: the app-lock unsubscribe callback now returns `void`, and the lockout test state is explicitly typed.
- Did not read or print token/private-key contents. No credentials were copied into the repository or this report.

## Existing project configuration

| Area | Verified configuration | Remaining limit |
|---|---|---|
| Expo | SDK 53, project owner `exaearn9470`, configured EAS project ID, Node engine `22.x`, root `packageManager: pnpm@10.34.5` | EAS account access and remote secrets/credentials were not queried; EAS CLI is not installed in this execution environment. |
| EAS profiles | `development` has `developmentClient: true`, `distribution: internal`, `environment: development`; `preview` is internal APK; production profile exists | No build was triggered. Remote Android/iOS signing credentials and device registrations remain unknown. |
| Android | `exaearn.com`; Firebase package matches; BLE, SQLCipher, camera, SecureStore and local-auth plugins configured | Checked-in manifest was missing BLE/network permissions and had OTA `ALWAYS`; corrected in this worktree. No connected Android device was attached. |
| Android toolchain | JDK 17; Gradle 8.13 wrapper; NDK 27.1.12297006 and CMake 3.22.1 present | Effective `compileSdk`/`targetSdk` are inherited from the Expo/React Native Gradle plugin; a Gradle model/build was not run. `sdkmanager --list_installed` failed despite the SDK files being present. |
| iOS | `exaearn.com`; Firebase bundle ID matches; CoreBluetooth, Secure Enclave and App Attest native source exists; Expo will generate the iOS project | This Windows host has no `xcodebuild`; there is no checked-in `ios/` native project or App Attest entitlement configuration. Apple signing/team settings were not verified. |
| SQLCipher | Expo SQLite plugin requests `useSQLCipher: true`; the ExaPay transfer journal uses the SQLCipher store and a SecureStore-protected database key | Encryption and crash recovery have not been verified in a compiled Android/iOS artifact. SecureStore does not prove hardware-backed monetary state. |
| Reconciliation | Existing Laravel command `exapay:offline-reconcile-pending` is scheduled only when the SIMUSDT feature is enabled and the environment guard accepts isolated `testing`/`staging` | No staging worker, PostgreSQL, Redis, monitoring, or end-to-end device-to-server run was exercised here. Keep both simulation and redemption disabled by default. |

The local `eas` executable is absent. A checked-in `credentials.json` was not present. This does **not** prove that EAS has no remote credentials; those were not inspected. The Firebase files are present and their identifiers match, but they are not signing credentials or attestation trust roots.

## Initial attestation code audit (historical; findings resolved by the Phase 9 implementation follow-up above)

The PHP verifier in `backend/api-gateway/app/Services/ExaPay/Offline/KeyBoundOfflineDeviceAttestationVerifier.php` currently has gaps that make a positive hardware-verification claim unsafe:

1. **Certificate-chain call is not a chain verifier.** The code passes a temporary bundle *file path* to `openssl_x509_verify()`. PHP documents that function as checking one certificate signature against a public key/certificate/PEM key; it does not treat the argument as a trust-store path or validate a certificate path. A correct path validator must use trusted anchors separately from untrusted intermediates, validate the complete path and constraints, and have positive and negative certificate-chain fixtures. Until then, don't configure roots expecting hardware enrollment to work.
2. **Android application identity is not independently established.** Package name and signing-certificate digests arrive as client fields. The verifier checks those fields against configuration, but does not decode and compare the actual package/signing digests in the signed Android `attestationApplicationId` extension. Presence of an ASN.1 field is not a substitute. A client must never be able to self-assert its package or signing certificate.
3. **Android revocation is a static serial list.** The code checks only configured serials, and no fresh Google status/CRL feed is wired. Official guidance calls for checking every certificate in the chain. Missing or stale revocation data must prevent promotion, not be interpreted as an empty/revocation-free list.
4. **Apple App Attest environment is configured but unused.** The verifier does not validate the attestation AAGUID against its configured environment. It also does not establish the App Attest credential ID/key ID equality required by Apple's validation steps. Team ID and bundle ID are present as config slots, but an App ID prefix can differ from the Team ID and should be captured separately rather than assumed.
5. **No positive platform test vectors exist in this environment.** The current unit tests verify rejection/fail-closed behavior only. They do not prove a valid Google Android chain, a valid Apple attestation object, revocation handling, counter persistence, or actual hardware level.

The current local process did not contain the attestation configuration variables. Remote EAS secrets and the staging secret manager were not queried. The default app/backend configuration therefore remains unconfigured here; **do not enable `VERIFIED_HARDWARE` or offline payment authorization by manually adding only root certificates**. Keep all operations SIMUSDT-only and staging-gated.

### Android values and configuration slots

App package `exaearn.com` is verified against the checked-in Firebase config. The following staging values are still required after the verifier gaps above are fixed:

- Public Google Android Key Attestation root bundle from the official root endpoint and the root rotation guidance: [Android Key Attestation](https://developer.android.com/privacy-and-security/security-key-attestation), [official root JSON](https://android.googleapis.com/attestation/root).
- Current, verified revocation/status data from [Google's attestation status endpoint](https://android.googleapis.com/attestation/status). Implement a maintained, monitored refresh and freshness policy; don't treat `EXAPAY_ANDROID_ATTESTATION_REVOKED_SERIALS` as the complete production revocation mechanism.
- Actual signing certificate SHA-256 allowlist for each approved development/staging signer. Obtain the public certificate digest from the authorized EAS signing configuration after confirming which key signs the APK. Debug, EAS development, preview, and Play App Signing certificates can differ. Never allow a caller-provided digest to establish its own identity.
- Explicit staging settings for `EXAPAY_ANDROID_PACKAGE_NAME=exaearn.com`, `EXAPAY_ANDROID_MIN_SECURITY_LEVEL=TEE` (or `STRONGBOX` only if the product intentionally rejects TEE), trusted-root path/bundle, and revocation source/status. The environment variable names are already defined in `config/exapay_offline.php`; values belong only in the isolated staging secret/config store.
- Android internal development APKs do not require a Google Play developer account. Publishing later is separate and is not part of this phase.

### Apple App Attest values and configuration slots

- Register/verify the App ID in [Apple Developer Certificates, Identifiers & Profiles](https://developer.apple.com/account/resources/identifiers/list), enable App Attest, and record the **Team ID**, **App ID prefix**, and bundle ID. The checked-in bundle ID is `exaearn.com`; do not rename it without checking Firebase and existing users.
- Retrieve Apple's public App Attest root from [Apple's official PEM](https://www.apple.com/certificateauthority/Apple_App_Attestation_Root_CA.pem) and verify it against the [Apple PKI page](https://www.apple.com/certificateauthority/). This is public trust material, not a secret. Configure a pinned, reviewed trust anchor and rotation process in the staging service.
- Configure a distinct App Attest development/sandbox environment for development builds and production for distributed builds. Apple specifies different AAGUID values and separate key environments; the server must enforce this. The current `EXAPAY_APPLE_APP_ATTEST_ENVIRONMENT` config slot is not currently enforced by the verifier.
- Add `com.apple.developer.devicecheck.appattest-environment` through Expo iOS entitlements only after selecting the correct Apple environment and provisioning profile. Do not invent a Team ID or add an entitlement that the team profile cannot sign.
- Verify that the Apple **App ID prefix** used for `SHA256(prefix.bundleId)` is the actual identifier prefix from the Developer portal; do not assume it equals the Team ID.
- Configure `EXAPAY_APPLE_TEAM_ID`, `EXAPAY_APPLE_BUNDLE_ID`, environment, public root path, and revocation/verification policy in staging only after code fixes and test vectors pass. No private key or Apple credential is needed in chat.
- Apple Developer Program membership is **US$99/year** (local currency/pricing may vary); Apple documents a free account for learning and direct Xcode device testing, while program membership provides team capabilities and distribution. See [membership options and fees](https://developer.apple.com/programs/) and [fee waivers](https://developer.apple.com/help/account/membership/fee-waivers/). EAS iOS cloud signing and App Attest entitlement configuration require the appropriate enrolled team/signing setup. A Mac/Xcode is required for local iOS builds; this Windows host cannot perform them.

## EAS development-build checklist

The existing `development` profile is already configured as an internal development client. Expo documents that `developmentClient: true` selects a Debug Android build (installable APK) and Debug iOS build; no profile change was needed. See [EAS `eas.json` reference](https://docs.expo.dev/eas/json/) and [APK development builds](https://docs.expo.dev/build-reference/apk/).

Before a future approved build:

1. Install the official [EAS CLI](https://docs.expo.dev/eas/cli/) locally (`npm install --global eas-cli`) or use an approved `pnpm dlx eas-cli` invocation; sign in through the browser/interactive flow without sharing tokens.
2. In the `exaearn9470` Expo account, confirm project slug/ID and that the account has access to project `b26b731a-9072-440a-9d26-a2e827a2d0bb`.
3. Review remote Android and iOS credentials in the Expo dashboard. Do not generate or replace a signing key as part of review. Keep Android signing digests and iOS team/provisioning data in authorized secret management.
4. Set only non-secret, staging-specific values in the EAS `development` environment. Keep any API URL on isolated staging; do not connect to production while testing offline payments.
5. For an internal iOS `.ipa`, register the test-device UDID and ensure the provisioning profile includes that device. App Attest must be tested on a supported physical device; simulator success is not hardware evidence.
6. After the verifier is repaired and all pre-build checks pass, obtain separate approval before running `eas build -p android --profile development` or `eas build -p ios --profile development`. No EAS build was started for this report.

## Staging reconciliation worker and diagnostics

- Keep Laravel `EXAPAY_OFFLINE_SIMULATION_ENABLED=false` and `EXAPAY_OFFLINE_REDEMPTION_ENABLED=false` until a reviewed isolated staging deployment is explicitly approved.
- The existing scheduler already gates `exapay:offline-reconcile-pending` by the feature flag and the `testing`/`staging` environment guard and uses overlap/single-server controls. Do not add a second schedule.
- When staging exists, use a separate PostgreSQL database, Redis namespace, issuer key, signing roots, allowed signer digests and device registry. Never reuse production signer material or production data.
- Monitor queue age, claim state counts, retry counts, dead-letter/recovery cases, idempotency conflicts, signature/attestation rejection reason codes, liability/reserve conservation, and reconciliation ledger mismatches. Logs must omit signed payloads, private keys, tokens, passcodes, full instrument contents and personal financial data.
- Alert and stop on stale/unavailable Android revocation data, invalid Apple environment/AAGUID, untrusted root, verifier error, duplicate output consumption, non-balanced posting, negative reserve, or any environment mismatch. Do not automatically refund uncertain offline commitments.

## Physical-device validation matrix

All rows use SIMUSDT simulation with isolated staging accounts and approved test data only. Each transfer must end with authoritative server reconciliation; an offline UI status is not settlement.

| Pair | Transport and checks |
|---|---|
| Android → Android | BLE central/peripheral session, signed request, commitment and acknowledgement, MTU fragmentation, retransmit, Android Keystore security level, exact APK signer/package attestation. Repeat with QR fallback. |
| iOS → iOS | CoreBluetooth foreground session, signed exchange, Secure Enclave key binding, App Attest challenge/environment, registered-device provisioning. Repeat with QR fallback. |
| Android → iOS | BLE protocol interoperability in both central/peripheral roles where supported; canonical bytes/signatures, Android and Apple trust checks, clock skew, reconnect and QR fallback. |
| iOS → Android | Same cross-platform checks in reverse roles; prove the receiver verifies sender signature and the issuer-signed instrument before journal mutation. |

For each pair, run airplane mode; background/terminate the app after prepare, acknowledgement, commit and before server submission; reboot and restore; replay old requests/acks; alter amount, recipient, chain, nonce and counter; copy/rollback a journal; suspend/revoke a device while disconnected; race two redemptions; submit identical and conflicting idempotent retries; restore network and confirm exactly-once posting, liability release and balanced ledger. Preserve all ambiguous cases for recovery and quarantine conflicts.

## Initial validation results (historical)

The initial review’s test and audit table is superseded by the Phase 9 implementation follow-up above. At that time the verifier fixes, current Composer audit, current pnpm audit, and PostgreSQL suite had not yet been completed. Do not use the historical Composer/pnpm counts below as current results.

### Remaining owner actions

1. In the authorized Expo account, confirm remote development signing credentials and obtain the public SHA-256 digest of the signer used by the approved Android development build.
2. Confirm the Apple Developer Team ID, App ID prefix, bundle ID, App Attest capability, and development provisioning profile through the Apple portal. Do not send private signing credentials.
3. Configure reviewed Google/Apple public trust roots and their rotation process in isolated staging. Keep revocation refresh/snapshot monitoring active.
4. Keep hardware promotion disabled until valid, positive platform vectors have been independently validated and the security owner approves the policy.
5. Run the Android development build and supported-device tests after separately authorizing a build; use a Mac/Xcode and properly signed provisioning profile for iOS.
6. Test BLE/QR across two devices, application restart, replay/tampering, disconnection, and eventual idempotent SIMUSDT reconciliation. No real-money operation is in scope.## Official references

- [Android hardware key attestation and verification guidance](https://developer.android.com/privacy-and-security/security-key-attestation)
- [Google Android attestation trust-root JSON](https://android.googleapis.com/attestation/root)
- [Google Android attestation status/revocation feed](https://android.googleapis.com/attestation/status)
- [Apple App Attest server validation](https://developer.apple.com/documentation/devicecheck/validating-apps-that-connect-to-your-server)
- [Apple App Attest attestation-object validation guide](https://developer.apple.com/documentation/devicecheck/attestation-object-validation-guide)
- [Apple App Attest environment entitlement](https://developer.apple.com/documentation/bundleresources/entitlements/com.apple.developer.devicecheck.appattest-environment)
- [Apple App Attestation Root CA PEM](https://www.apple.com/certificateauthority/Apple_App_Attestation_Root_CA.pem)
- [Apple Developer Program pricing/enrollment](https://developer.apple.com/programs/)
- [Expo EAS configuration reference](https://docs.expo.dev/eas/json/)
- [Expo EAS CLI](https://docs.expo.dev/eas/cli/)
- [Expo Android APK builds](https://docs.expo.dev/build-reference/apk/)

## Final status

The local Android development environment and EAS profile are **prepared but not build-verified**. The source verifier corrections are implemented and negative tests pass; positive platform vectors and physical-device validation remain outstanding. Android SDK Manager CLI diagnostics, a local EAS CLI/account check, Apple signing/team configuration, fresh revocation data, physical-device tests remain outstanding. SIMUSDT-only guards remain in place; no production, cloud, or live financial action was performed.

# ExaEarn Phase 9 - ExaPay Final Acceptance Report

## Scope

This report records source-level and executable evidence available in the repository. It does not claim physical hardware, independent security certification, regulatory authorization or production deployment.

## Verified Implementation Matrix

| Area | Status | Evidence |
|---|---|---|
| Laravel offline API | IMPLEMENTED | 82 ExaPay and ExaCard/merchant routes registered |
| PostgreSQL offline domain | IMPLEMENTED | issuance, instruments, outputs, transfer, claim and redemption migrations |
| Offline P-256 protocol | IMPLEMENTED | signed QR and prepare/acknowledge/commit unit coverage |
| A→B→C mobile journal chain | VERIFIED IN MOBILE SIMULATOR | existing deterministic journal test covers two hops and 40→30→10 conservation |
| Exactly-once redemption | PARTIAL / BACKEND TESTS BLOCKED LOCALLY | source idempotency exists; focused PHPUnit execution unavailable |
| Trusted monetary interface | IMPLEMENTED | software simulator, capability classifier and Java Card fail-closed adapter |
| Android/Apple attestation | PARTIAL | native evidence and server verifiers exist; positive vectors unavailable |
| Java Card applet | BLOCKED | no toolchain, card or applet deployment |
| BLE and QR | IMPLEMENTED / HARDWARE PARTIAL | native modules and mocked tests exist; physical RF testing unavailable |
| Mobile ExaPay UX | IMPLEMENTED | premium screens; static fake balance/activity/trust claims removed |
| ExaCard | IMPLEMENTED SEPARATE PROVIDER FLOW | provider-backed card flow preserved; no custom applet movement |
| Merchant operations | IMPLEMENTED | enrollment, limits, receipt states, suspension and disputes |
| Admin operations | IMPLEMENTED | device, fraud, policy, merchant, dispute and emergency controls |
| AWS infrastructure | PREPARED ONLY | Kubernetes and existing network policies; no AWS resources changed |
| KMS/HSM | BLOCKED | interface exists; unsupported provider prevents signing |
| Outbox and monitoring | IMPLEMENTED SOURCE | migration, job and invariant monitor exist; migration/worker execution pending |
| Real-money activation | NO-GO | all activation paths remain blocked |

## Mobile A→B→C Evidence

The existing journal test demonstrates:

- 40 simUSDT issuer-signed root output.
- A prepares 30 for B and retains 10.
- B receives 30 and forwards 10 to C.
- B retains 20.
- C receives 10.
- Available lineage remains conserved at 40 across A, B and C.
- Replay of the first transfer retains the original acknowledgment and does not create another output.

This is simulator evidence, not a physical two-device or secure-element result.

## Financial Integrity

Source-level controls include integer minor units, unique output/transfer/claim/redeem records, row locks, idempotency keys and conservation checks.

Not locally executed:

- PostgreSQL concurrency suite
- exactly-once redemption database test
- migration execution for new merchant, trusted-capability and outbox tables
- 1,000-device reconciliation load
- restore and snapshot drills

## Mobile and Hardware

- Expo Go does not provide the native BLE or SQLCipher functionality.
- Android native Central/Peripheral code exists.
- iOS CoreBluetooth/Secure Enclave/App Attest code exists.
- Positive hardware attestation vectors are unavailable.
- Physical Android-to-Android BLE tests are not performed.
- QR and protocol payload unit tests pass in the mobile suite.

## Admin and Merchant Status

The ExaPay admin console contains overview, liability, devices, merchants, disputes, fraud, approvals and audit surfaces. Administrative actions require backend RBAC and reauthentication paths.

Offline merchant acceptance requires a reconciliation claim and cryptographic evidence. No merchant receipt creates online settlement unless the backend claim status reaches the supported redeemed state.

## Security Findings

### Critical

- Real PostgreSQL/PHP/worker execution was unavailable for this environment.
- No positive Android/Apple hardware attestation or Java Card deployment exists.
- KMS/HSM production signing is not implemented.
- No independent cryptographic or financial security assessment exists.

### High

- Restore/recovery and queue replay remain untested.
- Static mobile/merchant/dashboard balances must always remain labeled as unavailable or backend-derived.
- Physical distributed atomicity across separate devices is not proven.

## Release Gates

The `exapay:release-gates` Artisan command reports a clear fail-closed decision.

Required independent evidence:

- validated secure monetary hardware
- approved cryptographic protocol assessment
- anti-cloning and anti-rollback verification
- audited ledger/redemption controls
- issuing and backing approval
- regulatory authorization
- consumer protection and fraud liability documentation
- operational resilience tests
- approved bounded pilot scope
- formal responsible-party signoff

The real-money state is `NO-GO` until all evidence is supplied and independently reviewed.

## GO / NO-GO

### Simulation Pilot

**CONDITIONAL GO** for an isolated test/staging environment after:

- PostgreSQL migrations execute successfully
- focused backend/PostgreSQL tests run
- queue/outbox worker tests run
- mobile development build tests execute
- physical BLE/QR device testing is separately scheduled

### Real-Money Pilot

**NO-GO**

Real-money offline activation remains prohibited.

## Remediation Sequence

1. Restore or install backend Composer/PHPUnit dependencies and execute PostgreSQL tests.
2. Execute all Phase 1–9 migrations in an isolated database.
3. Run concurrent issuance/redemption and exactly-once tests.
4. Execute the mobile native development build and real Android BLE/QR tests.
5. Obtain positive attestation vectors and independent hardware validation.
6. Deploy/test a Java Card applet or equivalent approved secure element.
7. Complete backup/restore and queue replay drills.
8. Complete independent cryptographic, financial, legal and regulatory reviews.
9. Re-run release gates with documentary evidence and formal signoff.

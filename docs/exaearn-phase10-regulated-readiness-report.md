# ExaEarn Phase 10 - ExaPay Regulated Readiness

## Scope

Phase 10 adds evidence registries and fail-closed governance for future real-money offline stored value. It does not create licensed issuer status, reserve funds, live provider access or real-money activation.

## Existing Infrastructure Reused

- Existing Laravel compliance, KYC/AML and sanctions-adjacent services.
- Existing fiat currency, provider, virtual-account and treasury services.
- Existing canonical ledger and ExaCard provider interfaces.
- Existing offline reserve, risk, merchant, dispute and fraud operations.
- Existing admin RBAC, reauthentication and dual-admin patterns.

## OfflineValueIssuer Framework

Added:

- `OfflineValueIssuer` interface
- `MockOfflineValueIssuer`
- sandbox-only issuer registration
- fail-closed real-money issue checks

No licensed entity or live issuer credentials are recorded.

## Reserve and Safeguarding

Added reserve-account registry records for:

- customer-segregated accounts
- operating accounts
- withdrawal reserves

Records remain sandbox and explicitly set to blocked/not-verified until independent evidence exists.

## Hardware Readiness

Hardware states are:

- `SIMULATION_ONLY`
- `HARDWARE_CANDIDATE`
- `HARDWARE_TESTED`
- `SECURITY_REVIEW_PENDING`
- `INDEPENDENTLY_VALIDATED`
- `PILOT_ELIGIBLE`

The API rejects assignment of `PILOT_ELIGIBLE` as a direct state change. Independent documentary evidence is required in a separate reviewed workflow.

## Compliance Evidence

Added evidence records for document references, jurisdiction, responsible party, verification and expiry.

The existing offline services continue to perform pre-enrollment risk checks; disconnected devices cannot receive live sanctions screening.

## Pilot Governance

Pilot records include:

- issuer
- device models
- eligible customer cohorts
- merchants
- maximum exposure
- transaction limits
- duration
- evidence references
- responsible requester and approver

Pilot approval requires:

- a distinct administrator
- an issuer record
- documentary evidence references

Pilot approval does not activate real money.

## Admin UI

The ExaPay Offline Safety console now includes a `Real-Money Readiness` tab showing issuer, reserve, hardware, compliance and pilot status plus open blockers.

## Production Safety

No live funding, reserve movement, card provider activation or offline instrument issuance was added.

Mock issuer, sandbox reserve and compliance evidence remain non-authoritative and cannot grant real-money access.

## Validation

- Added focused regulated-readiness PHPUnit coverage.
- PHP and route syntax require a complete vendor environment for execution.
- Backend PHPUnit dependencies remain unavailable in the current local environment.
- No migration, provider call or live money movement was executed.

## Remaining Requirements

- Licensed issuer/partner agreement and authorization evidence.
- Qualified Nigerian and cross-border legal review.
- Independent cryptographic/hardware security assessment.
- Verified reserve and safeguarding arrangements.
- AML/CFT, sanctions and KYC operational integration.
- Tested dispute, lost-device and liability procedures.
- Formal bounded-pilot approval and responsible-party signoff.

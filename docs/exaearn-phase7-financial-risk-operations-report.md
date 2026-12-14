# ExaEarn Phase 7 - ExaPay Financial Risk Operations

## Scope

Phase 7 adds operational backend and admin surfaces for merchant offline acceptance, disputes, fraud workflows and financial integrity controls. It remains SIMUSDT-only and staging/testing gated.

## Existing Components Reused

- Existing ExaPay offline liability, reserve, reconciliation, redemption and fraud models.
- Existing online merchant platform, merchant approval and ExaPay intent services.
- Existing ExaCard provider/card architecture.
- Existing admin RBAC, reauthentication middleware, audit service and dual-admin approval workflow.
- Existing ExaPay offline operations dashboard and route registry.

## Backend Implementations

- Added offline merchant registry and offline dispute records.
- Added evidence-based merchant receipt acceptance states.
- Added merchant limits for per-transaction value and cumulative unredeemed exposure.
- Added merchant suspension and KYB/acceptance status controls.
- Added expanded dispute and fraud investigation states.
- Added fraud exposure, instrument, assignment and recommended-action fields.
- Added critical reserve/liability integrity checks before offline issuance.
- Added `as_of` timestamps to liability and reserve reports.

## Merchant Statuses

- `DISABLED`
- `ACTIVE`
- `SUSPENDED`

Receipt results distinguish:

- `PENDING_RECONCILIATION`
- `VERIFIED_REDEMPTION_ELIGIBLE`
- `REDEMPTION_PENDING`
- `CONFIRMED_SIMULATED_ONLINE_SETTLEMENT`

Receipt acceptance requires verified reconciliation evidence and an active merchant policy. It does not grant real funds or claim bank settlement.

## Admin APIs

Added under `api/admin/exapay/offline`:

- `GET /offline-merchants`
- `POST /offline-merchants`
- `POST /offline-merchants/{uuid}/approve`
- `POST /offline-merchants/{uuid}/suspend`
- `POST /offline-merchants/{uuid}/accept-receipt`
- `GET /offline-disputes`
- `POST /offline-disputes`
- `POST /offline-disputes/{uuid}`

Existing admin routes preserve claim retry, redemption recovery, risk policy, device suspension, issuer-key compromise, audit export and emergency controls.

## Admin UI

The existing ExaPay Offline Safety console now includes:

- Merchant acceptance registry
- Merchant approval/suspension actions
- Offline dispute queue
- Dispute state transitions
- Existing overview, risk policy, devices, fraud, approvals and audit sections

## ExaCard

ExaCard remains separate from offline SIMUSDT. Existing card provider integration provides card identity, transaction references and controls, but no custom secure-element applet or ExaPay stored-value movement was added.

## Database

Added migration:

- `2026_12_06_000002_create_exapay_phase7_operations.php`

It creates:

- `exapay_offline_merchants`
- `exapay_offline_disputes`

It also extends fraud cases with instrument, assignment, exposure and recommended-action fields.

## Validation

- PHP syntax checks: passed for modified models, service, controller and migration.
- Admin production build: passed.
- Mobile typecheck: passed.
- Mobile regression suite: passed.
- Laravel route registration: passed.
- Laravel PHPUnit: not executed because `backend/api-gateway/vendor/phpunit/phpunit/phpunit` was unavailable.
- Database migration execution: not performed; PostgreSQL and full migration state were not verified in this turn.

## Remaining Risks

- Merchant receipt acceptance is linked to reconciliation claim verification but requires database migration execution and end-to-end tests.
- Merchant enrollment UI does not yet expose all limit editing fields; backend authorization and validation are implemented.
- Fraud and dispute tables need dedicated concurrency and audit-integrity tests.
- Reserve integrity now suspends issuance in code, but migration/deployment state and live PostgreSQL checks remain pending.
- Offline devices cannot receive remote suspension immediately.
- No real-money, real-card-provider, or ExaCard-to-ExaPay fund movement was implemented.

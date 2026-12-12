# Merchant Governance backend foundation

## Implemented

- Unified merchant governance identity and capability tables.
- Versionable merchant policy configuration.
- Policy-driven eligibility assessment.
- DRAFT application lifecycle with owner validation and idempotency.
- Secure private document upload metadata.
- Recommendation, dual-control activation and suspension services.
- Server-authoritative capability storage.
- Immutable application audit event records.
- Fail-closed environment feature gates.
- Merchant and administrative API routes.

## API

User routes:

- `GET /api/v1/merchants/categories`
- `GET /api/v1/merchants/profile`
- `GET /api/v1/merchants/eligibility`
- `GET /api/v1/merchants/applications`
- `POST /api/v1/merchants/applications`
- `GET /api/v1/merchants/applications/{applicationUuid}`
- `PATCH /api/v1/merchants/applications/{applicationUuid}`
- `POST /api/v1/merchants/applications/{applicationUuid}/submit`
- `POST /api/v1/merchants/applications/{applicationUuid}/documents`

Administrative routes:

- `GET /api/admin/v1/p2p/merchant-governance/applications`
- `POST /api/admin/v1/p2p/merchant-governance/applications/{applicationUuid}/recommend`
- `POST /api/admin/v1/p2p/merchant-governance/applications/{applicationUuid}/activate`
- `POST /api/admin/v1/p2p/merchant-governance/merchants/{merchantUuid}/suspend`

## Safety

All merchant governance flags default to `false`. Unsupported categories are disabled by their own feature gate. Activation requires a recommender and final approver with different user identities. Suspended identities immediately revoke stored capabilities and restrict the existing P2P profile.

Collateral allocation, external liquidity providers and continuous automated monitoring are not active. The existing P2P, Express, Block Trade, custody, ledger and escrow systems are reused.

## Validation

- All new PHP files pass `php -l`.
- Merchant governance route registration passes `php artisan route:list`.
- Feature-gate unit tests pass.
- PostgreSQL migration execution and financial/concurrency integration tests could not run because PostgreSQL is not listening on `127.0.0.1:5432`.

## Remaining blockers

- Apply and verify the migration on PostgreSQL.
- Start or configure an authorized PostgreSQL test database.
- Execute application, document, dual approval and suspension integration tests.
- Add PostgreSQL concurrency and collateral invariant tests.
- Implement policy administration and effective-date approval workflows.
- Integrate merchant capability checks into every P2P, Express and Block Trade protected financial mutation.
- Configure approved policy thresholds and operational review owners.

# Financial Integrity Audit

## Evidence

- Backend contains ledger, reconciliation, reservation, settlement, transfer, treasury and fee services.
- 1551 routes include financial and administrative surfaces.
- Staging/production controls default financial services, custody and workers to disabled.
- [staging safety](../../../backend/api-gateway/app/Support/StagingSafety.php) prevents starting financial operations in staging.
- [ExaPay invariant monitor](../../../backend/api-gateway/app/Services/ExaPay/Offline/ExaPayFinancialInvariantMonitor.php) exists for offline safety.

## Critical gaps

- PostgreSQL locking and full ledger concurrency could not be validated against live PostgreSQL in this environment.
- Provider timeout, duplicate webhook, worker crash and settlement recovery paths remain untested with production-shaped services.
- Real fund movement has no completed external signer/broadcaster reconciliation.
- Fee, reward and trade accounting require end-to-end provider/ledger replay tests.
- Offline is simulation-only and must not credit real customer balances.

## Classification

P0: not ready for real money. P1: completion of ledger, timeout, idempotency and reserve reconciliation required before pilot.

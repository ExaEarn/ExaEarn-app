# P2P Express backend

P2P Express is an execution path over the existing P2P ads, `ReservationService`, trade escrow, and ledger. It does not create another wallet or settle a payment provider. Quote acceptance creates a normal P2P trade; the counterparty must confirm payment through the existing flow.

## Safety and launch state

Express is disabled by default. Configuration flags alone are not sufficient to activate it: the existing P2P compliance, staffed merchant and dispute operations, manual payment confirmation, and approved payment-method gates must also pass. The admin emergency suspend endpoint is one-way; re-enabling requires an audited operational/configuration change.

Do not enable real-money execution until compliance and jurisdiction review, staffed dispute operations, approved payment methods, monitoring, and an operational rollback process are in place. The current price is the selected merchant's active ad price. It is not an external market quote and there is no external reference-price deviation guard. External provider integrations and provider-collected fees are not implemented.

## Configuration

The `P2P_EXPRESS_*` variables in `backend/api-gateway/.env.example` default to disabled. Keep them false in local and production environments unless the separate compliance and operational launch approvals have been completed. `P2P_EXPRESS_APPROVED_PAYMENT_METHODS` is an upper-bound allowlist: each method must also be active and approved for both `p2p` and `express` in the unified payment-method registry, for the applicable currency and country. If the registry has no matching method, Express discovery and execution fail closed.

The feature adds the `p2p_express` config namespace. Existing `p2p` configuration must also explicitly report approved compliance, staffed merchant/dispute operations, and manual-only payment verification.

## Database and scheduler

Apply the `2026_12_11_000001_create_p2p_express_execution` migration using the application's PostgreSQL database. The execution path relies on row locking and must not be validated against SQLite as a substitute for PostgreSQL.

Laravel's scheduler expires active quotes and releases their existing wallet reservations once per minute when `p2p_express.enabled` is true. The same task can be run manually:

```powershell
php artisan p2p-express:expire-quotes --limit=500
```

Ensure the Laravel scheduler is running in each deployed environment. The command is safe to rerun.

## API surface

Authenticated customer routes are under `/api/v1/p2p/express`:

- `GET config`, `GET indicative-rates`, `GET payment-methods`
- `POST quotes` with an `Idempotency-Key`; `GET quotes`, `GET quotes/{quoteUuid}`
- `POST quotes/{quoteUuid}/accept` and `/cancel`, each requiring an `Idempotency-Key`
- `GET orders`, `GET merchant/settings`, `PATCH merchant/settings`, `GET merchant/performance`

Administrative read and emergency-suspend routes are under `/api/admin/v1/p2p/express`; they use the existing admin security, permission, recent-authentication, and 2FA middleware.

Quote and acceptance endpoints require recent authentication and 2FA. Amounts must be positive decimals. Quotes reserve only existing funding-wallet liquidity, snapshot the P2P fee, and expire quickly; acceptance converts the reservation into the existing trade escrow within the same database transaction. A risk or compliance result other than explicit allow fails closed.

## Validation

Run focused, database-independent tests with:

```powershell
php artisan test --filter=P2PExpress
```

Database-backed feature tests require a provisioned PostgreSQL test database. Do not silently switch those tests to SQLite; verify the test connection points to the authorized test database before migrating or running them.

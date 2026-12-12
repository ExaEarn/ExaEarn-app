# Bill Payments Backend Foundation

## Release status

Bill Payments is **not enabled for real transactions**. The API Gateway exposes the service catalogue, readiness, history, beneficiary storage, provider administration, webhook intake, and reconciliation run records. No provider adapter is configured. Quotes and meter/account verification return `503` until an adapter is deployed and registered. Transaction creation always fails closed.

The backend does not debit wallets, write ledger entries, create bill-payment transactions, confirm provider outcomes, or issue rewards. The seven-digit Smart Access passcode is login access, not bill-payment authorization. The payment settlement pipeline and transaction-authorization policy are intentionally unreleased.

## Architecture

- Laravel API Gateway owns bill-payment APIs and persists domain state in its PostgreSQL database.
- Payments use the existing `Account`/`LedgerService` infrastructure only after a separately reviewed settlement implementation exists; this foundation does not call either to move funds.
- Provider-specific behavior implements `App\Services\BillPayments\BillPaymentProviderInterface` and is resolved only from the deployment-controlled `bill_payments.providers` map.
- Provider credentials must remain in a secret manager or environment configuration. Admin APIs accept only a secret reference, never a secret value.
- The reconciliation queue uses Laravel's configured queue connection. A queued run compares provider status evidence but never mutates transaction or ledger state.
- Blockchain service, Rewards service, and Socket.IO are not used for biller settlement in this release.

## User API

All routes below require a Sanctum-authenticated user:

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/bill-payments/catalog` | Returns all 14 frontend categories, configured provider descriptors, feature flags, and readiness. Categories remain `COMING_SOON` without an active provider. |
| `GET` | `/api/bill-payments/readiness` | Reports blockers; execution and rewards are disabled. |
| `POST` | `/api/bill-payments/quotes` | Provider contract endpoint; currently returns `503` because no provider adapter is configured. |
| `POST` | `/api/bill-payments/recipients/verify` | Provider verification contract; currently returns `503`. |
| `POST` | `/api/bill-payments/transactions` | Validates the NGN funding contract, then returns `503`; no transaction or ledger record is created. |
| `GET` | `/api/bill-payments/history` | Lists only the authenticated user's persisted bill-payment transactions. |
| `GET` | `/api/bill-payments/transactions/{transactionUuid}` | Reads a transaction owned by the authenticated user. Recipient data is not serialized. |
| `GET`, `POST` | `/api/bill-payments/beneficiaries` | Lists or saves a beneficiary. Recipient details are encrypted at rest and returned masked. |
| `PATCH`, `DELETE` | `/api/bill-payments/beneficiaries/{beneficiaryUuid}` | Renames or deactivates an owner-scoped beneficiary. |
| `POST` | `/api/webhooks/bill-payments/{providerCode}` | Requires a registered adapter and verified signature; accepted events remain pending review and never confirm payment by themselves. |

Unavailable operations return `503` with `status: UNAVAILABLE` and a stable error code. Provider errors are not translated into success-shaped responses.

## Admin API

Admin routes require `auth:sanctum`, `admin.security`, `admin.audit`, and the corresponding permission:

- `GET /api/admin/v1/bill-payments/readiness`
- `GET|POST /api/admin/v1/bill-payments/providers`
- `PATCH /api/admin/v1/bill-payments/providers/{providerId}`
- `POST /api/admin/v1/bill-payments/providers/{providerId}/suspend`
- `GET /api/admin/v1/bill-payments/transactions`
- `GET|POST /api/admin/v1/bill-payments/reconciliation-runs`
- `GET /api/admin/v1/bill-payments/audit-logs`

Provider creation stores a `CONFIGURATION_REQUIRED` record with `execution_enabled=false`. Admin updates cannot set a provider `ACTIVE` or enable execution; suspension is available as a kill switch. `bill_payments.view`, `bill_payments.manage`, and `bill_payments.reconcile` are registered in Admin RBAC.

## Data and safety controls

- Provider, transaction, beneficiary, webhook, reconciliation, and domain-audit records are isolated in bill-payment tables; existing wallet, identity, and ledger tables are reused, not duplicated.
- Beneficiary and transaction recipient details use Laravel encrypted casts. API responses expose only masked beneficiary references and omit transaction recipient data.
- Provider webhooks must pass adapter signature verification before event persistence. Only a hash and allowlisted normalized fields are stored; raw request bodies are not retained.
- Idempotency keys are unique per user. Provider transaction identifiers and webhook event identifiers are unique per provider.
- Reconciliation findings are evidence-only. A missing provider adapter produces a `BLOCKED` run, not a passing reconciliation.
- Rewards, scheduled payments, auto-renewals, reminders, cashback, and international payments remain disabled.

## Activation prerequisites

Real operation requires a contracted biller and reviewed API documentation; a production adapter with signed webhook verification; secret-manager references; provider-specific catalogue, quote, and verification tests; an explicitly approved transaction-authorization policy; transaction/ledger reservation and reversal design; reconciliation and operational runbooks; and a separate release review. Environment flags alone cannot activate payment execution in this implementation.

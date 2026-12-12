# Block Trade backend foundation

## What is implemented

Block Trade is an execution mode over the existing P2P advertisement, funding account, reservation, escrow, and double-entry settlement paths. It does not create wallets, independently mutate balances, or settle external fiat providers. The master feature gate and each execution gate default to `false`.

The current vertical slice supports:

- A PostgreSQL migration for institutional merchant profiles, privacy-limited RFQ recipient distribution, RFQs, versioned provider quotes, liquidity reservations, idempotency records, audit events, and P2P trade references.
- Institutional-only RFQ distribution. Providers see only invited requests and no customer identifier.
- Fixed-price quotes tied to an active, explicitly enabled P2P ad and verified seller funding balance.
- Quote expiry, reservation release, and competing quote supersession.
- Customer quote acceptance through `P2PService::openTrade`, existing P2P escrow, and the existing ledger settlement path.
- Immutable fee snapshots and P2P trade execution mode `BLOCK_TRADE`.
- Existing compliance/risk checks, account/KYC checks, step-up authentication middleware, and per-operation idempotency.
- A quote/RFQ expiry command scheduled once per minute when the master flag is enabled.

Routes are under `/api/v1/p2p/block-trade`. Implemented endpoints are `GET config`, `assets`, `limits`, `eligibility`, `payment-methods`, `ads`, `ads/{id}`, `rfqs`, `rfqs/{id}`, `rfqs/{id}/quotes`, `quotes/{id}`, `merchant/profile`, `merchant/rfqs`, `merchant/liquidity`, `merchant/performance`, and `orders`/`orders/{tradeUuid}`. Mutations include RFQ creation/cancellation, a direct-ad quote request (which creates an RFQ restricted to that provider), provider quote submission, and quote acceptance/rejection. Financial mutations require 2FA, recent authentication, and rate limiting.

## Safety and pricing constraints

Before any request can create an RFQ or quote, all relevant Block Trade flags and the existing P2P compliance, merchant-operations, dispute-operations, and manual-payment-confirmation gates must pass. Fiat minimums and maximums must be explicitly configured per currency. Missing limits reject quote execution.

Payment methods must be active and approved in the unified registry for both `p2p` and `block_trade`, and match the requested currency and country. Listings hide methods and ads that do not satisfy those checks; existing accepted trades continue through the existing P2P settlement path if registry availability later changes.

Quotes use the selected merchant ad's fixed price. External reference-price deviation controls are not implemented. Provider fees, external fiat settlement, KYB evidence review, credit exposure, collateral, multi-provider execution, and structured negotiation are not active. The current merchant profile is an operations-managed approval record; a merchant application and dual-control approval workflow is not part of this foundation.

Marketplace listing is read-only. Ads require the explicit `block_trade_enabled` database flag and an approved Block Trade and existing P2P merchant profile. No customer-facing ad-quote endpoint or admin profile/advertisement approval UI is included yet.

**Production readiness: NO-GO.** Keep all `BLOCK_TRADE_*` flags false until the missing controls and integrations below are implemented, security-reviewed, and approved by the authorized compliance and operations owners.

## Configuration and deployment

The Block Trade environment variables are listed in `backend/api-gateway/.env.example`. `BLOCK_TRADE_MINIMUM_FIAT_AMOUNTS` and `BLOCK_TRADE_MAXIMUM_FIAT_AMOUNTS` accept JSON objects keyed by fiat currency; defaults are empty, which rejects execution.

Apply the Block Trade migration only after the existing P2P and P2P Express migrations. Apply migrations against the service's PostgreSQL database before deploying code that reads the new columns and tables. Do not substitute SQLite for financial locking or concurrency checks.

The Laravel scheduler must be active. Manual expiry command:

```powershell
php artisan block-trade:expire-quotes --limit=500
```

## Remaining production work

- Institutional application, KYB/beneficial-owner evidence, periodic reassessment, and dual-authorized admin review/control APIs.
- Ad creation/edit/approval workflows for `block_trade_enabled`, plus the direct marketplace quote endpoint.
- Negotiation/version APIs and secure structured-chat integration.
- Trusted market reference prices, stale-price and deviation protections, and approved fee schedules with complete revenue journal verification.
- Daily/monthly/customer/provider/country exposure limits, transaction-splitting detection, settlement verification, webhook/reconciliation adapters, and payment exception handling.
- Durable outbox delivery, authenticated WebSocket subscriptions, recovery/dead-letter operations, production metrics/alerts, and OpenAPI/typed client contracts.
- PostgreSQL integration, concurrency, security, and financial-invariant suites with a provisioned test database.

## Validation

Run the database-independent gate tests:

```powershell
php artisan test --filter=BlockTradeFeatureGate
```

Financial integration and concurrency tests must use an authorized PostgreSQL test database. Confirm the test database exists and the test connection targets it before applying migrations or exercising settlement.

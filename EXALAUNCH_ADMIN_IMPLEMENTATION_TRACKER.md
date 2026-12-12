# ExaLaunch Admin Implementation Tracker

## Current implementation

| Capability | Classification | Evidence |
|---|---|---|
| Admin navigation entry | Implemented and verified | `/launchpad` route and permission-gated sidebar entry |
| ExaLaunch overview | Implemented and verified | Authoritative project, token, launch, provider, and verification counts |
| Token records | Implemented and verified | Server-side search and pagination from `exalaunch_tokens` |
| Deployment records | Implemented and verified | Server-side status filtering and pagination from `exalaunch_launches` |
| Project records | Implemented and verified | Server-side search and pagination from `exalaunch_projects` |
| Provider registry | Implemented and verified | Reads the existing 18-provider registry |
| Distribution verification queue | Implemented and verified | Pending evidence review with reason, audit, and approval/rejection |
| Scheduler status | Read-only operational | Registration is reported; actual worker execution is not inferred |
| Capability inventory | Implemented and verified | Server-driven states derived from existing configuration |
| Administrative RBAC | Implemented and verified | `exalaunch.view`, `exalaunch.operations`, `exalaunch.distribution.review`, `exalaunch.governance.approve` |
| Mainnet deployment | Signing blocked | `EXALAUNCH_DEPLOYMENT_ENABLED` remains disabled by default |
| Raydium LaunchLab execution | Security review required | Existing protocol registry only |
| Meteora DBC execution | Security review required | Existing protocol registry only |
| Solscan API indexing | Credentials required | Blockchain RPC verification is independent and operational |
| External listing submission | External approval required | No provider application or approval is assumed |

## Implemented routes

- `GET /api/admin/v1/launchpad/overview`
- `GET /api/admin/v1/launchpad/capabilities`
- `GET /api/admin/v1/launchpad/tokens`
- `GET /api/admin/v1/launchpad/deployments`
- `GET /api/admin/v1/launchpad/launches`
- `GET /api/admin/v1/launchpad/projects`
- `GET /api/admin/v1/launchpad/distribution/providers`
- `GET /api/admin/v1/launchpad/distribution/verifications`
- `GET /api/admin/v1/launchpad/distribution/scheduler`
- `POST /api/admin/v1/launchpad/distribution/verifications/{verification}/review`

## Reused services and records

- `ExaLaunchProject`
- `ExaLaunchToken`
- `ExaLaunchLaunch`
- `ExaLaunchDistributionProvider`
- `ExaLaunchDistributionRecord`
- `ExaLaunchDistributionVerification`
- Existing admin authentication, 2FA, audit middleware, RBAC, and `AdminLog`
- Existing DEX Screener, Jupiter, GeckoTerminal, Birdeye, and Solana RPC distribution integrations

## Remaining production work

The following areas require additional domain data, independent governance, or approved external integrations before they can be classified as operational:

- Full deployment lifecycle timeline and safe ambiguous-transaction recovery
- Raydium and Meteora governance and approved configuration
- Liquidity, creator revenue, platform revenue, and fee governance
- Treasury and reconciliation operations
- Security findings, compliance cases, and creator reputation
- Verified Launchpad subscriptions and allocation/refund workflows
- Listing Platform handoff
- Community moderation and generated website administration
- ExaAI, marketplace, developer API, webhook, and white-label administration
- Emergency controls and production readiness
- Real-time administrative event subscriptions
- Full grouped navigation for all operational modules

No simulated balances, trading volume, provider health, external listing approval, or financial execution has been added.

## Validation

- ExaLaunch admin backend tests: 2 passed, 12 assertions
- PHP syntax checks: passed
- Admin lint: passed
- Admin production build: passed
- PostgreSQL migration verification: passed through the test database

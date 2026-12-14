# ExaLaunch End-to-End Integration Readiness

## Readiness matrix

| Module | Status | Evidence / blocker |
|---|---|---|
| Public website | READ_ONLY_OPERATIONAL | Public landing, discovery, passport, scanner, distribution, and explicit unavailable states are implemented. |
| Authenticated web application | PARTIALLY_IMPLEMENTED | Host-aware routing restores access on `app.exaearn.com`; server sandbox preview is connected. Project, launch, and market workflows remain gated. |
| Mobile application | PARTIALLY_IMPLEMENTED | ExaLaunch navigation and secure draft storage exist; server capability and sandbox preview calls are connected. Full TypeScript, Expo config, and error regression checks pass. |
| Admin control centre | READ_ONLY_OPERATIONAL | Authoritative project/token/deployment/provider records and audited distribution evidence review are implemented. |
| Laravel API gateway | VERIFIED_OPERATIONAL | Public, authenticated, and admin ExaLaunch routes are registered and tested. |
| PostgreSQL | VERIFIED_OPERATIONAL | ExaLaunch migrations pass against the approved test database. |
| Redis / queue workers | PARTIALLY_IMPLEMENTED | Distribution scheduler is registered; production worker execution is not proven by registration alone. |
| Solana Token Factory | SIMULATION_VERIFIED | Unsigned preview and server sandbox preview are implemented; signing and deployment remain blocked. |
| Raydium LaunchLab | SECURITY_REVIEW_REQUIRED | Protocol registry exists; executable integration is not approved. |
| Meteora DBC | SECURITY_REVIEW_REQUIRED | Protocol registry exists; executable integration is not approved. |
| Jupiter | READ_ONLY_OPERATIONAL | Exact-mint lookup and quote checks are implemented; transaction execution remains disabled. |
| DEX Screener | READ_ONLY_OPERATIONAL | Exact-mint pair discovery and live opt-in test are implemented. |
| GeckoTerminal | READ_ONLY_OPERATIONAL | Exact-mint discovery is implemented. |
| Solscan / RPC | READ_ONLY_OPERATIONAL | Solana RPC mint/supply/signature verification is implemented; Solscan API indexing remains credential-gated. |
| Birdeye | EXTERNAL_DEPENDENCY_BLOCKED | API credential required. |
| External trading terminals | EXTERNAL_DEPENDENCY_BLOCKED | No approved automated integration method exists; manual workflow remains available. |
| ExaPulse | READ_ONLY_OPERATIONAL | Verified public token records are available; prices, rankings, liquidity and graduation remain unavailable. |
| Bonding curves / graduation | NOT_IMPLEMENTED | Protocol-authoritative state and migration verification are not implemented. |
| Buy / sell execution | SIGNING_BLOCKED | No approved Mainnet execution; server and frontend controls remain disabled. |
| Financial ledger integration | NOT_IMPLEMENTED | ExaLaunch has no authoritative fee, settlement, or revenue ledger workflow. |
| Creator revenue | NOT_IMPLEMENTED | No verified protocol entitlement or claim workflow exists. |
| ExaShield | PARTIALLY_IMPLEMENTED | Unknown-state scanner and RPC identity checks exist; full authority, holder, and liquidity analysis is unavailable. |
| Token Passport | READ_ONLY_OPERATIONAL | Canonical public and authenticated identity fields are exposed without private metadata. |
| ExaLock | NOT_IMPLEMENTED | No blockchain-enforced vesting or lock execution exists. |
| Listing Platform | PARTIALLY_IMPLEMENTED | Existing Listing Platform remains authoritative; ExaLaunch readiness and existing application references are exposed without duplicate creation. |
| Verified Launchpad | COMPLIANCE_REVIEW_REQUIRED | No approved public offering workflow exists. |
| ExaAI / Website Builder / Community | NOT_IMPLEMENTED | Existing unrelated services are not connected to an authoritative ExaLaunch domain workflow. |
| Real-time events | NOT_IMPLEMENTED | No ExaLaunch-specific authenticated event stream is implemented. |
| Notifications | NOT_IMPLEMENTED | No ExaLaunch domain-event notification wiring exists. |

## Connectivity fixes completed

- Public `www.exaearn.com/launchpad` routes no longer intercept authenticated `app.exaearn.com/launchpad` routes.
- Public provider registry is seeded through the existing distribution service.
- Public token discovery requires an explicit `project_metadata.public_visibility=true`.
- Public exact-mint endpoints validate canonical Solana mint syntax.
- Web and mobile sandbox previews now call the Laravel API with JSON payloads.
- Mobile capability state is loaded from the server.
- ExaLaunch listing readiness is owner-scoped and returns existing Listing Platform application references without creating duplicates.
- Unknown public routes return a 404 interface.

## Remaining blockers

- No authoritative ExaPulse market, bonding curve, graduation, or liquidity data source.
- No approved Raydium/Meteora platform configuration or security approval.
- No signing custody, transaction submission, or Mainnet authorization.
- No verified creator revenue or financial ledger integration.
- No approved external provider credentials or listing partnerships.
- No production worker execution evidence beyond scheduler registration.
- No ExaLaunch-specific real-time event or notification domain.
- No approved compliance workflow for public token offerings.

## Validation

- ExaLaunch backend suites: 15 passed, 1 opt-in live test skipped, 62 assertions.
- Public API privacy tests: passed.
- Web lint/build/typecheck: passed; one unrelated existing lint warning remains.
- Mobile Expo config: passed.
- Mobile full typecheck remains blocked by pre-existing errors outside ExaLaunch; ExaLaunch-specific errors are not reported.

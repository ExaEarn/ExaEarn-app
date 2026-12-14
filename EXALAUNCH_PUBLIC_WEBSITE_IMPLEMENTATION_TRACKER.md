# ExaLaunch Public Website Implementation Tracker

## Implemented and verified

- Dedicated public `/launchpad` route surface, separate from the authenticated ExaLaunch application.
- Premium responsive landing page with authoritative statistics, launch modes, provider registry, security transparency, listing handoff, FAQ, and unavailable states.
- Public token discovery with debounced name, symbol, and exact-mint search.
- Public token market detail route.
- Public Token Passport route.
- Public ExaShield scanner with unknown-state fail closed behavior.
- Public Global Distribution provider registry.
- Public launch-mode, create, pulse, project, and resources route states.
- Secure authenticated-app handoff to `app.exaearn.com`.
- Dynamic document title, description, and canonical metadata.
- Public sitemap and robots configuration.
- Read-only public API endpoints for capabilities, statistics, tokens, provider registry, token details, passports, security, and distribution.
- Public API allowlisting that excludes owner identifiers and private project metadata.

## Routes

- `/launchpad`
- `/launchpad/discover`
- `/launchpad/pulse`
- `/launchpad/token/:network/:address`
- `/launchpad/passport/:network/:address`
- `/launchpad/create`
- `/launchpad/express`
- `/launchpad/pro`
- `/launchpad/fair-launch`
- `/launchpad/verified`
- `/launchpad/scanner`
- `/launchpad/distribution`
- `/launchpad/projects`
- `/launchpad/resources`

## API endpoints

- `GET /api/v1/public/launchpad/capabilities`
- `GET /api/v1/public/launchpad/statistics`
- `GET /api/v1/public/launchpad/tokens`
- `GET /api/v1/public/launchpad/distribution/providers`
- `GET /api/v1/public/launchpad/tokens/{network}/{address}`
- `GET /api/v1/public/launchpad/tokens/{network}/{address}/passport`
- `GET /api/v1/public/launchpad/tokens/{network}/{address}/security`
- `GET /api/v1/public/launchpad/tokens/{network}/{address}/distribution`

## Explicitly unavailable or blocked

- Mainnet deployment: signing blocked.
- Raydium LaunchLab execution: security review required.
- Meteora DBC execution: security review required.
- Verified project marketplace: no approved public projects.
- Trading volume, liquidity, prices, holder counts, and graduation progress: authoritative data unavailable.
- External listing approval: external approval required.
- Creator revenue: protocol configuration and verified activity unavailable.
- AI builder, creator studio, ExaLock, project website publishing, and community hub: not exposed as operational.

## Validation

- Web lint: passed with one unrelated existing warning.
- Web TypeScript: passed.
- Web production build: passed.
- Public API tests: 3 passed, 15 assertions.
- PHP syntax: passed.

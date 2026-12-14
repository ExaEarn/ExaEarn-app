# ExaLaunchpad

The standalone Vite application is deployed independently from `apps/web` at
`https://launchpad.exaearn.com`. It reuses ExaEarn's existing public Launchpad
pages, token-draft validation, authentication provider, UI styles, and API;
it does not create a second account, wallet, database, or backend.

## Existing implementation and routes

- `src/App.tsx` composes the dedicated shell and reuses
  `apps/web/src/pages/PublicExaLaunch/PublicExaLaunchPage.jsx` and
  `apps/web/src/pages/ExaLaunch/ExaLaunchApp.jsx`.
- `src/ApplicationPage.tsx` creates authenticated sandbox project drafts using
  the existing project validation model and `POST /api/exalaunch/projects`.
- `src/launchpadRoutes.js` preserves legacy `/launchpad/...` routes and maps
  authenticated configuration workflows to the existing Launchpad UI.
- `src/main.tsx` uses the existing `AuthProvider`. Requests go through
  `apps/web/src/context/AuthContext.jsx` to `https://api.exaearn.com` in
  production, with credentialed cookies and CSRF protection.
- Public discovery uses `GET /api/v1/public/launchpad/*`. Authenticated project
  and preview routes are served by the existing Laravel API and its PostgreSQL
  records. Admin review stays in the existing centralized admin app/API.
- Blockchain adapter and provider status are owned by the existing backend
  blockchain service. Launchpad does not simulate transactions or claim
  unverified provider support.

The UI already exposes public discovery, verified token detail, sandbox token
configuration, project applications, project drafts, launch activity, and
Launchpad navigation. The API capability response and backend remain
authoritative for availability. Launchpool, calendar, participations, and claims
routes do not fabricate records when no authoritative endpoint/data is
available. Raydium LaunchLab and Meteora integrations remain unverified and
disabled until their SDK/program configuration and security controls are
verified; see `docs/EXALAUNCH_PROTOCOL_INTEGRATION_GAPS.md` and
`docs/EXALAUNCH_BACKEND_CAPABILITY_MATRIX.md`.

| Planned capability | Existing integration/readiness |
|---|---|
| Token creation and deployment | Token configuration, sandbox preview, and draft persistence use the existing API; production deployment fails closed. |
| Project discovery; upcoming, active, and completed launches | Public token/pulse endpoints supply verified records; upcoming dates are not inferred without an authoritative schedule. |
| Token sales and participation | Uses the shared platform account and wallet boundary; no real-money sale or participation action is exposed. |
| Project application, management, and creator dashboard | Authenticated application and project listing use shared ExaEarn project records; creator financial entitlements are not exposed. |
| Raydium LaunchLab and Meteora | Provider registry documents both as unverified/disabled; no substitute or fabricated integration is used. |
| Liquidity management, distribution, and verification | Existing provider evidence and manual admin review are reused; liquidity execution and protocol-authoritative distribution are not enabled. |
| Blockchain transaction tracking | Existing blockchain services remain the authority; Launchpad creates no launch transaction while deployment is disabled. |
| Administrative approval and compliance | Existing centralized admin routes use Sanctum, admin security/audit middleware, permissions, and rate limits. |

Token deployment, fundraising, subscriptions, allocations, claims, liquidity
operations, and real-money transactions remain fail-closed. No feature or
provider is represented as operational without authoritative backend support,
compliance review, and explicit production approval.

## Vercel project settings

Create a separate Vercel project; do not link or deploy it as part of this
change.

| Setting | Value |
|---|---|
| Project name | `exaearn-launchpad` |
| Production domain | `launchpad.exaearn.com` |
| Production branch | `main` |
| Framework preset | Vite |
| Root directory | `apps/launchpad` |
| Include source files outside root directory | Enabled (the app reuses `apps/web` and `packages/auth`) |
| Install command | `cd ../.. && corepack pnpm@10.34.5 install --frozen-lockfile` |
| Build command | `cd ../.. && corepack pnpm@10.34.5 --filter @exaearn/launchpad build && node scripts/write-deployment-version.mjs launchpad` |
| Output directory | `dist` |
| Development command | `corepack pnpm@10.34.5 --filter @exaearn/launchpad dev` |
| Ignored build step | `node ../../scripts/vercel-ignore-build.mjs launchpad` |

These values are also recorded in `vercel.json`. Vercel project name, production
branch, root directory, and the domain association are project settings rather
than values supported by that file. The Vercel configuration enables SPA
deep-link rewrites, standard security headers, HTTPS HSTS, and clickjacking
protection.

### Environment variables

Set variables separately for each Vercel environment. These are public build
configuration values; never put API secrets, signing keys, or credentials in
`VITE_*` variables.

| Environment | Variable | Value |
|---|---|---|
| Production | `VITE_API_ENVIRONMENT` | `production` |
| Production | `VITE_API_URL` | `https://api.exaearn.com` |
| Preview | `VITE_API_ENVIRONMENT` | `preview` |
| Preview | `VITE_API_URL` | A dedicated staging API origin, only if one is configured and approved; otherwise leave unset |

Preview builds in `preview` mode do not fall back to runtime or production API
URLs. Without an explicit staging `VITE_API_URL`, backend calls fail closed.
Vercel-generated `*.vercel.app` previews are cross-site to the ExaEarn API, so
browser cookie policies can prevent session sign-in even when CORS is allowed.
For authenticated preview testing, use an approved fixed staging hostname
under the ExaEarn domain and staging API; explicitly allow-list that exact host
in staging CORS and Sanctum. Do not allow arbitrary Vercel preview hostnames or
point previews at production.

The production API must allow `https://launchpad.exaearn.com` for
credentialed CORS and include it in `SANCTUM_STATEFUL_DOMAINS`. Configure
production Laravel session cookies with `SESSION_DOMAIN=.exaearn.com` and
`SESSION_SECURE_COOKIE=true`; keep CSRF validation enabled. Launchpad writes
continue through the same authenticated API, permission checks, backend rate
limits, and existing database. No separate server or database is required.

## Cloudflare DNS and HTTPS

1. Add `launchpad.exaearn.com` to the Vercel project's Domains settings.
2. Read the DNS record type and exact target displayed by Vercel for this
   project/domain. In Cloudflare, create the requested record for host
   `launchpad` and copy that target exactly. Do not use a generic Vercel IP,
   CNAME, or a target copied from another project.
3. If Vercel requests domain-verification TXT records, add the exact values it
   displays. Keep the DNS record DNS-only during initial domain validation and
   certificate issuance; only enable Cloudflare proxying if Vercel's current
   instructions explicitly support it for this domain.
4. Wait for Vercel to report the domain valid and its TLS certificate active.
   In Cloudflare, use Full (strict) TLS if proxying is later enabled. Enforce
   HTTPS through Vercel's domain/redirect setting; the app also returns HSTS
   after HTTPS is established.
5. Verify the production hostname, certificate, SPA deep links, and response
   security headers before announcing the domain. Do not change DNS until
   deployment and domain ownership are approved.

## Legacy URLs and ecosystem navigation

The existing ExaEarn dashboard already links to the dedicated Launchpad. Vercel
redirects are configured in the website and web-app projects so old
`/launchpad` and `/launchpad/...` URLs redirect to the corresponding dedicated
domain routes. Direct visits to those paths on `launchpad.exaearn.com` remain
supported. Exchange sign-in, wallet, identity/KYC, transaction history, and
notifications remain owned by the shared ExaEarn platform; Launchpad links back
to those services rather than duplicating them.

## Deployment checklist

- [ ] Create the Vercel project with the settings above and `main` as production.
- [ ] Configure production API/session CORS, CSRF, cookie-domain, and Sanctum
      stateful settings; confirm no wildcard credentialed origins.
- [ ] Set production and Preview environment variables independently; leave
      Preview API disabled until an approved staging API is available.
- [ ] Add the domain in Vercel, then configure Cloudflare using only the exact
      DNS/TXT targets shown by Vercel.
- [ ] Validate certificate, HTTPS, security headers, canonical metadata,
      favicon, desktop/tablet/mobile layouts, and deep links.
- [ ] Run frontend and backend Launchpad tests and verify session continuity
      with the same ExaEarn account; do not test with real funds.
- [ ] Independently verify admin approval controls, database backups, provider
      verification, transaction idempotency, and incident/recovery controls
      before enabling any financial operation.

No Vercel project, DNS record, paid resource, deployment, or real-money feature
was created or enabled as part of this preparation.

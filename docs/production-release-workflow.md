# Production release and deployment verification

## Release source and deployment ownership

- `main` is the intended production source. Feature branches should use pull
  requests; the active GitHub ruleset requires the Developer Platform checks.
  The current ruleset still requires zero approvals and does not require the
  branch to be up to date. An API update to require one approval returned
  HTTP 404 and was not applied; a repository administrator must apply and
  verify that change.
- Vercel Git integration is the intended owner of preview builds and the
  production build from `main`. This repository intentionally has no separate
  Vercel deployment action, avoiding duplicate deployments.
- A preview deployment for commit `a2a1470` was observed; it confirms that
  preview behavior for that commit, not the root-directory or domain settings
  of every Vercel project.
- Production branch selection, project root directories, domain assignments,
  and deployment approvals are Vercel account settings. They must be verified
  in the authenticated Vercel project before treating this configuration as
  complete.
- The AWS production workflow has been moved out of the active workflow
  directory and preserved under
  [`infrastructure/archive/aws`](../infrastructure/archive/aws/). The
  Hetzner production workflow is a disabled stub; no production deployment
  path is enabled by this repository change. External AWS resources and
  identities are unverified and unchanged.
- See the
  [Hetzner provider transition plan](../infrastructure/production/hetzner/PROVIDER-TRANSITION-PLAN.md)
  for the environment checklist, recovery blockers, and approval stages.

## Vercel project build roots

| App | Build configuration | Output | Intended domain |
|---|---|---|---|
| Website and embedded app | Repository root `vercel.json`; builds `@exaearn/web` and `@exaearn/website`, then embeds the web app | `apps/website/dist` | `exaearn.com` |
| Standalone web app | `apps/web/vercel.json`; project root must be `apps/web` | `apps/web/dist` | `app.exaearn.com` |
| Admin | `apps/admin/vercel.json`; project root must be `apps/admin` | `apps/admin/dist` | `admin.exaearn.com` |
| Developers | `apps/developers/vercel.json`; project root must be `apps/developers` | `apps/developers/dist` | `developers.exaearn.com` |
| Listing | `apps/listing/vercel.json`; project root must be `apps/listing` | `apps/listing/dist` | `listing.exaearn.com` |
| Launchpad | `apps/launchpad/vercel.json`; project root must be `apps/launchpad` | `apps/launchpad/dist` | `launchpad.exaearn.com` (planned) |

Builds publish a `/version.json` file containing the application name, package
version, full Git commit SHA and build timestamp. The production smoke workflow
checks the three currently assigned custom domains (`exaearn.com`,
`www.exaearn.com`, and `app.exaearn.com`) after `main` changes and every 30
minutes. Admin, developers, listing, launchpad and API custom domains are not
attached to production projects yet; add them to the smoke set only after their
Vercel/DNS mappings are configured and verified. It fails on HTTP errors, SPA
HTML fallbacks, app mismatches or
a commit SHA different from the current `main` tip. A failing check produces a
GitHub Actions failure status; configure the optional `SLACK_WEBHOOK_URL`
repository secret for Slack alerts.

`launchpad.exaearn.com` and `api.exaearn.com` are not in the live smoke set
until DNS, HTTPS and their Vercel/Hetzner ownership are configured and verified.
The API host must expose an appropriate health endpoint before being added.

## Mobile EAS configuration

`apps/mobile/app.json` refers to `GoogleService-Info.plist` and
`google-services.json`. These Firebase configuration files are ignored by Git
and must be supplied to native EAS builds through the approved protected file
provisioning mechanism. Do not commit the files or log their contents.

## Release procedure

1. Open a pull request targeting `main`; wait for all required status checks
   and an independent approval.
2. Verify the proposed commit SHA, migration safety report, dependency and
   secret scans, API contracts, and financial safety defaults.
3. Merge only through the protected pull-request path. Vercel previews must
   remain previews; the production Vercel branch must be `main`.
4. Confirm the Vercel deployment SHA is the merged `main` SHA and wait for
   `Production deployment smoke checks` to pass on all three live domains.
5. For Hetzner, use a separately approved release change only after the
   dispatcher, protected CI identity, image digests, off-host backups, health
   checks, and recovery have been validated. The dispatcher remains dormant.
   Do not enable custody, signing or withdrawals as part of routine deployment.

## Rollback and recovery

- **Vercel:** use the Vercel project deployment history to promote the last
  known-good production deployment. Verify its `/version.json` SHA and run the
  public smoke checks again. Do not redeploy an arbitrary preview as production.
- **Hetzner:** follow
  [the Hetzner production recovery procedure](../infrastructure/production/hetzner/README.md).
  Preserve the last reviewed image digest and encrypted backups; restore the
  prior application image only after checking migration compatibility. Database
  migrations are deliberately not run automatically by the deployment scripts.
- If custody or financial state may have changed, freeze withdrawals, isolate
  the affected service, reconcile ledger and chain state, and require separate
  two-person authorization before reconnecting it.

## Verification state

As of 2026-12-12, the verified production project list assigns
`exaearn.com`, `www.exaearn.com`, and `app.exaearn.com`; verify all three return
HTTPS 200 and the same approved app commit after a release. Authenticated
Vercel project/domain assignments and production branch settings are
configured externally. `admin.exaearn.com`, `developers.exaearn.com`,
`listing.exaearn.com`, `launchpad.exaearn.com`, and
`api.exaearn.com` do not resolve. No Vercel, Hetzner, or AWS deployment was
made as part of this preparation.

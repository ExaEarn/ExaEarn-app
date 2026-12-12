# ExaEarn Production Readiness Report

**Assessment date:** 2026-12-12<br>
**Candidate branch:** `release/production-integration-2026-12-12` (local only)<br>
**Base:** `origin/main` at `9f23822`<br>
**Integrated source:** `origin/publish/exaearn-user-work` (`a2a1470`)<br>
**Decision:** **NO-GO for production deployment or real-money operations.**

This report consolidates the pre-integration audit and the post-integration
validation. No push, merge to `main`, AWS/Vercel deployment, credential
inspection, or real-money activation was performed.

## Integration and repository integrity

- The selected publish-branch work is integrated in the local candidate.
  `git ls-files -u` reports zero unmerged paths and the tracked-file scan finds
  zero conflict markers. Do not infer a conflict count from the original
  planning estimate; the verified acceptance state is no outstanding conflict.
- The candidate reconciles the localized `/more` discovery page with the
  API-backed `/services` catalog, keeps recent-authentication protection on
  ExaPay administration routes, and retains the API signature requirement.
- The publish branch contains an all-NUL `RewardController.php` blob (8,793
  bytes). The candidate and index contain the valid PHP implementation
  (7,976 bytes, no NUL bytes); do not use the incoming corrupt blob.
- The `DeveloperRealtimeAuthorityController` method collision was resolved
  without removing its authenticated routes. A production-authentication
  bypass regression test is present and passes in the Laravel unit suite.
- The source-corruption scanner detects NUL bytes. `.gitignore` excludes local
  AppData, AWS/SSH credentials, Terraform state/plans, and AWS SAM data.
- Local safety refs remain available:
  `backup/pre-production-integration-2026-12-12-a72ae2e` and
  `backup/pre-publish-squash-2026-12-12-540a458`.
- The prior audit is retained as a historical pre-integration snapshot and is
  explicitly superseded by this report.

## Type-check failure investigation

Earlier type-check invocations returned exit code 2 during a temporary mobile
React type-version change. The failing setup used a temporary `@types/react`
`19.3.3` pin outside the Expo-compatible range; the mobile manifest is now
restored to `@types/react: ~19.0.10`, followed by a frozen dependency install.
The failure does not reproduce on the current tree:

| Retest | Result |
|---|---|
| `pnpm --filter @exaearn/website typecheck` | Passed |
| `pnpm --filter @exaearn/mobile exec tsc --noEmit --pretty false` | Passed |
| `pnpm typecheck` | Passed: 11 of 11 workspace tasks |

No further TypeScript source workaround was needed; the compatible dependency
pin is the fix. Keep that pin aligned with the Expo SDK.

## Validation results

| Check | Result |
|---|---|
| Frozen pnpm install | Passed; lockfile is up to date. Dependency install scripts were intentionally ignored. |
| Workspace lint | Passed: 4 of 4 tasks. |
| Workspace typecheck | Passed: 11 of 11 tasks. See the failure investigation above. |
| Workspace production build | Passed with `pnpm exec turbo build --concurrency=1`: 10 tasks. An initial parallel run hit a pnpm workspace-state JSON parsing error; frozen reinstall and serial rerun passed. |
| Workspace tests | Passed: 5 tasks, 50 test cases across auth (3), launchpad (5), blockchain preview/contract tests (11), and blockchain service (31). |
| Mobile-specific validation | Earlier branch validation recorded Android Expo JS export and focused security/error tests passing. Native EAS signing/store validation remains outstanding. |
| Laravel unit suite | Passed: 32 tests, 131 assertions, including the production-auth bypass regression test. |
| Laravel route registry | Passed: `php artisan route:list --json` resolved 1,511 routes. Webhook signature/throttle middleware and login/registration throttles remain in place. |
| ExaPay and other PostgreSQL-backed feature tests | Blocked: PostgreSQL at `127.0.0.1:5432` refused connections. This includes the financial/auth feature tests; SQLite is not claimed as equivalent. |
| Full Laravel suite | Blocked by unavailable PostgreSQL. |
| Composer | `composer validate --strict` and `composer audit` passed. `web-auth/webauthn-lib` is locked. |
| Production configuration and safety fixtures | Passed; financial controls fail closed by default. |
| Migration classification | Passed: 22 data migrations, 3 requiring PostgreSQL rehearsal, 168 review-required, and 2 safe-automated. Live migration/rollback rehearsal remains outstanding. |
| PHP bootstrap syntax | Passed (`php -l`). |
| Source-corruption check | Passed. |
| Git whitespace check | Warning: trailing spaces remain in five imported Markdown reports; no source-code whitespace warnings remain. |
| Production pnpm dependency audit | **Failed:** one high-severity `bigint-buffer@1.1.5` advisory (GHSA-3gc7-fjrx-p6mg), reached through Solana dependencies. The registry reports no patched version. Do not suppress it or force an unverified override. ([GitHub advisory](https://github.com/advisories/GHSA-3gc7-fjrx-p6mg), [OSV](https://osv.dev/vulnerability/GHSA-3gc7-fjrx-p6mg)) |
| Full secret/container/workflow scans | Not completed: Gitleaks, Trivy, Docker, and actionlint were unavailable. Filename/pattern review is not a substitute for a full secret-history scan. |

The local build and test results do not replace PostgreSQL, Redis, or
provider-backed staging validation. `pnpm install` also reports peer warnings,
including NestJS/TypeORM, Solana websocket, and reward-service Vite.

## Financial safety defaults

The backend `.env.example` was checked after integration. These remain
fail-closed:

- `FINANCIAL_SERVICES_ENABLED=false`
- `CUSTODY_PRODUCTION_ENABLED=false`
- `STAGING_WORKERS_ENABLED=false`
- All listed network withdrawal toggles are `false`.
- `EXALAUNCH_ENABLED=false` and `EXALAUNCH_DEPLOYMENT_ENABLED=false`.
- `TREASURY_MULTI_SIG_REQUIRED=true`.
- `SECURITY_API_SIGNATURE_REQUIRED=true`, with no signature secret populated.
- ExaPay real-money pilot checks remain disabled.

No live credentials were added or inspected. Do not enable deposits,
withdrawals, custody, deployment, or real-money operations without separate
explicit approval and completed controls.

## Other remote branch work

The publish branch is integrated; these branch lines were not wholesale-merged
and require separate commit-by-commit review before any further consolidation:

- `origin/chore/aws-staging-prep`
- `origin/chore/vercel-production-deploy-fixes-current`
- `origin/codex/production-deployment-prep`
- `origin/codex/vercel-pnpm-lock-repair`
- `origin/feature/all-services-integration`
- `origin/feature/mobile-app-waitlist`
- `origin/fix/pr-consolidation`
- `origin/infra/stage4-production-prep`
- `origin/security/patch-ci-findings-2026-11`
- `vercel-web-source/main` (separate remote)

Branches already contained by `origin/main` are not additional changes to
integrate. Do not merge divergent branches wholesale.

## Infrastructure, security, and external blockers

- PostgreSQL and Redis staging are unavailable locally. Run the full backend
  feature suite, migrations/rollback, queues, schedules, backup/restore, and
  reconciliation against isolated services with all money movement disabled.
- AWS identity/resources and authenticated Vercel project settings/deployed
  SHAs were not verified in this assessment. The repository's staging plan
  estimates about **$19.81/month** for a small ARM host, storage, public IPv4,
  and snapshot, with variable usage that can exceed the stated **$25/month**
  budget. A prior audit also records estimates of roughly **$260–$320/month**
  for a constrained single host and **$1,840–$2,040/month** for high
  availability. These are planning figures, not live AWS quotes, current
  forecasts, or approvals.
- Complete provider-backed staging for payment and RPC providers, webhook
  signatures, custody signing, withdrawals, reconciliation, and ledger
  controls. Keep all financial side effects disabled until then.
- Complete Expo/EAS native signing and store checks; review non-English locale
  bundles before publishing them.
- Review outstanding GitHub Dependabot/code-scanning findings and enable
  secret scanning and push protection as appropriate.
- A prior audit flagged a possibly exposed developer GitHub token. The owner
  must confirm revocation and usage review; this report contains no token value
  and no credential was inspected.
- Prior planning estimates and repository templates are not evidence of
  approved AWS architecture, budget, identity, recovery, or deployment status.

**Final decision:** This is a local review candidate, not a production-ready
release. Do not push, merge to `main`, deploy to AWS/Vercel, or enable
real-money operations until the blockers are resolved and explicit approval is
given.

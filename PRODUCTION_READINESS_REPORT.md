# ExaEarn Production Readiness Report

**Assessment date:** 2026-12-12<br>
**Candidate branch:** `release/production-integration-2026-12-12` (local only)<br>
**Base:** `origin/main` at `9f23822`<br>
**Integrated feature source:** `origin/publish/exaearn-user-work`<br>
**Disposition:** **NO-GO for production deployment or real-money operations.**

This report records checks run against the locally integrated candidate. It is
not evidence of production infrastructure health. The changes have not been
pushed, deployed, merged to `main`, or used to enable custody or financial
operations.

## Integration status

- Reviewed and resolved all index conflicts from the selected publish-branch
  integration; the current index has no unmerged paths and the tracked-file
  scan finds no conflict markers.
- Reconciled the workspace manifests and regenerated `pnpm-lock.yaml`; frozen
  pnpm installation succeeds.
- Preserved both website experiences: localized discovery at `/more` and the
  API-backed, account-synced catalog at `/services`.
- Kept the protected recent-authentication checks on ExaPay administration
  routes and adjusted the focused test setup rather than weakening middleware.
- Created local backup refs before integration:
  `backup/pre-production-integration-2026-12-12-a72ae2e` and
  `backup/pre-publish-squash-2026-12-12-540a458`.
- The publish branch is integrated into this candidate; this does **not** mean
  all remote branches have been merged or certified.

## Verified checks

| Check | Result |
|---|---|
| Frozen pnpm install | Passed; lockfile is up to date. Dependency install scripts were intentionally ignored. |
| Workspace lint | Passed (4 tasks). |
| Workspace typecheck | Passed (11 tasks), including the Expo-compatible mobile React types. |
| Workspace build | Passed with `pnpm exec turbo build --concurrency=1` (10 tasks). The first parallel `pnpm build` invocation hit a pnpm workspace-state JSON error; a frozen reinstall followed by a serial build passed. |
| Workspace tests | Passed (5 tasks): 3 auth tests, 5 launchpad tests, 11 blockchain/contract tests, and 31 blockchain-service tests. |
| Website validation | Typecheck, lint, localization test, and production build passed. Only English is approved for publishing; other locale bundles need translation review. |
| Laravel unit tests | 31 passed (128 assertions). |
| ExaPay PostgreSQL feature tests | Blocked: PostgreSQL at `127.0.0.1:5432` refused connections. No SQLite substitution is claimed as equivalent. |
| Full Laravel suite | Blocked by the same unavailable PostgreSQL service. |
| Composer manifest | `composer validate --strict` passed; `web-auth/webauthn-lib` is locked. |
| Production configuration validation | Passed, including fail-closed example/fixture checks. |
| Migration classification | Passed: 22 data migrations, 3 requiring PostgreSQL rehearsal, 168 review-required, and 2 safe-automated. A live migration/rollback rehearsal remains outstanding. |
| PHP bootstrap syntax | Passed (`php -l`). |
| Source-corruption check | Passed. |
| Git whitespace check | Warning: trailing spaces remain in five imported Markdown reports; source-code whitespace was normalized. |
| Production dependency audit | **Failed:** one high-severity `bigint-buffer` advisory (GHSA-3gc7-fjrx-p6mg), reached through `@solana/spl-token` → `@solana/buffer-layout-utils`. The registry reports no patched version. Do not mask this with an unverified override; track and resolve before production approval. |

The local build/test results do not replace PostgreSQL, Redis, staging-provider,
or production deployment validation. `pnpm install` also reports remaining
peer-dependency warnings, including NestJS/TypeORM, Solana websocket, and the
reward-service Vite dependency.

## Safety defaults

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
explicit approval and completed operational controls.

## Remaining branch work

The current candidate integrates `origin/publish/exaearn-user-work`. These
remote branch lines were not wholesale-integrated into this candidate and need
separate review against the current tree before any further consolidation:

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
integrate. Do not merge divergent branches wholesale; compare their unique
commits and validate any selected changes first.

## External blockers

1. Resolve the high-severity `bigint-buffer` dependency advisory when a safe
   supported remediation is available; rerun the production dependency audit.
2. Provide isolated PostgreSQL and Redis staging services; run the full Laravel
   suite, migration/rollback rehearsal, queue and scheduler checks, and restore
   validation.
3. Complete provider-backed staging validation for payments, RPC endpoints,
   webhook signatures, custody signing, withdrawals, reconciliation, and
   ledger controls while financial side effects remain disabled.
4. Confirm authenticated Vercel project settings and deployed SHAs, and
   complete AWS identity, cost, network, backup, monitoring, and recovery
   reviews. No Vercel/AWS production configuration was accessed or changed.
5. Complete mobile Expo/EAS production export/signing checks and review
   non-English locale translations.
6. Resolve remaining peer-dependency warnings and run the complete CI matrix.
7. Review outstanding GitHub Dependabot/code-scanning findings and enable
   secret scanning and push protection as appropriate.

**Final decision:** This is a local review candidate, not a production-ready
release. Do not push, merge to `main`, deploy, or enable real-money operations
without explicit approval.

## Final post-merge validation — 2026-12-12

### Repository and merge integrity

- `git ls-files -u` reports **0 unresolved index entries**; `.git/MERGE_HEAD`
  is absent and a tracked-file scan finds **0 conflict markers**. The current
  repository therefore has no active Git merge to finish. These checks do not
  independently confirm how many conflicts were resolved in an earlier
  session.
- The local branch is `release/production-integration-2026-12-12`, two commits
  ahead of `origin/main`. A prior local operation left roughly 902 paths staged.
  No commit, push, main-branch merge, or deployment was performed.
- Validation found an all-zero staged blob for
  `backend/api-gateway/app/Http/Controllers/RewardController.php`; the working
  tree copy was restored from the valid local `HEAD` version and its controller
  methods were cross-checked against route usage. The index still needs this
  repair staged before any future commit. The same controller on
  `origin/publish/exaearn-user-work` is also zero-filled; do not use that copy.
- Fixed a PHP method collision in `DeveloperRealtimeAuthorityController` by
  renaming its private helper, retaining the authenticated public routes and
  authorization checks. Added a production-environment regression test for
  the development authentication bypass. The source-corruption scanner now
  detects NUL bytes in source files.
- Added `.gitignore` exclusions for `AppData`, AWS/SSH credential locations,
  Terraform state and plans, and local AWS SAM data. `git check-ignore` verified
  representative paths. Tracked-path review found no credential/key filename
  matches; this is not a substitute for a full secret-history scan. A
  previously exposed developer GitHub token still requires owner-confirmed
  revocation and usage review.
- Worktree `git diff --check` passes. The pre-existing staged index still has
  whitespace errors on files whose worktree copies were corrected. Review and
  stage only those exact paths before treating the index as validated.

### Validation performed

| Area | Result |
| --- | --- |
| pnpm frozen offline lockfile validation | Passed for 19 workspace projects; no dependency manifest or lockfile edits were needed. |
| Workspace typecheck and lint | Passed: 11 typecheck tasks and 4 lint tasks. |
| Production builds | Passed: serial Turbo build, 10 tasks; Android Expo JS export also passed. Native EAS signing/store validation remains outstanding. |
| Workspace automated tests | Passed: auth (3), launchpad (5), contracts (9), blockchain service (31); 48 total. |
| Mobile focused security/error tests | Passed, including offline journal, authenticated reconciliation, signed QR and offline transfer coverage. |
| Laravel unit tests | Passed: 31 baseline tests plus the new production auth-bypass test (1); the latter passed with 3 assertions. |
| Laravel route registry | Passed: `php artisan route:list --json` booted and resolved 1,511 routes. Deposit, withdrawal confirmation, treasury and NFT webhooks retain signature middleware and throttling; login and registration routes remain throttled. |
| Staging safety tests | Passed: 2 feature tests and 10 staging unit tests. |
| Source corruption and production config fixtures | Passed; NUL-aware scanner reports no remaining source corruption. |
| Composer strict validation and audit | Passed. |
| pnpm production dependency audit | **Failed:** one high-severity `bigint-buffer@1.1.5` advisory with no patched version available in the queried registry. Keep production blocked; do not suppress or force an unverified override. [GitHub Advisory](https://github.com/advisories/GHSA-3gc7-fjrx-p6mg), [OSV](https://osv.dev/vulnerability/GHSA-3gc7-fjrx-p6mg). |
| PostgreSQL-backed financial/auth feature tests | **Blocked:** local PostgreSQL at `127.0.0.1:5432` refused connections. Developer-auth security feature tests (7) and focused ledger engine tests (3) could not run. SQLite was not substituted because it does not validate PostgreSQL row-locking behavior. |
| Full automated secret/container/workflow scans | Not completed: Gitleaks, Trivy, Docker and actionlint are unavailable in this environment. The filename/pattern review is limited and cannot establish absence of secrets in history. |

The backend continues to fail closed for financial operations: production
custody and financial services, staging workers, network withdrawals, and
ExaLaunch deployment remain disabled. Treasury multisig and API signature
requirements remain enabled. No production money movement was enabled.

### AWS preparation and cost decision

No AWS resources were provisioned or changed. AWS caller identity could not be
confirmed in this environment, so account, region, budgets, IAM, network,
backup and monitoring settings have not been validated. Repository staging
configuration explicitly says staging only and must not be treated as a
production architecture. Its baseline estimate is about **$19.81/month** for
one small ARM host, 30 GiB encrypted gp3 storage, public IPv4 and a snapshot;
variable usage may exceed $25/month.

The production-preparation pull request remains draft/unmerged and does not
represent an approved architecture. Its documented estimates are **$260–$320
per month** for a constrained single host or **$1,840–$2,040 per month** for
high-availability compute with managed database/cache services, compared with
the stated **$25/month** account budget. These estimates need an owner-approved
architecture and current AWS pricing review before configuration is treated
as deployable. No production AWS deployment configuration is certified by
this validation.

### Remaining blockers and decision

1. Resolve the high-severity dependency advisory through a verified vendor
   fix or remove the affected dependency safely, then rerun the audit.
2. Run the PostgreSQL-backed authentication, ledger, deposit/withdrawal,
   migration and rollback tests against an isolated PostgreSQL service; also
   validate Redis, queues, scheduled work, backups and restore.
3. Complete provider-backed staging checks for custody signing, webhook
   signatures, reconciliation, RPC/payment paths and withdrawal controls while
   real-money side effects remain disabled.
4. Complete a full secret-history scan and confirm revocation and usage review
   for the previously exposed developer token.
5. Obtain approval for an AWS architecture and budget that fit the account;
   validate AWS identity and deploy/recovery configuration only after that
   approval. Current cost options exceed the stated budget.
6. Review and correct the staged index, including the zero-filled controller
   blob and cached whitespace diagnostics, then rerun staged-diff validation.
   No broad staging or commit was performed as part of this validation.
7. Complete native EAS signing, mobile release checks, outstanding dependency
   warning review and the remaining CI/security scan matrix.

**Final decision: NO-GO for AWS production deployment and real-money use.**
Local application builds and several test suites pass, but the security,
database, staged-index, architecture/budget and operational blockers above
remain unresolved. Preserve the financial fail-closed configuration until
these gates pass and the owner approves deployment.

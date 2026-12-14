# ExaEarn Production Readiness Audit

> Historical pre-integration snapshot. This assessment predates the local
> integration of `origin/publish/exaearn-user-work` and its conflict
> resolutions. Statements below about unresolved merge paths, current tests,
> and branch state describe that earlier snapshot only. See
> [PRODUCTION_READINESS_REPORT.md](./PRODUCTION_READINESS_REPORT.md) for the
> latest candidate status and verified blockers.

**Assessment date:** 2026-12-12<br>
**Repository:** `ExaEarn/ExaEarn-app`<br>
**Audited base:** `origin/main` at `9f23822f222d05cffc59b1e90e40ffc78cb58362`<br>
**Integration branch:** `release/production-integration-2026-12-12` (local only; one commit ahead of `origin/main`, not pushed)<br>
**Disposition:** **NO-GO for production deployment or real-money operations.**

No merge to `main`, push, production deployment, AWS provisioning, DNS change, live credential inspection, or real-money activation was performed. Existing uncommitted workspace changes were preserved. The report records only evidence gathered in this workspace and read-only GitHub checks; production service state remains unverified where access was unavailable.

## Executive summary

The current `main` applications and backend pass the local build and test checks listed below, after fixing four reviewed security issues and two directly observed workspace/test-command problems. That does not establish production readiness:

- The release branch candidates are divergent. A dry-run merge of `publish/exaearn-user-work` into `origin/main` reports **27 conflicting paths**. No branch was merged.
- The standalone launchpad is not present on `main`; its branch-only implementation and deployment config have not been built or production-verified.
- Vercel CLI is installed but unauthenticated. Production project links, domains, root directories, environment-variable presence, production branch, and deployed commit hashes could not be verified.
- The separate `vercel-web-source/main` remote is **48 commits behind and 4 ahead** of `origin/main`. If a production project is connected to that source, it is a plausible explanation for stale production content, but the live connection was not verifiable.
- AWS CLI is installed, but no AWS identity is configured. PostgreSQL and Redis are not reachable locally, and Docker is unavailable. AWS resources, migrations on PostgreSQL, queues, schedules, backups/restores, alarms, and rollback behavior remain unverified.
- GitHub currently reports **21 high, 35 medium, and 7 low Dependabot alerts**, plus **2 error and 5 warning code-scanning alerts**. Secret scanning, push protection, and Dependabot security updates are disabled.
- The draft AWS PR's own design document says the proposed pilot is not financially safe or capacity-verified for production. It estimates $33.50/month before tax, support, and variable charges and explicitly says not to deploy it yet.

## Phase 1 — GitHub reconciliation

### Fetch and branch state

`git fetch --all` completed for `origin` and `vercel-web-source`. GitHub lists **15 branch names on `origin`**. Ahead/behind counts below compare each branch with `origin/main`; counts are commits, not feature-completion claims.

| Origin branch | Behind | Ahead | PR evidence / disposition |
|---|---:|---:|---|
| `chore/aws-staging-prep` | 21 | 17 | PR #2 closed; do not merge wholesale |
| `chore/expo-eas-cicd` | 1 | 0 | PR #1 merged |
| `chore/vercel-production-deploy-fixes` | 17 | 0 | PR #8 merged |
| `chore/vercel-production-deploy-fixes-current` | 21 | 2 | No open PR; contains Vercel changes and other code, inspect selectively |
| `codex/production-deployment-prep` | 21 | 26 | PR #3 closed |
| `codex/vercel-pnpm-lock-repair` | 21 | 1 | PR #5 closed |
| `docs/security-status-2026-11-27` | 10 | 0 | PR #11 merged |
| `feature/all-services-integration` | 21 | 13 | PR #7 closed |
| `feature/mobile-app-waitlist` | 21 | 14 | Waitlist implementation remains on this branch |
| `fix/pr-consolidation` | 11 | 94 | PR #9 closed; highly divergent, do not merge blindly |
| `fix/pr-consolidation-safe` | 13 | 0 | PR #10 merged |
| `infra/stage4-production-prep` | 9 | 8 | PR #4 open, draft, blocked |
| `main` | 0 | 0 | Current upstream tip |
| `publish/exaearn-user-work` | 21 | 8 | Divergent; 27 merge conflicts in dry-run |
| `security/patch-ci-findings-2026-11` | 21 | 29 | PR #6 closed |

The local `main` branch also contains local-only commit `260a464` and is 21 commits behind `origin/main`; `publish/exaearn-user-work` contains that commit in its history. The existing local `release/production-candidate-2026-12-12` was at the same commit as `origin/main`, with local changes in the worktree.

### Unmerged candidate features

The following work is visible on non-main branches and is not certified complete solely by its commit title:

- `publish/exaearn-user-work`: commit `a2a1470` adds a standalone `apps/launchpad` Vite application, tests, and `vercel.json`; earlier commits include cross-platform/mobile/API changes, localization/support work, ExaCard/Smart Access UI, and project synchronization.
- `feature/mobile-app-waitlist`: adds a mobile waitlist on top of a long divergent series.
- `feature/all-services-integration`: backend All Services catalog integration; its PR #7 is closed, not merged.
- `chore/vercel-production-deploy-fixes-current`: Vercel configuration/build changes, phone-verification controller/tests, and other changes; 24 changed paths, 2 commits ahead but 21 behind. It is not a Vercel-only branch.
- `infra/stage4-production-prep`: AWS infrastructure baseline and API/runtime changes, still draft and blocked in PR #4.
- `codex/production-deployment-prep`, `security/patch-ci-findings-2026-11`, `chore/aws-staging-prep`, and consolidation branches contain overlapping changes but are stale/divergent or have closed PRs. They must be compared commit-by-commit, not merged wholesale.

The publish/main merge-tree dry run found conflicts in **27 paths**, including mobile app/config screens, website pages/styles, Laravel services/bootstrap/tests and Composer lock, root package/lock, Vercel config/ignore script, Metro patch, workflow, and security audit policy. No merge was attempted because resolving these safely requires feature-by-feature review and regression tests.

### Pull requests

- PRs #1, #8, #10, and #11 are merged.
- PRs #2, #3, #5, #6, #7, and #9 are closed without merge.
- PR #4 (`infra/stage4-production-prep`) remains open and draft. Its current reported checks include failures for `blockchain-safety`, `node-realtime`, and CodeQL; several other checks and five Vercel preview contexts succeeded. Preview success is not production deployment evidence.
- The integration branch has one local commit, `a72ae2e` (`chore: preserve production readiness and security improvements`), directly ahead of `origin/main`. It contains the local security remediations and workspace validation fixes, but does not integrate the divergent feature branches. It has not been pushed and is not ready for a PR. The current custody environment-example update and audit report are uncommitted.

## Phase 2 — Application verification

### Local validation results

| Check | Result |
|---|---|
| `pnpm install --frozen-lockfile` | Passed; pnpm warned about ignored dependency build scripts and peer mismatches |
| `pnpm lint` | Passed; one existing unused `eslint-disable` warning in `apps/web/src/features/home/ForYouFeed.jsx:20` |
| `pnpm typecheck` | Passed: 10 workspace tasks |
| `pnpm build` | Passed: 9 configured workspace tasks, including website, web, admin, developers, listing and shared packages |
| `pnpm exec turbo run test --concurrency=1` | Passed: 31 blockchain-service Jest tests and 5 Solidity tests |
| Laravel API `php artisan test` | Passed: 623 tests, 1 skipped, 5,028 assertions |
| Blockchain service Jest suite | Passed: 31 tests across 7 suites |
| Hardhat contract tests | Passed: 5 tests |
| Hardhat compile | Passed; reported “Nothing to compile” after contract tests compiled the configured sources |
| Reward service Vite build | Passed |
| Blockchain gift-card TypeScript build | Passed |
| Mobile Android Expo export | Passed: 1,017 modules; required clearing Metro cache and limiting workers |
| `pnpm audit --prod` | Passed: no known production dependency vulnerabilities |

The first parallel JavaScript test run exceeded its 5-second child-process limits under CPU contention; rerunning the full suite serially passed. The first Expo export also failed from a stale/contended Metro cache; a clean, single-worker export passed. Neither initial failure remains reproducible in the verified run.

### Application gaps and explicit incomplete states

- `apps/launchpad` is absent from `main`; it is not included in the successful main-branch build and its branch-only tests were not run.
- The website roadmap explicitly labels mobile, ExaToken, reserves, and proof-of-reserves work as “IN DEVELOPMENT” (see `apps/website/src/main.tsx`). This is disclosed product status, not proof that other modules are complete.
- No production API or provider health check was possible. Laravel tests use SQLite (`phpunit.xml`); local PostgreSQL `127.0.0.1:5432` and Redis `127.0.0.1:6379` were both unreachable.
- The `blockchain` workspace test script was wired to the canonical blockchain-service contract tests because its own folder has no tracked contracts/tests or declared Hardhat dependencies. The root wrapper tests now execute the real service package rather than a nonexistent local toolchain.
- Reward service has a build script but no test script in its manifest. Frontend routes and service integrations were not exercised end-to-end against production-like providers.

### Security remediations applied locally

The requested “fix all issues” action was applied in local commit `a72ae2e` on the integration branch (not pushed):

1. Treasury withdrawals now require different approver and signer identities when `TREASURY_MULTI_SIG_REQUIRED` is true; the queue job independently enforces the same rule.
2. The old hot-wallet sender no longer returns a synthetic transaction hash. It fails closed until an actual production signer/broadcaster is configured.
3. Custody withdrawals now require the network state to be `OPERATIONAL`; all network withdrawal toggles default to false.
4. API request signatures default to required in production. Missing signatures fail closed. No client-side `X-EXA-SIGNATURE` implementation was found, so production financial API routes will remain unavailable until a safe server-side signing design and integration are completed; do not embed a shared HMAC secret in web/mobile clients.

Focused tests and the complete Laravel suite passed with these changes. The custody section added to `.env.example` remains an uncommitted documentation/configuration example; it keeps custody disabled and withdrawal toggles false by default.

## Phase 3 — Vercel deployment audit

### Verified locally / from GitHub

- Vercel CLI version `68.2.0` is present, but `vercel project ls --all --json` returned `login_required`. No production Vercel settings, variable names, domains, or deployment commit hashes could be retrieved.
- Local project linkage metadata exists for `exaearn-web`, `exaearn-developers`, and `exaearn-listing`. It is not sufficient to establish repository connection, root directory, production branch, or environment configuration. GitHub preview statuses also show projects named `exaearn-admin` and `exa-earn-app-website`.
- The second Git remote `vercel-web-source` points to `Kendrick9470/exaearn-app`; its `main` is 48 commits behind and 4 ahead of `origin/main` (tip dated 2026-08-09). This is a credible stale-source cause only if the live projects are connected to it; that connection could not be verified.
- The root `vercel.json` runs `../../scripts/...`, which is only valid when the Vercel project build working directory is under `apps/website`. If the configured root directory is the repository root, those paths are invalid. The required root-directory setting could not be checked.
- `apps/admin`, `apps/developers`, `apps/listing`, and `apps/web` each contain Vercel configuration; the website uses the root configuration. The launchpad config exists only on the unmerged publish branch. No launchpad production Vercel project/status was verified.
- Vercel preview contexts on PR #4 succeeded for website, admin, developers, listing, and web; they do not prove that the production domains serve the intended commit.

### Required live verification before release

For every Vercel project, record the connected repository, production branch, root directory, install/build command, output directory, required environment-variable **names/presence** (never values), latest production deployment SHA, assigned domains, and deployment status. Compare the production SHA with the approved integration commit, not merely `main` or a preview.

## Phase 4 — AWS production preparation

- AWS CLI is installed, but `aws sts get-caller-identity` found no configured AWS credentials. No AWS resources were queried or changed.
- Docker is unavailable. No container image build, Compose validation/startup, CloudFormation lint/validation, or ARM64 test was performed.
- Local PostgreSQL and Redis ports are closed. Database migration state, queue workers, scheduler, backup/restore, monitoring, alerts, and rollback were not validated against production-like infrastructure.
- The only proposed production baseline found is in draft PR #4, not on `main`. Its README explicitly says “Do not deploy this stack yet,” describes a single-AZ pilot with no high availability, and says capacity is unmeasured. Its estimated $33.50/month is before taxes, support charges, egress, and variable usage; it cannot be claimed to meet a $35 all-in budget.
- Required production configuration includes Laravel `APP_KEY`, PostgreSQL `DB_*`, Redis/queue settings, private service/webhook secrets, treasury and custody gates, per-network RPC endpoints/chain IDs, approved payment and email provider credentials, KMS/SSM settings, and monitoring/backup destinations. Values were not printed or inspected.
- Production safety gates still required: disabled-by-default deposits/withdrawals/custody/trading until approval; a real HSM/MPC/external signer; approval and reconciliation controls; tested migration/rollback and restore; operator alerts; ARM64 container/runtime tests; and written cost/security/operations approval.

## Security status

| Control / finding | Current evidence |
|---|---|
| Withdrawal signer separation | Fixed locally; service and queue job checks covered by tests |
| Synthetic hot-wallet tx hash | Removed; send path now blocks until real signing/broadcast integration |
| Custody network state | Fixed locally; default network withdrawals disabled and non-operational networks rejected |
| API HMAC default | Fixed locally to fail closed in production; client integration is a release blocker |
| Dependabot alerts | 21 high, 35 medium, 7 low open |
| Code scanning | 2 error, 5 warning open |
| Secret scanning | Disabled |
| Push protection | Disabled |
| Dependabot security updates | Disabled |
| Local production dependency audit | No known vulnerabilities reported by `pnpm audit --prod` |

The local audit result does not clear GitHub alerts or prove the deployed images are current. Enable the repository scanning controls and resolve the outstanding alerts before release.

## Production blockers and approval gates

1. Review and resolve the 27 merge conflicts in a feature-aware integration, preserving both `main` and branch work; do not merge the stale consolidation branches wholesale.
2. Review and test launchpad, mobile waitlist, localization/support, All Services, and Vercel configuration changes individually. Run launchpad build/test after it is integrated.
3. Authenticate Vercel read-only and verify all production project links, branch/root/build settings, domains, required variable names, and deployed SHAs.
4. Resolve GitHub Dependabot and CodeQL findings; enable secret scanning and push protection.
5. Establish PostgreSQL/Redis staging, run migrations/rollback and restore drills, and validate queues/scheduler with financial side effects disabled.
6. Resolve peer warnings (notably NestJS TypeORM/Nest version mismatch and reward-service Vite peer mismatch), then rerun frozen install, lint, typecheck, tests, and builds.
7. Approve an AWS budget and architecture; complete container/ARM64, capacity, network, backup, monitoring, and recovery validation. PR #4 remains draft/blocked.
8. Complete the production-safe signer and API-signature client architecture. Keep real-money operations disabled until separate written approval.

## Commands for the approved release workflow

These are instructions for a later approved release; none of the production commands below was run:

```powershell
corepack pnpm@10.34.5 install --frozen-lockfile
corepack pnpm@10.34.5 lint
corepack pnpm@10.34.5 typecheck
corepack pnpm@10.34.5 build
corepack pnpm@10.34.5 exec turbo run test --concurrency=1
Push-Location apps\mobile
pnpm exec expo export --platform android --output-dir dist
Pop-Location
Push-Location backend\api-gateway
php artisan test
Pop-Location
pnpm --filter exaearn-blockchain-service contracts:test
pnpm --filter exaearn-blockchain-service contracts:compile
```

After review, branch publication and PR creation would be:

```powershell
git push -u origin release/production-integration-2026-12-12
gh pr create --base main --head release/production-integration-2026-12-12
```

These commands are not ready to run until the integration conflicts are resolved and changes are committed. After separate production approval, use the authorized Vercel project deployment workflow. The AWS deploy/rollback scripts in PR #4 are branch-only and must not be executed until that draft is reviewed, merged, and the explicit cost/security/financial gates are approved.

## Domain-by-domain verification checklist

Actual production domains could not be read from Vercel; fill them from the authenticated Vercel project inventory before approving deployment.

| Application | Vercel project / source | Verify after approved deployment |
|---|---|---|
| Public website | `exa-earn-app-website`; root Vercel config | Exact assigned domain(s), `apps/website` root behavior, marketing routes, sitemap/robots, TLS, deployment SHA |
| Exchange web app | `exaearn-web`; `apps/web` | Exact assigned domain(s), auth/session, deposit/withdraw/trade routes remain gated, API health, SHA |
| Admin | `exaearn-admin`; `apps/admin` | Exact admin domain, access protection/2FA, RBAC, no public exposure, SHA |
| Developer portal | `exaearn-developers`; `apps/developers` | Exact domain, API auth/docs/webhooks, production access gates, SHA |
| Token listing | `exaearn-listing`; `apps/listing` | Exact domain, listing APIs and unavailable-state behavior, SHA |
| Launchpad | No main-branch app; branch-only `apps/launchpad` | Do not deploy until branch changes are reconciled, app built/tested, and a Vercel project/domain is confirmed |
| Mobile | Expo/EAS, not Vercel | Android/iOS production builds, signing, store metadata, update channel, API endpoints, crash/rollback and store review |

For each domain: verify DNS target and TLS certificate; confirm the production deployment SHA equals the approved release; check HTTP/HTTPS and canonical redirects; exercise public routes and SPA deep links; verify API health and CORS; test authentication and role boundaries; confirm financial flows remain disabled unless separately approved; inspect browser/network errors; and check logs/alerts after smoke tests.

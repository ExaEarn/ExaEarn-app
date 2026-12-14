# ExaEarn Production Readiness Report

**Assessment date:** 2026-12-13<br>
**Candidate branch:** `release/production-integration-2026-12-12`<br>
**Base:** `origin/main` at `9f23822`<br>
**Latest source under comparison:** `origin/publish/exaearn-user-work` (`a2a1470`)<br>
**Decision:** **NO-GO for production deployment or real-money operations.**

This report consolidates the pre-integration audit and the current candidate validation. CI repair commits are on the PR branch; no merge to `main`, AWS/Vercel deployment, credential inspection, or real-money activation has been performed.

## Integration and repository integrity

- The local release snapshot has zero unmerged paths and no conflict markers.
  It is not an exact tree copy of the latest publish branch; the remaining
  branch comparison and review limitations are recorded below.
- The candidate reconciles the localized `/more` discovery page with the
  API-backed `/services` catalog, keeps recent-authentication protection on
  ExaPay administration routes, and retains the API signature requirement.
- The publish branch contains an all-NUL `RewardController.php` blob (8,793
  bytes). The candidate and index contain the valid PHP implementation
  (7,976 bytes, no NUL bytes); do not use the incoming corrupt blob.
- The `DeveloperRealtimeAuthorityController` method collision was resolved
  without removing its authenticated routes. A production-authentication
  bypass regression test is present and passes in the Laravel unit suite.
- Missing Laravel API bindings for public ExaAI/ExaCard catalogs, buy-crypto
  quotes, reference tickers, options market data, Solana smart-money activity,
  KYC status, password changes, Copy Trading terms, and Trading Guidelines are
  restored with scoped throttling and the required user/admin authorization.
  Options order routes remain explicitly disabled.
- ExaLaunch capability reporting and sandbox previews now work locally when
  the blockchain service is unconfigured. The preview remains local-only with
  null mint/signature values; configured-service failures are not swallowed.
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
| Frozen pnpm install | Lockfile resolution passes (`Lockfile is up to date`), but local package linking stalled on Windows before completion. Do not claim full install/build validation. |
| Workspace lint/typecheck/build/tests | Not rerun on this candidate because the local pnpm install did not complete linking. Previous branch results are historical only. |



| Mobile-specific validation | Earlier branch validation recorded Android Expo JS export and focused security/error tests passing. Native EAS signing/store validation remains outstanding. |
| Laravel unit suite | Passed: 32 tests, 131 assertions, including the production-auth bypass regression test. |
| Laravel route registry | Passed: `php artisan route:list` resolves 1,551 routes, including the restored feature routes. Webhook signature/throttle middleware and login/registration throttles remain in place. |
| Copy Trading feature suite | Blocked locally: existing PostgreSQL service on `127.0.0.1:5432` reported startup in progress. The suite did not reach assertions. |
| Full Laravel suite | Not rerun after the focused fixes. The preceding full run was 796 passed, 19 failed, 3 skipped; most failures were missing routes or unavailable blockchain-service configuration. Do not claim a full-suite pass. |
| Composer security audits | Passed after updating the API gateway and reward service dependency locks; both report no advisories. |
| Production configuration and safety fixtures | Passed; financial controls fail closed by default. |
| Migration classification | Passed: 22 data migrations, 3 requiring PostgreSQL rehearsal, 169 review-required, and 2 safe-automated. No unclassified migration remains. Live migration/rollback rehearsal remains outstanding. |
| PHP bootstrap syntax | Passed (`php -l`). |
| Source-corruption check | Passed. |
| Git whitespace check | Warning: trailing spaces remain in five imported Markdown reports; no source-code whitespace warnings remain. |
| Production pnpm dependency audit | Prior branch audit recorded removal of the `bigint-buffer` high advisory and remaining moderate/low findings. Candidate audit must be rerun in CI after frozen install. |
| Full secret/container/workflow scans | Not completed: Gitleaks, Trivy, Docker, and actionlint were unavailable. Filename/pattern review is not a substitute for a full secret-history scan. |

The disposable PostgreSQL test clusters were bound to loopback and stopped
after use; a separate pre-existing local PostgreSQL process on port 5432 was
not used or modified. Redis and provider-backed staging validation remain
outstanding. `pnpm install` also reports peer warnings, including
NestJS/TypeORM, Solana websocket, and reward-service Vite.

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
  budget. A prior audit also records estimates of roughly **$260â€“$320/month**
  for a constrained single host and **$1,840â€“$2,040/month** for high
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

## Two-instance Lightsail production architecture

The approved architecture has been documented and prepared as local review
assets; **no AWS resources were created, no credentials were inspected, and no
deployment was run**.

- Backend: `exaearn-production-backend`, 8 GB / 2 vCPU Lightsail plan,
  estimated $44/month; PHP-FPM Laravel API, PostgreSQL, Redis, blockchain
  monitoring/WebSockets, Laravel reward jobs, queue, scheduler, Nginx and
  Caddy.
- Custody: `exaearn-production-custody`, initial 2 GB / 2 vCPU plan,
  estimated $12/month; separate private mTLS gateway, custody policy checks
  and durable SQLite replay protection. Combined requested Lightsail plans
  are about $56/month before security, backup and variable costs.
- Architecture, operating procedures, chain assessment and cost gates are in
  [infrastructure/production/README.md](</C:/Users/MY PC/Desktop/EXAEARN/infrastructure/production/README.md>).
  Independent backend/custody Compose files, firewall/monitor/deploy scripts,
  policy template and KMS role-policy template are under
  [infrastructure/production/](</C:/Users/MY PC/Desktop/EXAEARN/infrastructure/production>).
- The existing Laravel custody request, risk, approval, ledger and
  reconciliation flow is retained. The signer boundary now uses
  `SigningProviderInterface`; development remains the default provider and an
  explicit `external_signer` provider uses HTTPS mTLS plus HMAC-SHA256 signed
  requests. The custody endpoint binds to the private IPv4 only, checks
  timestamps/nonces with durable SQLite replay protection, and evaluates
  independent network/asset/address/amount/fee/approval policy.
- This is **not an operational signing service**: custody always reports
  signing disabled. Chain transaction construction/decoding, byte-to-policy
  verification, approval enrollment and AWS KMS/HSM adapters are not
  implemented. The current backend sends withdrawal metadata rather than
  complete serialized chain transactions. The custody gateway therefore
  returns an explicit failure instead of signing; even a configured
  `external_signer` cannot enable money movement.
- No raw wallet key or seed phrase is added to the backend deployment. The
  blockchain container receives empty wallet-key/mnemonic environment values.
  The existing Node HD-wallet implementation still needs a separate,
  reviewed deposit-key migration before production use.
- All example custody, financial-service, worker and network-withdrawal
  switches remain false; production deployment scripts require the
  development signer and disabled flags, and custody deployment refuses any
  enabled signing/withdrawal policy.

### AWS signing options and budget

AWS KMS supports secp256k1 ECDSA and Ed25519 primitives, but the per-network
chain adapters, transaction encodings and key derivation/recovery flows are
not implemented or approved. Bitcoin Taproot/Schnorr is not supported by the
documented KMS signing key specs. The current KMS option is only a candidate
for EVM, Bitcoin non-Taproot, Solana, XRPL and Tron after chain-specific
interoperability/security tests.

At current published list estimates, eight KMS keys (one per configured
network) add about $8/month, with asymmetric signing requests at $0.15 per
10,000. One KMS interface endpoint would add about $7.30/month plus data
processing if Lightsail private routing supports it; two endpoint AZs would
bring the known subtotal to about $78.60/month before snapshots/logs/traffic.
CloudHSM at AWS's published $1.60/HSM-hour example rate would cost about
$2,336/month for two HSMs at 730 hours. Snapshot, CloudWatch/CloudTrail,
data-processing and transfer costs are not fixed here and need a region-specific
estimate before provisioning.

The exact Lightsail IAM-role credential path and private networking/KMS
reachability were **not verified** for a selected region/account. The custody
container deliberately has no outbound network or AWS SDK/credentials. Do not
use static AWS access keys or add broad egress to bypass this blocker. The IAM
policy is a placeholder for a custody-only instance role and must be replaced
with exact approved key ARNs and validated in AWS before use.

### New validation results and limitations

| Check | Result |
|---|---|
| Laravel unit suite after signer binding changes | Passed: 38 tests, 162 assertions. |
| Remote signer contract tests | Passed: exact-body HMAC, refusal on non-success, HTTPS-only URL, signing-disabled health, development default binding, and no fallback for unimplemented providers. |
| Standalone custody protocol test | Passed: valid request authentication, duplicate-nonce rejection, and disabled-policy rejection. |
| PHP syntax checks | Passed for changed Laravel/provider, custody gateway and protocol-test files. |
| Production Compose/policy syntax | Both Compose files parsed as YAML (8 backend services, 2 custody services); policy and IAM templates parsed as JSON. |
| Safety defaults | Passed: `.env.example` and custody policy keep custody/signing, financial services, and every configured network withdrawal disabled. |
| Shell script syntax | Passed with Git Bash `bash -n`; scripts were not executed. |
| `git diff --check` | Passed; Git reported only working-tree line-ending normalization warnings. |
| Docker image/Compose runtime validation | Not run: Docker CLI is unavailable in this environment. No container was built or started. |
| AWS IAM/network/KMS, certificate enrollment, snapshots, monitoring and restore | Not run or provisioned; account/region configuration and cost approval remain outstanding. |

## Release synchronization and deployment follow-up â€” 2026-12-12

No push, merge to `main`, Vercel/AWS deployment, or real-money activation was
performed. A local backup reference was created before these changes:
`backup/pre-deployment-sync-20261212-145537`.

### Branch reconciliation

- Candidate branch `release/production-integration-2026-12-12` is four commits
  ahead of `origin/main` at `9f23822` and has no commits behind it. The latest
  publish tip remains `a2a1470`; it is eight commits ahead and 21 behind
  `origin/main`.
- The publish tip is not an ancestor of the candidate. A tree comparison
  reports 143 differing paths: 45 candidate-only paths, 95 modified paths,
  and three source-only mobile Firebase configuration files. The candidate
  contains the phone-verification controller and test with content identical
  to the publish tree, and the standalone launchpad, service-catalog, staging
  safety, ExaPay and support/localization areas are present.
- The three mobile Firebase files remain excluded from Git and ignored
  locally. `apps/mobile/app.json` still references those paths; native EAS
  builds therefore require Firebase config files to be provisioned through
  the approved external secret mechanism. Their contents were not inspected
  or copied. The 95 modified paths are not byte-identical to the publish
  branch; do not treat tree equivalence as proven or wholesale-merge that
  branch.
- Local-main commit `260a464` is not an ancestor of the candidate. Its SMS
  verification controller/tests are present in the candidate; dependency
  manifests and Metro/security audit policy have since diverged, so the old
  dependency patch was not applied wholesale. Expired audit acceptances remain
  removed.
- The candidate index has zero unmerged paths and the conflict-marker scan
  found no markers. The local worktree is intentionally not clean: prior
  Lightsail architecture work and this deployment follow-up remain
  uncommitted.

### CI/CD and live-domain state

- Vercel build commands now emit `/version.json` with app name, package version,
  full commit SHA and build timestamp for all six frontend projects. A
  post-deployment workflow checks the five currently resolving sites after
  `main` updates and on a 30-minute schedule, flags stale SHAs, and supports
  optional Slack alerts through `SLACK_WEBHOOK_URL`. Project-root mapping,
  release steps, rollback and mobile EAS configuration are documented in
  [docs/production-release-workflow.md](./docs/production-release-workflow.md).
- No second Vercel deployment workflow was added; Vercel Git integration is
  intended to remain the single preview/production deployer. Project root
  directories, production branch, domain assignments and approval settings
  still require verification in an authenticated Vercel account. The preview
  for `a2a1470` was confirmed, but does not verify settings for every project.
- Live HTTPS checks returned 200 for `exaearn.com`, `app.exaearn.com`,
  `admin.exaearn.com`, `developers.exaearn.com` and `listing.exaearn.com`.
  Their live `/version.json` endpoints are not deployed yet. DNS did not
  resolve for `launchpad.exaearn.com` or `api.exaearn.com`.
- The active GitHub `main` ruleset is now verified to require the six Developer
  Platform status checks, one approving review, up-to-date branches, dismissal
  of stale approvals and resolved review threads. No bypass actor is configured.
  The earlier HTTP 404 was caused by using the wrong update method; the ruleset
  was subsequently updated and verified by an account with repository-admin
  permission. The public repository's Free plan supports this configuration.
  The path-filtered Expo check is intentionally not a required context.
- No production AWS deployment workflow or authenticated Vercel account
  access is available here. The AWS host-side deployment scripts remain
  separately approved operations.

### Previous branch verification (historical; not current candidate evidence)

| Check | Result |
|---|---|
| Workspace lint | Passed: 4/4 tasks. |
| Serial workspace TypeScript | Passed: 11/11 tasks with `pnpm exec turbo typecheck --concurrency=1`. The default parallel invocation hit the known pnpm workspace-state JSON race. |
| Workspace tests | Passed: 5/5 test tasks. |
| Workspace production builds | Passed: 10/10 tasks. Vercel website embedding and version metadata generation for all six apps also passed. |
| Deployment metadata/smoke tests | Passed: 5 focused Node tests. |
| Laravel unit suite | Passed: 38 tests, 162 assertions. |
| Targeted PostgreSQL-backed Laravel tests | Passed: 55 tests across the nine route/ExaLaunch-affected feature suites; PostgreSQL 18.3 migrations passed on a fresh, isolated cluster at `127.0.0.1:5433`. |
| Full PostgreSQL-backed Laravel suite | Not rerun after the route and sandbox fixes; the previous full run had 796 passed, 19 failed, and 3 skipped. No full-suite pass is claimed. |
| Composer security audits | Passed for the API gateway and reward service. |
| Node dependency audit | The patched lock graph no longer reports `bigint-buffer` GHSA-3gc7-fjrx-p6mg; 0 high/critical, 1 moderate (`ajv`), 2 low (`elliptic`, `diff`) remain. |
| Solana serialization compatibility | Passed: focused Jest transfer-instruction byte assertion and u64 decode/encode round trip. Full blockchain-service test task still needs a successful run after dependency linking is restored. |
| Production configuration and fixtures | Passed; financial safety remains fail-closed. |
| Workflow YAML and Vercel JSON parsing | Passed. Local actionlint/Docker validation was unavailable; CI workflow validation has not run on this unpushed candidate. |
| Source corruption and whitespace checks | Passed; only existing line-ending normalization warnings were reported. |

### Remaining release blockers

1. Review the 95 modified source-to-candidate paths and document resolution of
   any behaviorally distinct publish changes before calling the integration
   complete.
2. Confirm the verified `main` ruleset remains enabled and that required checks
   pass on a pull request before the next approved release.
3. Verify Vercel project/domain bindings, root directories, `main` as the
   production branch, preview behavior, and post-deploy SHA reporting in the
   authenticated Vercel account. Run the new smoke workflow after a
   separately approved deployment.
4. Configure and verify DNS/TLS/project ownership for `launchpad.exaearn.com`
   and DNS plus backend health/TLS for `api.exaearn.com`.
5. Add and test the separately approved AWS production release path only after
   the Lightsail hosts, least-privilege AWS identity, recovery plan and GitHub
   production environment are available.
6. Rerun the full PostgreSQL-backed backend suite and migration/rollback
   rehearsal; complete candidate security/container scans; resolve or formally
   disposition the remaining moderate/low Node advisories.
7. Provision mobile Firebase configuration through protected external files
   and complete EAS native signing/store validation.

**Decision remains NO-GO.** This candidate is not
a validated production release. Do not merge, deploy, or enable
withdrawals, custody signing or real-money operations until all blockers are
closed and the required approvals are recorded.

The architecture is a fail-closed review candidate, **not a production release
or an authorization to provision/deploy**. Keep withdrawals, custody signing
and real-money services disabled until all chain adapters, key enrollment,
independent policy/approval, reconciliation, recovery, AWS identity/network,
security and financial validation blockers are closed and separately approved.

**Final decision:** This is a review candidate, not a production-ready
release. Production deployment and real-money operations remain blocked pending CI, reviewer approval, and explicit release approval.

## Previous validation update (historical)

This historical update records checks from the earlier workspace state; current candidate results and blockers are listed above.

### Merge and source review

- `git ls-files -u` reports **zero unmerged index entries**. The repository conflict-marker scan found no active `<<<<<<<`, `=======`, or `>>>>>>>` markers. `git diff --check` reports no whitespace errors; only Git line-ending normalization notices remain.
- The local release branch was four commits ahead of `origin/main` before this validation. The working tree is now dirty with reviewed integration and release-preparation changes; it is not a releasable commit yet.
- I reviewed the divergent `origin/feature/mobile-app-waitlist` implementation rather than merging its branch wholesale. Its consented waitlist registration, hashed verification/unsubscribe tokens, permissioned administration, and download page were added to the current route/admin/site structure. Existing candidate admin routes, backend middleware, localization, site metadata, and controls were retained. The migration rollback was changed to leave RBAC permissions to the central seeder rather than deleting potentially pre-existing permissions. Waitlist permissions are not granted to the ordinary admin role by default.
- The other divergent remote branches have **not** all received the same commit-by-commit review. Branches containing unrelated or regressive changes were not wholesale-merged. A complete 95-path behavioral equivalence claim is therefore not established.
- `.tmp/` local PostgreSQL validation files are ignored at the repository root. Existing ignore rules continue to cover local secrets and credential material; no credentials or private-key values were added to tracked files.

### Validation actually completed

| Check | Result |
|---|---|
| PHP syntax: waitlist public/admin controllers, model, migration, job, mailer, RBAC config and API routes | Passed (`php -l`). |
| `package.json` parse | Passed. |
| Production deployment/version monitor script syntax | Passed (`node --check` on both scripts and their tests). |
| Git conflict index and whitespace check | Passed: zero unmerged entries; no whitespace errors. |
| Root lockfile dependency graph | `bigint-buffer@1.1.5` and its now-unused `bindings`/`file-uri-to-path` packages were removed from the Solana dependency graph using a local upstream-package patch. The prior production audit after this edit returned zero findings. The final audit/lockfile-only recheck hung in this environment and was stopped, so a fresh completed audit/install is still required before release. |
| Composer | `composer validate --no-check-publish` exited successfully. |
| Laravel/PostgreSQL full suite | **Incomplete.** A broad run passed multiple areas (including auth/security, custody, fiat withdrawal, copy trading, listing, liquidity, and custody infrastructure) but was interrupted after overlapping test processes contended on the same disposable database. Failures from that overlapping run are not treated as a valid suite result. |
| Mobile waitlist PostgreSQL feature tests | **Incomplete.** Focused runs stalled during test discovery/setup and were stopped without a test result. |
| Laravel route listing | Passed for the new mobile waitlist endpoints: 7 expected routes resolved with `php artisan route:list --path=mobile-app`; the full route registry count was not re-run. |
| Frontend typecheck/build/lint | Not completed: frozen dependency installation stalled and was stopped; `tsc` is absent, so the website typecheck exited 1. |
| Deployment monitor tests and full mobile/blockchain workspace suites | Not completed in this pass. |
| Secret/container/workflow scans | Gitleaks, Trivy, Docker, and actionlint are unavailable here; no full-history secret or container scan was completed. |

Earlier successful workspace and Laravel checks documented above are historical results from before the current dependency/worktree changes. They do not replace fresh verification of this candidate.

### Deployment readiness and live versions

- Current Vercel production deployment records for the custom-domain projects show `main` at `9f23822f222d05cffc59b1e90e40ffc78cb58362`. `exaearn.com` and `www.exaearn.com` map to `exa-earn-app-website`; `app.exaearn.com` maps to `exaearn-web`.
- Live `/version.json` verification failed: the website returned 404 and the app returned the SPA HTML fallback. The candidate has version metadata generation and a scheduled smoke-check workflow prepared locally, but these are not deployed. Optional Slack failure alerts require `SLACK_WEBHOOK_URL` in GitHub Actions secrets.
- The prepared Lightsail design costs about **$56/month** for the two base plans before backups, logs, data transfer, and optional KMS/network endpoints. The earlier KMS-inclusive known subtotal is about **$78.60/month**. This is above the stated $25/month budget and is not approved. No AWS identity, infrastructure, CI runner, or live deployment was changed.
- Custody signing remains intentionally disabled and fail-closed: chain transaction construction/decoding, serialized transaction policy verification, key enrollment/recovery and KMS/HSM adapters are not complete. Do not enable custody, deposits, withdrawals, real settlement, or other real-money operations.

### Final release decision and external configuration

**NO-GO** for creating/publishing a release PR as a validated candidate, merging, production deployment, paid resource provisioning, production migrations, or real-money operations until the failed/incomplete checks above are rerun and resolved. This turn made local changes only; it did not create a commit or PR.

Owner/platform work still required (without sharing credential values in chat):

1. Select and approve an AWS architecture and region compatible with the budget; configure an appropriately scoped deployment identity, secrets storage, TLS/DNS, backup/restore, monitoring, and recovery procedures.
2. Configure Vercel production environment values for each app, especially the correct API origin; keep preview and production secrets separate. Confirm branch protection requires the intended approvals before auto-deploying `main`.
3. Configure validated provider credentials through the approved secret manager (email delivery, payment/webhook providers, market/RPC services, and alert delivery) only after staging verification. `SLACK_WEBHOOK_URL` is optional for the included GitHub smoke workflow.
4. Provide the Firebase native app configuration through the approved secret/file mechanism for EAS builds; the local credential/config files remain excluded from Git.
5. Re-run the frozen install, complete security scans and workspace checks, then run Laravel tests serially against isolated PostgreSQL (including waitlist and concurrency suites), and validate all app builds before deciding whether to request reviewer approval. The repair branch head is currently `be023e5`; no merge or production deployment has been approved.

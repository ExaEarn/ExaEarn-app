# Hetzner Production Readiness Report

**Assessment date:** 2026-12-23
**Scope:** Repository-only source, workflow, deployment, and infrastructure-readiness audit.
**Branch:** `deploy/hetzner-production`
**Verdict:** **NOT READY for production deployment or handling real customer funds.**

> Sections 4–11 include historical audit evidence. The Phase 6 update below
> supersedes the earlier Phase 5 infrastructure finding statuses where stated.

## 1. Executive summary

The repository identifies Hetzner Cloud as the intended production target and contains a Docker Compose design for Laravel, PostgreSQL, Redis, a reward API, a Node.js blockchain service, and Caddy. PostgreSQL and Redis are not published to host ports and use the internal backend network. A prior audit reported successful Compose configuration validation; this Phase 5 review could not repeat it because the Docker CLI is unavailable in the current environment.

The active Hetzner deployment workflow is deliberately hard-disabled. Its only job exits without deploying. The dispatcher template only permits `--self-test`, and its sudoers template grants no other command. The AWS production workflow and migration references remain preserved in the archive. These are positive isolation controls, but no live server state was checked.

Phase 2–4 repository changes address the earlier deposit idempotency, kill-switch, enrollment, monitor lifecycle, XRPL validation, and provider-independent signing findings, but these controls have not been activated or independently exercised against live infrastructure. Phase 6 adds encrypted backup/off-site-transfer tooling, a disposable restore drill with financial invariants, canonical deployment-path checks, build-context exclusions, image digest pins, and explicit production monitor disablement. Production remains blocked by the absence of an operational HSM-backed signer; unactivated/unverified PITR and restore operations; unverified PostgreSQL 16 compatibility; unprovisioned mail and trusted-proxy settings; unverified host/network controls; and the disabled deployment workflow.

This Phase 6 repository remediation did not connect to Hetzner, AWS, Vercel, or any production endpoint, start containers, run migrations, or access a database. Docker, age, and rclone are unavailable in the local environment, and no PostgreSQL 16 server/runtime was available. Therefore Compose build/config validation, encrypted off-site transfer, Docker-based restore, and PostgreSQL 16 compatibility were not executed. The live host, DNS, firewall, SSH, credentials, database roles/grants, certificates, provider resources, and charges remain **unverified**. Earlier disposable PostgreSQL 18.3 test results are historical and do not establish PostgreSQL 16 compatibility.

## 2. Current architecture and deployment status

- **Intended production target:** Hetzner Cloud VPS, per the deployment documentation. The actual live production provider and server state were not independently verified.
- **Application:** Existing Laravel API and reward service; no backend rewrite is indicated.
- **Data/cache:** PostgreSQL and Redis in Compose, with persistent named volumes.
- **Blockchain:** Existing Node.js service. Its EVM signer and HD-wallet derivation reject in-process production signing, but no supported production signer is ready.
- **Ingress/TLS:** Caddy publishes ports 80/443 and reverse-proxies to internal Nginx services. DNS, certificate issuance, and public TLS were not tested.
- **CI/CD:** The Hetzner production workflow is disabled. A complete approval-protected, immutable-artifact production deployment pipeline is not present/activated.
- **Smoke checks:** The active production smoke workflow checks frontend release metadata at `exaearn.com` and `app.exaearn.com`; it does not verify Hetzner API health or deployment state.
- **Production deployment:** **Not activated**. No containers were started and no migrations were run.
- **AWS:** The former AWS production workflow and infrastructure references are preserved under `infrastructure/archive/aws/`. No AWS resource or billing information was queried.

The worktree was already uncommitted before this Phase 5 audit, with staged and unstaged deployment-transition changes. Those changes were not reverted or altered. This phase changed only the readiness/runbook documentation and the directly related provider-transition documentation; application code, infrastructure runtime configuration, and deployment scripts were not changed.

## 3. Confirmed completed controls

### Compose and container boundaries

- `infrastructure/production/backend/compose.yaml` has no published PostgreSQL or Redis ports. Both services use `backend_internal`, which is marked `internal: true`.
- Redis requires a password and enables AOF persistence. PostgreSQL configures SCRAM host authentication.
- Caddy is the only service publishing host ports 80/443.
- No Docker socket mount or privileged service was found in the production Compose configuration.
- API and reward application containers use read-only filesystems, drop Linux capabilities, and set `no-new-privileges`. Nginx containers also run as UID 101 and have similar hardening. The Node image declares a non-root `exaearn` user.
- Queue and scheduler use the API image's non-root user but do not receive the API service's complete read-only/capability hardening. Caddy has no explicit Compose `user`, read-only filesystem, or capability restrictions. These are residual hardening items, not evidence that a live container is running as root.
- PostgreSQL, Redis, Nginx, Caddy, Node, and Composer image references include mutable tags; the PHP runtime image is digest-pinned.

### Database role design

- PostgreSQL initialization creates separate API and reward roles. The reward role is explicitly `NOSUPERUSER`, `NOCREATEDB`, `NOCREATEROLE`, `NOINHERIT`, `NOREPLICATION`, and `NOBYPASSRLS`.
- The reward role owns `reward_service`; a separate grant script provides narrowly scoped shared-identity access to `public.users` and `public.personal_access_tokens`.
- Reward migration configuration uses `reward_service` plus `public`, with a separate migration ledger. Shared identity routes/migrations are guarded in the reward service.
- The reward-role preflight checks ownership, role flags, schema/table/column privileges, and unexpected memberships. Deployment also probes that a valid password succeeds and an invalid one fails.
- Initializer scripts only run on a newly initialized PostgreSQL data volume. The deployment documentation requires explicit approvals before grants or migrations on an existing database.
- The API role receives `CREATE` on `public` to support the current API migration procedure. A separate, short-lived migration identity would reduce the runtime role's privileges further.
- These are source-level controls only. Existing PostgreSQL role ownership, ACLs, `pg_hba.conf`, migration state, and password behavior were not inspected against a live database.

### Deployment isolation and AWS

- `.github/workflows/hetzner-production-deploy.yml` runs only on manual dispatch, has empty permissions, and has `if: ${{ false }}`; its job exits without deployment.
- `infrastructure/production/hetzner/exaearn-deploy` rejects all invocations except `--self-test`. The sudoers template permits only that self-test.
- No active workflow source contains a direct SSH deployment path to production.
- `.github/workflows/aws-production-deploy.yml` is absent from the active workflow directory and exists at `infrastructure/archive/aws/aws-production-deploy.yml`. The active AWS-named staging workflow performs CI tests/build checks and does not use AWS credentials or deploy AWS resources.
- AWS IAM, SSM, CloudFormation, container, backup, and deployment references are preserved in the archive. The existence, status, and cost of actual AWS resources are unverified.

## 4. Prioritized findings

### F-01 — P0 Critical — Duplicate deposit credit is not database-idempotent

**Evidence:** `backend/api-gateway/app/Http/Controllers/WebhookController.php:41-45,99-106`; `backend/api-gateway/app/Services/TransactionService.php:39-46`; `backend/api-gateway/database/migrations/2026_03_13_200002_create_transactions_table.php:19-23`.

The webhook checks for an existing `tx_hash`, then queues a job. `TransactionService::recordDeposit` checks the hash again before locking/updating the user's wallet. The `transactions.tx_hash` column is indexed but not unique. Concurrent deliveries can both pass the existence check; after one waits on the wallet lock, it does not recheck the hash before crediting. This can credit one chain event more than once.

**Required correction:** Make chain-event idempotency atomic and database-enforced. Use an identity that distinguishes chain/network and event/log index where applicable, persist/claim it under a unique constraint inside the same transaction as the wallet/ledger credit, and treat duplicate-key conflicts as an already-processed event. Add a PostgreSQL concurrency/replay test. Do not rely on an application-level pre-check.

**Change type:** Application code, migration, PostgreSQL integration tests. **Production schema change requires explicit migration approval.**

### F-02 — P0 Critical — `FINANCIAL_SERVICES_ENABLED=false` is not a production kill switch

**Evidence:** `backend/api-gateway/app/Support/StagingSafety.php:12-40`; `infrastructure/production/backend/compose.yaml:75-81`; `backend/api-gateway/routes/api.php:1060,1419-1456,1510-1608`; `backend/api-gateway/app/Services/Custody/CustodyAddressService.php:19-55`; `backend/api-gateway/config/custody.php:8-17`.

`StagingSafety` returns without validating financial flags when the environment is not staging. The Compose flag is set to false, but it does not globally disable production wallet, withdrawal, and payment routes. In addition, `CUSTODY_PRODUCTION_ENABLED=false` does not itself block the custody deposit-address route: `CustodyAddressService` checks the network/asset `deposit_enabled` settings, which are true by default, and does not check the global custody flag. If an active custody wallet is present, the route can issue an address even while production custody is marked disabled. Whether such a wallet exists on any live system was not checked. Custody-specific withdrawal checks and the Node contract-execution guard provide narrower controls; they do not prove all financial operations are disabled.

**Required correction:** Decide which production financial features are intentionally available, then implement a tested, fail-closed production policy at the relevant route/service boundaries or remove misleading global-disable claims. Gate address issuance on the approved custody policy and deposit-ingestion readiness. Include an endpoint inventory and tests proving disabled operations cannot issue live deposit addresses, mutate balances, or initiate payments.

**Change type:** Application code, deployment policy, and tests. **Production activation requires explicit approval.**

### F-03 — P0 Critical — No production custody signer is ready

**Evidence:** `backend/api-gateway/app/Services/Custody/AwsKmsSigningProvider.php:16-30,54-116`; `backend/api-gateway/app/Services/Custody/RpcBlockchainProvider.php:117-127`; `backend/services/custody-signer/src/CustodySigner.php:112-116,197`; `backend/api-gateway/app/Services/Treasury/HotWalletService.php:20-23`; `infrastructure/production/backend/backend.env.example:56-76`.

The AWS KMS provider is AWS-specific, rejects unsupported/unconfigured algorithms and Ed25519 without verified compatibility, and does not establish a complete chain-specific signed-transaction pipeline. It returns a detached signature/digest/key reference, while the RPC provider requires a serialized raw transaction. Its health check can report healthy based on the AWS CLI executable, configuration, and an operator-set connectivity flag without making a live KMS request. The isolated custody signer reports signing disabled and returns `chain_signing_adapter_not_installed`. The legacy hot-wallet broadcaster also deliberately throws. The deployment template correctly leaves custody/withdrawals disabled.

**Required correction:** Select and independently review a non-exportable signer architecture before custody operations: e.g. a policy-enforcing external custody provider or a separately isolated signer backed by an HSM, with chain-specific transaction decoding/serialization, independent approvals, replay protection, limits, and testnet validation. Do not put plaintext private keys or mnemonics in application environment files, databases, or ordinary containers.

**Change type:** Signer implementation or external custody account, policy, and security review. **Explicit approval required before enabling signing or handling funds.**

### F-04 — P0 Critical — Deposit ingestion is unwired and deposit-address issuance is not fail-closed

**Evidence:** `backend/services/blockchain-service/src/index.js:29-51`; `backend/services/blockchain-service/src/services/depositMonitor.js:57,401`; `backend/services/blockchain-service/src/app.js:1-110`; `backend/services/blockchain-service/src/services/webhookNotifier.js:161`; `backend/api-gateway/app/Services/BlockchainService.php:52-64`; `backend/api-gateway/app/Services/Custody/CustodyAddressService.php:19-55`; `backend/api-gateway/config/custody.php:8-17`; `infrastructure/production/backend/compose.yaml:75-81`.

Node startup starts realtime subscribers and `blockchainEventListener`, but does not start `DepositMonitor`. The production Express app does not register `/addresses/generate` or `/withdrawals/broadcast`, although the Laravel client expects those paths; the withdrawal controller is not wired into the app either. The notifier's `/webhooks/deposits-addresses` request is an outbound call to a Laravel route, but it does not start the deposit monitor. Separately, `CustodyAddressService` gates issuance on network/asset flags, not the global custody flag; the network and asset config enables deposits by default. An active wallet could therefore receive customer deposits without an active monitor/crediting pipeline. No live database state was inspected.

**Required correction:** Keep customer deposits disabled until the Node API routes and worker lifecycle are implemented and verified end to end. Gate address issuance on the approved production custody policy and operational readiness. Implement persistent scan cursors, chain-specific event identity, confirmation/finality and reorg handling, RPC failure/retry behavior, idempotent crediting, and monitored reconciliation. Test against disposable testnets and PostgreSQL before production.

**Change type:** Application/service wiring, persistent state, monitoring, and testnet verification. **Production activation requires explicit approval.**

### F-05 — P0 Critical — Financial-data disaster recovery is not production-ready

**Evidence:** `infrastructure/production/hetzner/backup.sh:6,28-69`; `infrastructure/production/hetzner/restore-drill.sh:1-72`; `infrastructure/production/hetzner/README.md` (backup/recovery section).

The backup script creates mode-600 local PostgreSQL dumps and an optional API storage archive. It does not configure encryption, off-host retention, WAL/PITR, or a separately escrowed recovery key. No restore drill or financial reconciliation was performed. A host/storage loss could therefore remove both the live database and its only backup.

**Required correction:** Approve an encrypted off-host backup destination, retention, recovery-key custody, RPO/RTO, WAL/PITR or an explicitly accepted alternative, automated failure alerts, and a restore drill that reconciles ledger totals, wallet balances, deposits, and withdrawals. Include reward-service and required file storage in recovery scope.

**Change type:** Server configuration, external storage/account setup, and operational procedures. **May incur recurring cost; provider, budget, retention, and recovery-key choices require approval.**

### F-06 — P1 High — Mail defaults to logging rather than delivery

**Evidence:** `backend/api-gateway/config/mail.php:17`; `backend/api-gateway/.env.example:73-78`; `infrastructure/production/backend/backend.env.example` does not provision mail transport settings.

If the production environment follows the template without overriding `MAIL_MAILER`, Laravel selects the `log` mailer. This prevents normal delivery and can place password-reset or verification content in application logs.

**Required correction:** Select an approved mail transport, provision its credentials using the secret manager, reject the `log` mailer in production, and test reset/verification flows without logging message bodies.

**Change type:** Application configuration and external mail account. **Credentials and provider selection require approval.**

### F-07 — P1 High — Client IP/protocol trust is not provisioned for the proxy chain

**Evidence:** `backend/api-gateway/bootstrap/app.php:60-65`; `infrastructure/production/backend/backend.env.example`; `infrastructure/production/backend/nginx.conf:10-23`.

Laravel trusts forwarded headers only when `TRUSTED_PROXIES` is non-empty. The Hetzner environment template does not set it. Behind Caddy and Nginx, Laravel may use the proxy address rather than the client address for IP-based controls and audit logs. The reward proxy also sets `X-Forwarded-Proto` from its internal HTTP scheme.

**Required correction:** Configure only the known proxy hops/CIDRs and preserve the original external scheme safely through both Nginx paths. Verify client IP, HTTPS detection, secure cookies, rate limits, and audit events through the actual proxy chain.

**Change type:** Server/environment configuration and proxy tests. **Live proxy configuration requires approval.**

### F-08 — P1 High — Blockchain callbacks default to localhost

**Evidence:** `backend/services/blockchain-service/src/config.js:116,126`; `infrastructure/production/backend/compose.yaml:223-280`.

`LARAVEL_API_URL` and `DEVELOPER_REALTIME_AUTHORITY_URL` default to `http://localhost:8000`, and the production Compose service does not set them. Inside the blockchain container, localhost is that container, not the Laravel/Nginx service. Callback-dependent features will fail unless separately overridden.

**Required correction:** Set and validate the intended internal API authority (for example the internal `web` service route) and add a container-network smoke test for required callback operations. Do not route secrets or internal endpoints publicly.

**Change type:** Compose/environment configuration and integration tests.

### F-09 — P1 High — Partnership document storage retains an AWS S3 default

**Evidence:** `backend/api-gateway/config/filesystems.php:56-76,90-98`; `infrastructure/production/backend/backend.env.example`.

The partnership quarantine and approved document disks default to the S3 driver, while the Hetzner environment template does not configure those disk drivers or credentials. This retains an AWS-oriented default and can make document flows fail or call an unintended S3-compatible endpoint in Hetzner.

**Required correction:** Choose a private local or approved S3-compatible storage implementation, explicitly configure both disks/endpoints and private access, and test upload, malware-scan promotion, download, retention, and recovery. Avoid AWS credentials unless an AWS service is intentionally approved.

**Change type:** Application configuration and server/external storage setup. **Storage selection may incur cost and requires approval.**

### F-10 — P1 High — Reward service receives an unnecessarily broad shared environment

**Evidence:** `infrastructure/production/backend/compose.yaml:141-177`; `infrastructure/production/backend/backend.env.example:20-47`.

The reward API uses the full `BACKEND_ENV_FILE` in addition to its explicit environment. Its database username/password are overridden with the reward role, but the file also contains unrelated Node service and blockchain RPC credentials. This increases the impact of a reward-service compromise.

**Required correction:** Use service-specific environment allowlists/files or secret mounts; give each container only the credentials and RPC integrations it uses. Keep the reward database password and Redis credential limited to the required services.

**Change type:** Compose and secret-provisioning changes. **Secret rotation is not required unless exposure is established; any rotation requires approval.**

### F-11 — P1 High — PostgreSQL-specific security behavior and deposit replay race lack runtime coverage

**Evidence:** `scripts/tests/test_hetzner_postgres_preflight.py`; `scripts/tests/test_hetzner_production_security_config.py`; `backend/api-gateway/tests/Feature/Phase10FiatPaymentsInfrastructureTest.php`; no test was found for concurrent `TransactionService::recordDeposit` calls.

The guarded PostgreSQL role/preflight suite passed against a disposable loopback PostgreSQL 18.3 instance during this audit. This does not establish compatibility with the production Compose PostgreSQL 16 image or validate the API's financial transaction behavior. Relevant application tests largely run without PostgreSQL. The duplicate-deposit race has no concurrency regression test.

**Required correction:** Add the concurrent duplicate-deposit regression test and run the relevant application migrations/tests against the supported PostgreSQL version before any production migration approval.

**Change type:** Tests and disposable local PostgreSQL setup. **No production database is needed or permitted for this test.**

### F-12 — P1 High — Legacy key storage is app-decryptable, not an isolated custody boundary

**Evidence:** `backend/api-gateway/app/Http/Controllers/Admin/AdminSettingController.php` (`updateWalletKey`); `backend/api-gateway/app/Services/Treasury/HotWalletService.php:20-38`.

The legacy admin path stores an encrypted private key in database metadata using Laravel `Crypt`, and the application can decrypt it. This is not plaintext at rest, but its protection depends on the application encryption key and API process. The associated broadcaster currently refuses to send transactions, so this is not evidence of an active signer.

**Required correction:** Keep this legacy path disabled and inventory any existing stored keys without exposing them. Before custody activation, move signing to the reviewed isolated/non-exportable signer design and define safe key migration or revocation procedures.

**Change type:** Application/custody architecture and, only if existing data is confirmed, controlled key migration. **Credentials and any key movement require explicit approval.**

### F-13 — P1 High — No enabled, approval-protected Hetzner deployment and rollback pipeline

**Evidence:** `.github/workflows/hetzner-production-deploy.yml`; `.github/workflows/production-deployment-smoke.yml`; `infrastructure/production/hetzner/exaearn-deploy`; `infrastructure/production/hetzner/deploy.sh`.

The Hetzner workflow is manual-only, has empty permissions, and its deploy job is hard-disabled. The dispatcher permits only `--self-test`. The active smoke workflow checks frontend pages and version metadata, not Hetzner API health or deployment state. This is a safe dormant posture, but there is no approved automated release/rollback path to operate the intended production target.

**Required correction:** Keep the workflow disabled until the release model is approved. Then implement protected-environment approval, least-privilege deployment credentials, immutable CI-built artifacts, host-key verification, deployment locking/version tracking, health checks against the Hetzner API, and a tested rollback procedure. Keep database migration approval separate from application deployment.

**Change type:** GitHub Actions, deployment scripts, server authorization, and operational procedures. **Enabling deployment requires separate explicit approval.**

### F-14 — P2 Medium — Reward build context has no service-local `.dockerignore`

**Evidence:** `backend/services/reward-service/Dockerfile.production:1-5,34-35`; no `backend/services/reward-service/.dockerignore` exists. The repository-root `.dockerignore` does not apply when the reward-service directory is the build context.

The Dockerfile copies the service context into the image. An ignored local `.env` or other untracked secret file could enter a locally built image if present in that context. The deployment release procedure/live build context was not inspected on the server.

**Required correction:** Add a service-local ignore policy for environment files, credentials, VCS metadata, runtime storage, and other non-build inputs; verify the built image contains no secrets.

**Change type:** Build configuration and image inspection.

### F-15 — P2 Medium — Production admin demo mode is enabled in the shipped runtime config

**Evidence:** `apps/admin/public/env.js:1-6`; `apps/admin/src/pages/AdminLoginPage.jsx:24-55,136-137`; `backend/api-gateway/app/Http/Middleware/AdminSecurityLayer.php:15-43`.

The admin UI permits a local preview session with a client-side `super_admin` label whenever `DEMO_ADMIN_ENABLED` is true. The server-side admin middleware requires an authenticated user, an admin role, and 2FA; it checks active status when the authenticated principal is an `Admin` model. No backend authorization bypass was established from source inspection. The demo mode is still inappropriate for a production admin entry point and can confuse operators.

**Required correction:** Disable demo mode in production build/runtime configuration and test that fake preview tokens are rejected by every admin API route. Standardize explicit `auth:sanctum` middleware on admin route groups where bearer authentication is intended.

**Change type:** Frontend configuration, route review, and authorization tests.

### F-16 — P2 Medium — Image and runtime hardening is not fully reproducible

**Evidence:** `infrastructure/production/backend/compose.yaml:11,41,109,194,358`; `backend/api-gateway/Dockerfile.production:1,9-30`; `backend/services/blockchain-service/Dockerfile:1,12-16`.

Several production images use mutable tags. Dockerfiles also run package upgrades during builds, so rebuilds can change contents without a source change. Queue/scheduler and Caddy lack some explicit Compose hardening controls present on API/reward/Nginx.

**Required correction:** Pin production image digests, produce and verify build metadata/SBOMs in CI, deploy immutable artifacts rather than building ad hoc on the host, and apply reviewed non-root/read-only/capability settings where compatible.

**Change type:** CI, image/build configuration, and server deployment procedure.

### F-17 — P2 Medium — No deployed metrics, external alert route, or incident exercise is evidenced

**Evidence:** `docs/level-d-evidence/monitoring-alerting-incident.md:3-5`; `infrastructure/production/hetzner/monitor.sh`; `infrastructure/production/backend/compose.yaml` logging configuration.

Current scripts/health checks are host-local and container-local. The repository evidence states there is no deployed metrics backend, alert rules, pager routing, named operators, or tested incident exercise. Bounded local container logs do not establish durable off-host audit history.

**Required correction:** Approve monitoring/logging providers and budget, define on-call ownership, alert on backup failure, service health, queue backlog, financial reconciliation drift, and security events, then run an incident/restore exercise.

**Change type:** Server/external account setup and operational process. **May incur recurring costs and requires approval.**

### F-18 — P2 Medium — Deployment release path is not canonicalized

**Evidence:** `infrastructure/production/hetzner/deploy.sh:17-24`.

The release boundary is a lexical prefix check. It does not resolve and validate the canonical path or reject a symlink that points outside `/srv/exaearn/releases`. The dispatcher is dormant, so this is a future deployment hardening issue, not an active unrestricted sudo path.

**Required correction:** Resolve the candidate path and its parent, reject symlink escapes, enforce ownership and immutable release contents, and test path-boundary cases before enabling any deployment identity.

**Change type:** Deployment script and server authorization design. **Enabling the dispatcher requires explicit approval.**

### F-19 — P2 Medium — API runtime and migration privileges share one role

**Evidence:** `infrastructure/production/backend/postgres-init.sql:5-8`; `infrastructure/production/hetzner/deploy.sh:75-80`.

The API login role receives `CREATE` on `public` and is also used by the API runtime. This is non-superuser access and supports the current migration process, but a compromised runtime can create objects in the application schema.

**Required correction:** Consider separating runtime and migration identities, granting DDL only to an explicitly approved migration process, and verifying grants before/after any migration.

**Change type:** Database role/deployment design. **Existing database ACL changes require explicit approval.**

## 5. Financial integrity, authentication, and payment assessment

### Positive controls found in source

- The new double-entry ledger has a unique ledger transaction reference and an explicit reconciliation service that checks balanced entries, negative user accounts, reservation integrity, and legacy balance projections.
- Custody withdrawal requests use user-scoped idempotency keys, reservations, policy checks, distinct-admin approval logic, and event records.
- Fiat deposits have unique provider transaction identifiers and a verify-before-credit flow; provider webhook event records have provider/event uniqueness. Webhook signature verification is implemented for configured payment providers.
- P2P escrow and ledger paths use transactions/row locks in the inspected code.
- These controls have not been independently proven against production PostgreSQL or live payment providers. The legacy `TransactionService` path still credits the separate wallet balance directly; production reconciliation has not been run.

### Authentication and sessions

- Laravel CORS uses configured origins and supports credentialed requests. Production cookie security settings and admin middleware provide useful controls in source.
- The wallet routes inherit `auth:sanctum` and a `throttle:60,1` group in the API route file. This is source-level coverage only; abuse behavior under load and provider-specific webhook limits were not tested.
- `TRUSTED_PROXIES` is not present in the Hetzner environment template; proxy-aware client-IP behavior is therefore not established.
- Admin routes are not uniformly declared with an explicit Sanctum guard. `AdminSecurityLayer` rejects a missing user, but source-only inspection does not prove that intended bearer-token authentication resolves consistently on every grouped admin route.
- Public admin demo preview is enabled in the static runtime config; disable it before production use.

### Payment webhooks and idempotency

- Provider webhooks include signature verification and event/provider identity records, but no live-provider signature or retry behavior was tested.
- The legacy blockchain deposit webhook has an application-only duplicate check with no unique database constraint; see F-01. It is the most serious verified financial-integrity issue found.
- No end-to-end withdrawal signing/broadcast/confirmation cycle was run. Custody is intentionally disabled and the production signer is incomplete.

### Wallet signing and custody assessment

- Production signing does not currently require AWS KMS for the application to start. The configured default is `development_local`, which refuses production signing; the legacy hot-wallet broadcaster also refuses to broadcast. The AWS KMS adapter is optional and AWS-specific, not a ready Hetzner signer.
- `AwsKmsSigningProvider` requests KMS signatures but does not by itself provide the complete chain-specific transaction decode, policy validation, serialization, and broadcast path: it returns a signature object without `serialized`, while `RpcBlockchainProvider` only broadcasts a serialized raw transaction. Ed25519-based chains are explicitly rejected pending compatibility validation. The KMS health check does not perform a live KMS request; it relies on a configured key map and `CUSTODY_KMS_CONNECTIVITY_VERIFIED`. The current isolated custody-signer service reports signing disabled and has no installed chain-signing adapter.
- Deriving or returning a deposit address is not proof of secure custody. The global custody-off flag does not prevent the address path in all cases; see F-02/F-04. Do not enable deposits until address issuance, monitoring, crediting, and reconciliation are proven together.
- **Safest practical options:** (1) a vetted institutional custody/MPC provider with non-exportable keys, transaction allowlists/limits, independent approval policies, and reconciliation; this reduces in-house key exposure but adds provider availability, integration, compliance, and recurring-cost dependencies; (2) a separately isolated signing service backed by an HSM, with a narrow authenticated API, independent policy enforcement, chain-specific adapters, key ceremonies, recovery, and high availability; this preserves more operational control but makes ExaEarn responsible for HSM operations, recovery, and specialist security; (3) chain-native multisig where supported, which reduces single-key risk but adds quorum/availability overhead and is not universally available across all target chains.
- No replacement signing system was implemented or tested. Any selected design needs independent security review and testnet validation before funds are accepted. Plaintext private keys or mnemonics must not be stored in application environment files, databases, or ordinary containers.

## 6. AWS-specific dependencies and preservation

- AWS KMS signing remains an optional, AWS-specific provider. It does not establish a working multi-chain production signer and should not be treated as the Hetzner custody solution.
- The Laravel default filesystem and the partnership quarantine/approved document disks default to local storage; the Hetzner environment template explicitly selects `local`. Optional S3, SES, SQS, and AWS KMS integrations remain available behind configuration and are not required by the inspected Hetzner Compose path for ordinary core runtime.
- The reward service retains AWS environment/configuration support, but those settings are not required by the inspected Hetzner Compose configuration.
- The production AWS workflow and infrastructure references are preserved under `infrastructure/archive/aws/`; the active staging-security workflow is not an AWS provisioning path.
- AWS account resources, ECR repositories, IAM roles, SSM parameters, databases, backups, DNS, and current charges were not queried. Do not infer that archival disabled or removed any external AWS resource. An authorized read-only account/resource and billing inventory is still required before deciding retention or shutdown.

## 7. Database, backups, and migrations

- PostgreSQL is private in Compose, SCRAM authentication is configured, and the reward role's preflight is detailed and fail-closed.
- API migrations and reward migrations are separate. Reward migrations use a dedicated schema and role. Existing-database grant changes and migrations are gated by explicit environment approvals.
- The deployment script creates a local backup before migrations, but no automatic database rollback exists. A prior release alone is not a database rollback plan.
- There is no evidence of an encrypted off-host backup, WAL archiving/PITR, reward file-storage backup, restore timing, or financial ledger reconciliation after recovery.
- The restore drill uses `safe_extract_storage_archive.py`; the targeted archive tests passed for traversal, absolute-path, and link rejection. No database or financial restore drill was executed.
- No migration was executed and no production schema was changed.

## 8. Hetzner server readiness and unresolved live checks

Repository documentation describes host-local environment and secret files, a `root:600` backend environment file, root-owned mode-600 password files, and a mode-700 secret directory. It also documents an existing `exaearn-deploy` account and a self-test-only sudo rule. These are documentation/template assertions, not live verification.

The following remain unverified because no server connection was permitted:

1. Server identity, operating-system patch state, disk capacity, resource headroom, Docker/Compose versions, installed dispatcher, file ownership, and actual sudo policy.
2. Live SSH keys and authentication policy, Hetzner firewall rules, UFW state, and emergency access.
3. Actual environment variables, secret-file permissions, credentials, application key, RPC endpoints, payment integrations, and secret rotation state. Secret values were not inspected.
4. Existing PostgreSQL volume state, roles, ownership, grants, password authentication, data integrity, migration status, and backup contents.
5. Redis reachability/authentication at runtime and whether service volumes have sufficient capacity.
6. DNS records, public ports, certificate issuance, TLS response, and origin reachability.
7. Actual Vercel project variables, preview/production separation, deployment domains, and whether the admin demo setting is overridden.
8. AWS account resources and recurring charges.

## 9. Environment and secret provisioning blockers

The repository template/documentation identifies the following Hetzner-side values; none were provisioned or inspected during this audit:

- Laravel/API and database: `APP_KEY`, `APP_URL`, `DB_DATABASE`, `DB_USERNAME`, `DB_PASSWORD`, `DB_REWARD_USERNAME`, `REWARD_DB_PASSWORD_FILE`, `POSTGRES_ADMIN_USER`, `POSTGRES_ADMIN_PASSWORD_FILE`.
- Redis and Node service: `REDIS_PASSWORD`, `NODE_SERVICE_SECRET`, `NODE_CORS_ORIGINS`.
- RPC integrations: `BASE_RPC_URL`, `ETHEREUM_RPC_URL`, `BSC_RPC_URL`, `POLYGON_RPC_URL`, `BITCOIN_RPC_URL`, `SOLANA_RPC_URL`, `XRPL_RPC_URL`, `TRON_RPC_URL`, plus any intentionally used backup endpoints/API keys.
- Public ingress/TLS: `API_DOMAIN`, `ACME_EMAIL`.
- Future CI only: GitHub production environment secrets `HETZNER_SSH_HOST`, `HETZNER_SSH_USER`, `HETZNER_SSH_PRIVATE_KEY`, `HETZNER_KNOWN_HOSTS`, and repository variable `DEPLOY_PRODUCTION`. The current workflow does not use or contain these secrets.
- Vercel/front-end runtime config includes `VITE_API_URL`, `VITE_ADMIN_API_URL`, `VITE_NODE_SERVICE_URL`, and `VITE_DEMO_ADMIN_ENABLED`; project values and production/preview scopes were not checked.

Do not place custody private keys or mnemonics in these files. The template correctly leaves signing disabled. Use separate, least-privilege service credentials and the approved secret-storage mechanism; never put secret values in Git, workflow logs, or this report.

## 10. Tests and checks actually performed

| Check | Result | Limits |
|---|---|---|
| Docker Compose CLI `config --quiet` on production Compose with synthetic, non-secret interpolation values | **PASS** | Standalone Docker Compose v5.8.1 configuration validation only; Docker Engine was unavailable, no image build/container start occurred. |
| `php scripts/validate-production-config.php --ci` | **PASS** | Static/local production configuration validation only. |
| `php scripts/tests/production-config-validator-fixtures.php` | **PASS** | Fixture validation only. |
| Focused Python security, deployment-boundary, and restore-archive tests | **10 passed** | Local unit tests only; safe archive extractor and dormant dispatcher boundaries were exercised. |
| PostgreSQL reward-role preflight integration tests | **8 passed** | Disposable loopback PostgreSQL 18.3 cluster and unique `exaearn_test_` database; no production database or data used. Not a PostgreSQL 16 compatibility result. |
| Focused blockchain Jest suites (`test/app.test.js`, `stagingSafety.test.js`, `blockchainProviderCompatibility.test.js`) | **20 passed** | Local tests only; does not establish production RPC, callbacks, deposit monitoring, or signing. |
| PHP syntax checks for four financial/custody service files | **PASS** | Syntax only (`TransactionService`, `WebhookController`, `AwsKmsSigningProvider`, `RemoteSigningProvider`). |
| `bash -n` on six deployment/operations scripts | **PASS** | Reported by a separate local read-only audit run; no script was executed against a server. |
| Full Laravel test suite, application migrations, financial concurrency tests, production service tests | **NOT RUN** | No isolated Laravel application test database was provisioned; the fixed configured test database was not used. No production database was accessed. |
| Docker image builds, container startup, actionlint, live DNS/TLS/HTTP checks, external provider tests | **NOT RUN** | Docker Engine/actionlint/live infrastructure were unavailable or prohibited. |

No test result in this report should be interpreted as a live server or production deployment verification.

## 11. Recommended remediation sequence

1. **Keep production deployment disabled and custody/withdrawals disabled.** Do not treat `FINANCIAL_SERVICES_ENABLED=false` as a production kill switch.
2. **Resolve F-01 and F-02.** Implement database-enforced chain-event idempotency and an explicit production financial-operation policy; add PostgreSQL concurrency and negative-path tests.
3. **Choose and independently review the custody architecture.** Complete chain-specific transaction verification/signing in an isolated non-exportable signer; do not use plaintext keys.
4. **Wire and test deposit ingestion.** Confirm the active service starts, persists cursors, handles reorg/finality, and only credits authenticated verified events once.
5. **Approve a recovery design.** Define RPO/RTO, encrypted off-host backups, key custody, WAL/PITR or alternative, restore drill, and post-restore financial reconciliation.
6. **Fix production integration configuration.** Select mail delivery and private document storage, configure trusted proxies, set internal Node callback URLs, and split service secrets.
7. **Complete production CI/CD security.** Build and scan immutable artifacts in CI, verify artifact provenance, require protected-environment human approval, add deployment locking/version tracking, and preserve the dormant dispatcher until a separate approval.
8. **Complete supported-version test gates.** Add the missing duplicate-deposit concurrency coverage and run the relevant application suites against a disposable PostgreSQL 16 environment; review migrations individually and do not run them against production without separate migration approval.
9. **Harden images, restore operations, admin preview, and monitoring.** Pin image digests, add reward `.dockerignore`, canonicalize release-path checks, disable demo admin, verify financial state during restore drills, and configure external alerts/log retention.
10. **Only after local preparation, request separate approvals** for live server read-only inspection, secret provisioning, SSH/sudo changes, firewall/DNS/TLS changes, resource/storage purchases, production deployment, and database migrations.

## 12. Phase 2 remediation update

**Update date:** 2026-12-22
**Scope:** Repository-only remediation of F-01 through F-13. This update supersedes earlier open-finding statements above where noted. It does not replace live operational verification.

### Finding-by-finding status

| Finding | Current status | Evidence and remaining limit |
|---|---|---|
| F-01 — duplicate deposit credit | **Remediated in code; migration approval required.** | Legacy deposits use a database-unique `deposit_event_key` derived from network, transaction hash, and output/log identity. Customer deposits are claimed and credited transactionally; duplicate/replay and concurrency tests were added. The migration deliberately stops if existing deposit rows lack event identity or duplicate identities are found; those rows need manual reconciliation first. |
| F-02 — financial kill switch | **Identified route gaps remediated; production remains disabled.** | The reviewed check-in and ExaPoints mutation prefixes are now blocked by the global financial-services middleware, with regression tests. This is repository-level evidence only; all financial operations remain disabled until live production controls are separately approved and verified. |
| F-03 — production signer | **Partially remediated; production signing remains a blocker.** | A common signing interface, fail-closed remote signer transport, optional AWS KMS adapter, signing authorization/health checks, and a network compatibility matrix are present. No HSM is provisioned, no production chain adapter is verified, and every network capability remains unsupported. Withdrawals remain disabled. |
| F-04 — deposit monitor | **Implemented for EVM and XRPL source paths; production activation blocked.** | Node starts/stops the monitor behind an explicit flag, persists cursors/events/retries, checks network readiness, and sends authenticated deposit/reorg callbacks. New Laravel address assignments use an authenticated Node enrollment endpoint; the monitor establishes a durable scan checkpoint and acknowledges the exact assignment before Laravel returns it. Readiness is false without an enrolled watcher, persisted checkpoint, running monitor, and healthy poll state. Laravel records ownership and events, waits for configured confirmations, credits idempotently, and posts compensating entries on credited reorgs. Only EVM and XRPL scanning are implemented; no testnet or production monitoring/reconciliation run occurred. All live deposits remain disabled. |
| F-05 — financial disaster recovery | **Partially remediated; material blocker remains.** | Local database/storage backups now receive SHA-256 sidecars; restore drills verify checksums and require an explicit gate for legacy unchecked backups. Backups are still local-only: encrypted off-host retention, WAL/PITR, reward-storage recovery, failure alerting, RPO/RTO, and financial reconciliation remain unimplemented pending human approval and budget. |
| F-06 — mail delivery | **Repository defaults guarded; provider provisioning remains.** | Production preflight rejects `log`/`array`, placeholder sender addresses, and invalid SMTP host/port; the Hetzner template calls for explicit mail settings. Development `.env.example` still uses `log` intentionally. No mail account credentials or reset/verification delivery test was provisioned. |
| F-07 — trusted proxies | **Configuration validation added; live proxy values remain unverified.** | Production validation and the Hetzner deploy preflight require explicit IP/CIDR entries and reject wildcard/placeholder values. Proxy forwarding headers are preserved in both Nginx paths. Actual proxy hops and client-IP/HTTPS behavior must be approved and tested on the real chain. |
| F-08 — Node callback authority | **Repository configuration remediated.** | Production Compose explicitly sets `LARAVEL_API_URL` and `DEVELOPER_REALTIME_AUTHORITY_URL` to the internal `web` service. Localhost remains a development fallback in Node config. Unit payload/authentication tests pass; no Compose network was started for an integration smoke test. |
| F-09 — AWS S3 storage default | **Hetzner partnership disks remediated; optional AWS support retained.** | Both partnership document disks default to private local storage and the Hetzner template explicitly selects `local`. The optional AWS S3 disk/configuration remains for future portability and is not required by the Hetzner runtime. Upload/scanning/restore against a live storage backend was not run. |
| F-10 — reward environment exposure | **Remediated in Compose configuration.** | The reward API uses a dedicated secret environment file; the example allowlist contains only `APP_KEY` and `NODE_SERVICE_SECRET`, not blockchain RPC or unrelated backend credentials. The host file itself has not been provisioned or inspected. |
| F-11 — database/idempotency test coverage | **Regression coverage added; version caveat remains.** | Focused Laravel tests passed on a disposable loopback PostgreSQL 18.3 instance. The production Compose database is PostgreSQL 16; no PostgreSQL 16 integration run was performed. No production database was accessed. |
| F-12 — legacy key storage | **Legacy application key path disabled in code; existing data unknown.** | Laravel database private-key write/decrypt paths and Node in-process key generation/signing inputs were disabled/removed. No key material was read, moved, rotated, or generated. Any existing records require an approved, non-disclosing inventory and a separate key disposition decision. |
| F-13 — deployment pipeline | **Intentionally remains disabled.** | The Hetzner workflow remains hard-disabled and the dispatcher remains self-test-only, as required. No deployment script/workflow was run or enabled. Production deployment and migration approval are still separate decisions. |

### Database changes and rollback

- [`2026_12_22_000001_add_chain_event_identity_to_customer_deposits.php`](backend/api-gateway/database/migrations/2026_12_22_000001_add_chain_event_identity_to_customer_deposits.php) adds/backfills a nullable 64-character event key and enforces uniqueness. Its preflight aborts on historical deposits that cannot be uniquely identified; reconcile those before production migration. Rollback removes the index and key column, so duplicate protection is lost after rollback.
- [`2026_12_22_000001_add_unique_untagged_custody_addresses.php`](backend/api-gateway/database/migrations/2026_12_22_000001_add_unique_untagged_custody_addresses.php) rejects existing duplicate untagged custody addresses and adds a partial unique index on `(network, address)` when `memo_tag IS NULL`. Rollback removes only that index.
- No migration was executed outside a disposable PostgreSQL test database. Production migration, reconciliation, and rollback require separate review/approval.
- A repository-level rollback issue was exposed while an earlier `DatabaseMigrations` test attempted a full rollback: [`2026_09_08_000001_complete_phase15a_listing_automation.php`](backend/api-gateway/database/migrations/2026_09_08_000001_complete_phase15a_listing_automation.php) drops `listing_asset_network_configurations` while readiness-check foreign keys still reference it. This pre-existing migration was not changed because it is outside F-01–F-13; a full-suite rollback is therefore not verified and should be corrected/reviewed before relying on broad rollback procedures.
- The concurrent regression test uses `migrate:fresh` only after the test bootstrap has required loopback PostgreSQL and an `exaearn_test_*` database. Never point it at production or a shared database.

### Signing compatibility and provider portability

The current matrix in [`SIGNING_PROVIDER_COMPATIBILITY.md`](docs/custody/SIGNING_PROVIDER_COMPATIBILITY.md) records algorithm, curve, hash/sighash, derivation path, and signature/transaction encoding requirements. EVM uses secp256k1/ECDSA and Keccak-256 but has no verified transaction adapter. Bitcoin script/sighash and derivation details remain unsupported. Solana and TON require Ed25519 and are not supported by the AWS KMS ECDSA adapter. XRPL key type/encoding and Tron transaction encoding also remain unverified. **No supported production network is currently enabled.**

Hetzner remains the primary target. Laravel and Node use provider-neutral interfaces/configuration where practical; AWS KMS and AWS storage integrations remain optional adapters. Production Compose, the blockchain startup path, and the Hetzner deployment scripts do not require AWS. An HSM-backed signer, its procurement, policy, keys, and network adapter remain future manual work; the current remote signer transport is not itself proof of HSM-backed signing.

### Remaining blockers and manual approval actions

1. Reconcile legacy deposit records if the event-identity migration preflight finds missing or duplicate identities; approve the production migration and its maintenance/rollback plan.
2. Select and provision the mail provider and secrets; approve exact trusted proxy CIDRs and perform real-chain HTTPS/client-IP/rate-limit tests.
3. Approve an encrypted off-host backup destination, recovery-key custody, retention/cost, WAL/PITR or an accepted alternative, alerting, and a restore plus ledger/balance reconciliation exercise.
4. Review the existing PostgreSQL 16 migration behavior and the pre-existing rollback defect before production migration or rollback.
5. Procure/review an HSM-backed isolated signer, implement and independently audit each chain adapter and signing policy, and approve any key ceremony, network capability, testnet signing, or production signing.
6. Keep live deposits, withdrawals, custody signing, and the deployment workflow disabled until the required human reviews and end-to-end operational checks are completed.

No action above was performed. No production credentials, live financial data, customer funds, external infrastructure, DNS, firewall, or production server was accessed or changed.

### Validation results

| Check | Result | Limits |
|---|---|---|
| Blockchain service Jest suite (`npm test -- --forceExit`) | **14 suites, 74 tests passed** | Local tests only. Jest still reports an open-handle warning; `--forceExit` was used. |
| Blockchain service ESLint (`npm run lint`) | **PASS** | Source lint only. |
| Focused Laravel custody, deposit-integrity, concurrent-deposit, and signing tests | **45 tests, 164 assertions passed; 4 PHPUnit deprecations** | Disposable loopback PostgreSQL 18.3; test cluster stopped and removed. This is not PostgreSQL 16 compatibility evidence. |
| Hetzner archive, security-config, and deployment-boundary tests | **15 passed** | Local Python unit/static tests; no deployment/backup/restore operation executed. |
| Production configuration validator and fixtures | **PASS** | Synthetic fixture values only; no production environment values loaded. |
| PHP syntax checks on changed PHP files | **PASS** | Syntax only. |
| Hetzner deploy/backup/restore `bash -n` | **PASS** | Syntax only; scripts were not executed. |
| `git diff --check` | **Existing failures only** | Reports trailing whitespace in the already-modified [`PRODUCTION_READINESS_REPORT.md`](PRODUCTION_READINESS_REPORT.md); these unrelated lines were not changed. |

## Phase 3 security-review follow-up

The independent review identified three high-severity deposit-path issues. Repository-only corrections and focused regression tests were added:

| Review finding | Correction | Regression coverage |
|---|---|---|
| XRPL partial/failed payments could be credited using the requested `Amount`. | The monitor now requires a validated `tesSUCCESS` payment and a parseable native `meta.delivered_amount`. It converts drops to XRP using integer arithmetic and fails closed on unavailable delivery evidence. | Tests verify partial-payment credit uses the actual delivered amount, failed transactions are not credited, and unavailable delivery amounts stop processing without advancing the cursor. |
| EVM transaction hashes from Node use `0x` and were rejected by Laravel validation. | Laravel now accepts an optional `0x` prefix and canonicalizes the transaction hash and matching Node event-identity prefix before persistence, duplicate checks, ledger references, and reorg lookup. | The authenticated webhook regression test sends the Node `0x` format and retries using the equivalent unprefixed hash/event identity; the reorg test also verifies alternate hash formatting. |
| A newly issued address could be absent from the monitor's startup-only watcher list. | Laravel now waits for an authenticated Node watcher-enrollment acknowledgement before returning a production address. Node initializes/persists a scan checkpoint before enrolling it. Readiness rejects missing watchers/checkpoints and unhealthy monitor state; startup continues to restore assignments from Laravel. | Node tests cover readiness, checkpoint initialization, unhealthy state, and unauthenticated enrollment. Laravel tests cover successful enrollment acknowledgement and fail-closed behavior when Node does not acknowledge. |

### Phase 3 follow-up validation

| Check | Result | Limits |
|---|---|---|
| Blockchain service focused deposit-monitor tests | **18 passed** | Local tests only. |
| Blockchain service full Jest suite (`npm test -- --forceExit`) | **14 suites, 78 tests passed** | Local tests only; Jest still reports an open-handle warning and used `--forceExit`. |
| Blockchain service ESLint (`npm run lint`) | **PASS** | Source lint only. |
| Laravel `Phase9CustodyInfrastructureTest` | **24 tests, 67 assertions passed** | Disposable loopback PostgreSQL 18.3 only; test cluster stopped and removed. This does not establish PostgreSQL 16 compatibility. |
| PHP syntax checks for changed Laravel files | **PASS** | Syntax only. |
| `git diff --check` on the Phase 3 code/test files | **PASS** | Existing unrelated whitespace reported above is unchanged. |

These fixes do not constitute production readiness. Live deposits, withdrawals, custody signing, and deployment remain disabled. No Hetzner/AWS access, external chain calls, production credentials, production database, or wallet keys were used. XRPL payments with unavailable delivered-amount evidence now intentionally halt the affected scan for safe reconciliation rather than risk over-crediting.

### Change inventory

The remediation changes cover these repository areas (in addition to previously dirty AWS archival/workflow edits, which were preserved):

- Financial policy, idempotency, ledger and custody paths include [`FinancialOperationsPolicy.php`](backend/api-gateway/app/Support/FinancialOperationsPolicy.php), [`FinancialServicesEnabled.php`](backend/api-gateway/app/Http/Middleware/FinancialServicesEnabled.php), [`DepositMonitoringService.php`](backend/api-gateway/app/Services/Custody/DepositMonitoringService.php), [`CustodyDepositWebhookController.php`](backend/api-gateway/app/Http/Controllers/CustodyDepositWebhookController.php), and [`CustodyAddressService.php`](backend/api-gateway/app/Services/Custody/CustodyAddressService.php), alongside the related legacy wallet and transaction services.
- Signing and configuration: [`SigningProviderInterface.php`](backend/api-gateway/app/Services/Custody/SigningProviderInterface.php), [`RemoteSigningProvider.php`](backend/api-gateway/app/Services/Custody/RemoteSigningProvider.php), [`MpcSigningProvider.php`](backend/api-gateway/app/Services/Custody/MpcSigningProvider.php), [`AwsKmsSigningProvider.php`](backend/api-gateway/app/Services/Custody/AwsKmsSigningProvider.php), [`DevelopmentSigningProvider.php`](backend/api-gateway/app/Services/Custody/DevelopmentSigningProvider.php), [`CustodyWithdrawalService.php`](backend/api-gateway/app/Services/Custody/CustodyWithdrawalService.php), [`RpcBlockchainProvider.php`](backend/api-gateway/app/Services/Custody/RpcBlockchainProvider.php), [`config/custody.php`](backend/api-gateway/config/custody.php), [`SIGNING_PROVIDER_COMPATIBILITY.md`](docs/custody/SIGNING_PROVIDER_COMPATIBILITY.md), Node key/config/startup files under [`blockchain-service/src/`](backend/services/blockchain-service/src), and [`hardhat.config.js`](backend/services/blockchain-service/hardhat.config.js).
- Tests and disposable database safeguards: [`tests/bootstrap.php`](backend/api-gateway/tests/bootstrap.php), [`phpunit.xml`](backend/api-gateway/phpunit.xml), [`ConcurrentCustomerDepositTest.php`](backend/api-gateway/tests/Feature/ConcurrentCustomerDepositTest.php), [`CustomerBlockchainDepositIntegrityTest.php`](backend/api-gateway/tests/Feature/CustomerBlockchainDepositIntegrityTest.php), [`Phase9CustodyInfrastructureTest.php`](backend/api-gateway/tests/Feature/Phase9CustodyInfrastructureTest.php), signing/key-path tests under [`backend/api-gateway/tests/`](backend/api-gateway/tests), and Node deposit-monitor/webhook/compatibility tests under [`blockchain-service/src/services/__tests__/`](backend/services/blockchain-service/src/services/__tests__).
- Hetzner configuration, safety and documentation: [`backend.env.example`](infrastructure/production/backend/backend.env.example), [`compose.yaml`](infrastructure/production/backend/compose.yaml), [`reward.env.example`](infrastructure/production/backend/reward.env.example), [`deploy.sh`](infrastructure/production/hetzner/deploy.sh), [`backup.sh`](infrastructure/production/hetzner/backup.sh), [`restore-drill.sh`](infrastructure/production/hetzner/restore-drill.sh), [`README.md`](infrastructure/production/hetzner/README.md), [`validate-production-config.php`](scripts/validate-production-config.php), the production-config fixtures, and Hetzner security/restore regression tests.

## 13. Phase 3 independent security verification

**Review date:** 2026-12-23
**Mode:** The independent review was read-only. Application fixes were made only in the subsequent, explicitly authorized “Fix all issues” follow-up.
**Git state:** The reviewer inspected staged, unstaged, renamed, and untracked files. Existing changes were preserved.
**External access:** None. No production service, database, credential, key, Hetzner, AWS, or live chain was accessed.

### Verification of the three reported P1 fixes

| Fix | Verification status | Evidence and remaining test gap |
|---|---|---|
| XRPL validation and delivered amount | **Verified in code; partial test coverage.** | [`depositMonitor.js`](backend/services/blockchain-service/src/services/depositMonitor.js#L256) requires a validated `tesSUCCESS` payment, a matching watched destination/tag, and a valid native `meta.delivered_amount`. It converts drops with `BigInt`; it does not use requested `tx.Amount` as the credit amount. Failed payments are skipped; unavailable or malformed delivery data throws before the scan cursor advances. Tests cover a partial amount, failed result, and unavailable amount. A dedicated XRPL duplicate-replay case was not found. |
| EVM hash canonicalization | **Verified in code and Laravel feature tests.** | [`DepositMonitoringService.php`](backend/api-gateway/app/Services/Custody/DepositMonitoringService.php#L24) canonicalizes optional `0x` format and the matching Node event-identity prefix before persistence. Reorg lookup performs the same normalization. The authenticated callback regression test retries the equivalent event with and without `0x`; the reorg test checks alternate hash formatting. |
| Address enrollment acknowledgement | **Verified in code and tests.** | [`CustodyAddressService.php`](backend/api-gateway/app/Services/Custody/CustodyAddressService.php#L111) returns a production address only after Node acknowledges the same user, asset, network, address, and memo tag. Failed, malformed, or timed-out HTTP responses throw. [`app.js`](backend/services/blockchain-service/src/app.js#L51) authenticates the enrollment route, and [`depositMonitor.js`](backend/services/blockchain-service/src/services/depositMonitor.js#L40) requires a running healthy monitor, successful network probe, and durable checkpoint before adding the watcher. Tests cover successful acknowledgement, a 503 response, unauthenticated Node enrollment, and readiness without a watcher. Mismatched and delayed acknowledgement responses are not separately tested. |

### New findings

| ID | Severity | Evidence | Impact and recommended correction |
|---|---|---|---|
| SV-01 | **P2 — MEDIUM; fixed in authorized follow-up** | [`DepositMonitoringService.php`](backend/api-gateway/app/Services/Custody/DepositMonitoringService.php#L82) marks below-minimum assigned deposits `DUST`; the current confirmation and credit guards are at lines 148 and 184. [`CustodyDepositWebhookController.php`](backend/api-gateway/app/Http/Controllers/CustodyDepositWebhookController.php#L58) calls confirmation handling. | A below-minimum assigned deposit could transition to `CONFIRMED` and be credited. The service now leaves dust deposits terminal during confirmation updates and explicitly rejects them in `creditConfirmed`. A regression test verifies the status stays `DUST` and no ledger transaction is created. |
| SV-02 | **P3 — LOW; fixed in authorized follow-up** | [`FinancialServicesEnabled.php`](backend/api-gateway/app/Http/Middleware/FinancialServicesEnabled.php#L14) protected configured prefixes, but [`routes/api.php`](backend/api-gateway/routes/api.php#L1064) and line 1629 exposed check-in/ExaPoints mutations outside them. The handlers are [`RewardController.php`](backend/api-gateway/app/Http/Controllers/RewardController.php#L66) and [`ExaPointController.php`](backend/api-gateway/app/Http/Controllers/ExaPointController.php#L140). | With financial services disabled, authenticated users could still claim legacy check-in rewards and mutate ExaPoints. The middleware now covers `api/checkin` and `api/exapoints`; a regression test checks both return the disabled-policy response. |

No new P0 or P1 vulnerability was established by this review. SV-01 and SV-02 were fixed in an explicitly authorized follow-up and verified with regression tests. Production readiness remains blocked by the operational items below.

### Broader review and portability

- Deposit monitoring has provider-independent EVM/XRPL paths, authenticated Laravel callbacks, persisted event/cursor state, confirmation gates, reorg handling, retry state, and startup restoration from Laravel assignments. Source-level checks do not prove live provider behavior or operational recovery.
- The monitor’s deposit event identity and Laravel database idempotency provide duplicate protection, but XRPL duplicate delivery lacks a dedicated regression test. End-to-end chain reorg/restart and webhook replay behavior was not exercised against a real node.
- The route/service review found the two financial-policy gaps above. Do not treat the global kill switch as covering every reward or internal-points mutation.
- Hetzner remains the documented primary host; AWS integrations remain optional/migratable rather than required by the reviewed Hetzner runtime. Static source/configuration review found no new AWS runtime requirement. No live Compose network or deployment was started.
- PostgreSQL integration tests used only disposable local PostgreSQL 18.3. Production Compose targets PostgreSQL 16; compatibility remains unverified. A combined test invocation exceeded the disposable cluster’s default `max_locks_per_transaction`; this was a test-cluster resource limit, not evidence that the production database is affected.

### Test results and limits

**Local test toolchain:** Node.js 22.23.5, npm 10.9.9, PHP 8.2.30, PHPUnit 11.5.58, Python 3.14.3, and disposable PostgreSQL 18.3 on loopback.

| Check | Result | Environment / caveat |
|---|---|---|
| Blockchain service Jest suite | **14 suites, 78 tests passed** | Local Node tests; Jest reports an open-handle warning and ran with `--forceExit`. |
| Blockchain service ESLint | **PASS** | Source lint only. |
| `CustomerBlockchainDepositIntegrityTest` | **4 tests, 20 assertions passed** | Disposable loopback PostgreSQL 18.3; isolated run. |
| `Phase9CustodyInfrastructureTest` | **26 tests, 75 assertions passed** | Disposable loopback PostgreSQL 18.3; isolated run after the authorized fixes. |
| `ConcurrentCustomerDepositTest` | **1 test passed** | Disposable loopback PostgreSQL 18.3. |
| Signing-provider tests | **15 tests passed** | Local unit tests; no signer or keys accessed. |
| Combined Laravel filter run | **28 failed, 16 passed, 74 assertions** | The disposable PostgreSQL 18.3 cluster exhausted `max_locks_per_transaction` while later classes ran. The deposit-integrity and custody classes passed when run separately. Treat this grouped invocation as failed; it is not a full-suite pass. |
| PHP syntax and production-config checks | **PASS** | Syntax/static fixture checks only. |
| PostgreSQL version coverage | **18.3 only** | PostgreSQL 16 was not tested. |

The test bootstrap rejected one initial Laravel invocation when its required disposable-DB environment was incomplete; the test was rerun with loopback-only disposable settings. Test databases were stopped and removed. Known untested scenarios include malformed/delayed enrollment acknowledgements, XRPL duplicate replay, true external-chain finality/reorganization, PostgreSQL 16 behavior, live backup restoration, and production monitoring/alerting.

The grouped Laravel filter run that failed on the disposable cluster's default lock limit was not repeated after these changes. The custody class passed in isolation afterward; treat the grouped run as a test-environment failure, not as a full-suite pass.

### Phase 4 security and regression addendum

| Finding | Status | Evidence and correction |
|---|---|---|
| SV-03 — Admin insurance-fund mutations bypassed the global financial-services kill switch (**P2 / MEDIUM**) | **Fixed and regression-tested** | The middleware now covers only the insurance-fund mutation paths at [`FinancialServicesEnabled.php:59`](backend/api-gateway/app/Http/Middleware/FinancialServicesEnabled.php#L59), preserving unrelated admin operations. Direct service calls are guarded at [`InsuranceFundService.php:31,56`](backend/api-gateway/app/Services/InsuranceFundService.php#L31). Regression coverage verifies both endpoints and direct calls at [`Phase7TradingOperationsTest.php:167`](backend/api-gateway/tests/Feature/Phase7TradingOperationsTest.php#L167). |
| Enrollment acknowledgement replay | **Fixed and regression-tested** | Laravel sends a fresh cryptographically random 256-bit nonce and checks the authenticated Node response against it at [`CustodyAddressService.php:122-143`](backend/api-gateway/app/Services/Custody/CustodyAddressService.php#L122). The Node route validates and echoes the nonce only after watcher registration at [`app.js:51-74`](backend/services/blockchain-service/src/app.js#L51). Mismatch, missing, timeout, duplicate, and old-ack replay tests are at [`Phase9CustodyInfrastructureTest.php:146-279`](backend/api-gateway/tests/Feature/Phase9CustodyInfrastructureTest.php#L146). |
| Concurrent custody-deposit identity insertion | **Fixed and regression-tested** | PostgreSQL's unique `custody_deposit_chain_identity` constraint remains authoritative. If concurrent inserts race, the losing request handles only PostgreSQL unique-violation SQLSTATE `23505`, reloads the winning row, and verifies replay fields before proceeding at [`DepositMonitoringService.php:108-126`](backend/api-gateway/app/Services/Custody/DepositMonitoringService.php#L108). The concurrent XRPL test checks one deposit and one ledger credit at [`ConcurrentCustodyDepositTest.php:24`](backend/api-gateway/tests/Feature/ConcurrentCustodyDepositTest.php#L24). |
| XRPL duplicate delivery, retry, and monitor restart | **Regression-tested** | Node tests verify stable event identity across failed/retried callbacks, replay after recreating the monitor against shared persisted store state, and competing scans at [`depositMonitor.test.js:616-688`](backend/services/blockchain-service/src/services/__tests__/depositMonitor.test.js#L616). Laravel tests verify repeated authenticated XRPL callbacks with changing confirmation attempts produce one deposit and one credit at [`Phase9CustodyInfrastructureTest.php:329`](backend/api-gateway/tests/Feature/Phase9CustodyInfrastructureTest.php#L329). |
| PostgreSQL 16 compatibility | **Not verified** | PostgreSQL 16 is not installed locally. Tests in this phase used disposable PostgreSQL 18.3 only; no PG16 compatibility claim is made. |

#### Phase 4 test results

The full blockchain-service Jest suite passed **14 suites / 81 tests**, and blockchain-service ESLint passed. The isolated financial kill-switch regression passed **1 test / 8 assertions**. The final `Phase9CustodyInfrastructureTest` passed **33 tests / 98 assertions** on a disposable loopback PostgreSQL 18.3 cluster, including the final dust-webhook assertion. The separate concurrent XRPL custody-deposit test passed **1 test / 6 assertions** on a disposable PostgreSQL 18.3 cluster. The PostgreSQL 18 disposable clusters required an increased `max_locks_per_transaction` setting; this was applied only to temporary local test clusters.

The first initial Node invocation had one failing test because the newly added test request helper referenced an undefined local nonce; the helper was corrected, the focused 21-test suite passed, and the complete 14-suite run then passed. An initial PostgreSQL attempt hit the disposable cluster's default lock-table limit before assertions ran; after raising the setting on that disposable cluster, the final full custody suite and concurrent test passed. The final PostgreSQL run logged a missing `reward_activities` relation during early initialization and the expected unique-constraint violation exercised by the duplicate-address regression; all custody tests passed. Neither failed setup attempt accessed or affected a production service or database.

### Remaining production blockers

Production remains blocked on an isolated HSM-backed signer and verified per-network signing adapters; encrypted off-site backups and approved key custody; WAL/PITR; successful restore drills and financial reconciliation; production mail provisioning; trusted-proxy validation; historical deposit-identity reconciliation; PostgreSQL 16 integration; and production monitoring/alerting. The deployment workflow, custody signing, live deposits, and withdrawals remain disabled. No staging or production readiness is inferred from local tests.

## 14. Phase 4 verdict snapshot (historical)

**Deployment readiness: NOT READY.**
**Live deposits and withdrawals: DISABLED.**
**Production signing: UNSUPPORTED / DISABLED.**
**Production deployment workflow: DISABLED.**
**Current intended provider: HETZNER; live provider state unverified.**
**AWS production deployment: DISABLED IN ACTIVE WORKFLOWS; AWS CONFIGURATION AND MIGRATION REFERENCES PRESERVED.**

- Repository code, tests, configuration templates, and documentation were changed within the approved Phase 2–4 remediation scope; existing worktree changes were preserved.
- No production deployment, migration, database operation, container start, server connection, key operation, DNS/network/firewall change, or external provider connection occurred.
- The disposable PostgreSQL test cluster was stopped and its temporary directory removed.
- No real credentials, production keys, live financial data, or customer funds were used.
- No commits or pushes were performed.

## 15. Phase 5 Hetzner infrastructure audit

**Scope:** Repository configuration and documentation only. No deployment, server access, container start, migration, firewall change, database operation, or credential/key access occurred.

### Infrastructure findings

| ID | Severity | Finding and evidence | Required correction / status |
|---|---|---|---|
| HZ-01 | P1 | `backup.sh` creates an age-encrypted bundle with PostgreSQL custom dump and globals, Redis state, API/reward storage, Caddy data/config, and non-secret recovery configuration; it checks local checksums and uploads/verifies the encrypted bundle through rclone. Caddy archives may contain TLS private keys. `restore-drill.sh` is designed for disposable network-isolated PostgreSQL 16 and Redis containers, safe extraction of all four file-state archives, and ledger/account/reservation invariants. WAL archive configuration/uploader and backup/WAL systemd unit templates are provided but not installed or enabled. | **Partially remediated; production blocker remains.** File-volume copies are not atomic with the separate database/Redis snapshots. No PG16/Docker/age/rclone was available, so backup/transfer/restore/PITR behavior is untested. PITR is not active: no production base-backup/WAL continuity, key escrow, scheduled execution, alerting, RPO/RTO evidence, or witnessed restore/reconciliation drill exists. |
| HZ-02 | P1 | [`backend/deploy.sh`](infrastructure/production/backend/deploy.sh) now only delegates to the canonical Hetzner deployer; [`custody/deploy.sh`](infrastructure/production/custody/deploy.sh) is a fail-closed disabled stub. The canonical deployer retains separate deployment, migration, and grant approvals, pre-migration backup, and health checks. | **Repository-level alternate paths closed.** No deployment entry point was run. Workflow/dispatcher activation and execution still require separate approval. |
| HZ-03 | P1 | [`validate_release_path.py`](infrastructure/production/hetzner/validate_release_path.py) resolves release paths, rejects traversal and symlink components, and enforces containment below `/srv/exaearn/releases`; both entry points route through the canonical path validator/deployer. | **Repository-level path control remediated.** The path helper has local regression coverage; no host filesystem/deploy operation was performed. Database rollback remains a separate manual risk. |
| HZ-04 | P2 | Service-local build exclusions now exist for API, reward, blockchain, and custody signer contexts. They exclude environment files, key/credential file formats, backups, local databases, VCS data, and runtime storage where applicable, without broadly excluding application source files named for wallets/seeds. | **Configuration remediated; artifact review remains.** No Docker build was available, so generated image layers were not scanned. |
| HZ-05 | P2 | Production PostgreSQL/Redis/Nginx/Caddy and Composer/Node/PHP custody-signer base images are pinned to public OCI digests; Composer/pnpm lockfiles remain in use. Existing Alpine package upgrades were retained to preserve security patching. | **Partially remediated.** Alpine package resolution/upgrades remain mutable, and production images are still built on the host rather than promoted as scanned immutable CI artifacts with provenance. |
| HZ-06 | P2 | Healthchecks were corrected in the Phase 7 follow-up: PHP API healthchecks probe the PHP-FPM listener, scheduler checks its `schedule:work` process, and Caddy probes its loopback admin API. Nginx `/up` checks remain the HTTP application probes. `web` waits for `reward-web`, and Caddy waits for the blockchain service, so an optional/service-specific outage can delay broader ingress startup ([`compose.yaml:124-129,378-381`](infrastructure/production/backend/compose.yaml#L124)). | **Repository-level healthcheck configuration improved; runtime availability remains unverified.** Static regression and YAML parsing pass, but Docker is unavailable. Test probe behavior and service startup/recovery ordering in Linux containers before relying on these checks. Retain current dependencies until DNS/proxy behavior is validated; do not remove them speculatively. |
| HZ-07 | P2 | [`monitor.sh:13-22`](infrastructure/production/hetzner/monitor.sh#L13) checks local Compose state, migration status, HTTP health, disk, and memory, but no scheduled execution, off-host telemetry, alert delivery, backup-age monitoring, or financial invariant alerting is evidenced. | **Open operations blocker.** Configure independent monitoring and paging for service health, queue/scheduler progress, disk/WAL, backup freshness, certificate expiry, and ledger reconciliation. |
| HZ-08 | P2 | Host-firewall documentation asserts UFW is inactive and the cloud firewall is authoritative, but live state is unverified. [`host-firewall.sh:4-12`](infrastructure/production/hetzner/host-firewall.sh#L4) hard-codes an administrator source CIDR and refuses active UFW; it changes host policy if run. | **Unverified/manual approval required.** Never run this script during preparation. Verify the actual SSH recovery path, cloud firewall, host firewall, and administrator source under a separately approved change. |
| HZ-09 | P1 | Compose remains on PostgreSQL 16 and the restore drill is pinned to the same PostgreSQL 16 image digest. The current environment has no Docker CLI or PostgreSQL 16 runtime; historical disposable PostgreSQL 18.3 testing is not a substitute. | **Open compatibility blocker.** Run migrations, grants, deposit concurrency/ledger tests, and the restore drill against disposable PostgreSQL 16 before any production migration. |
| HZ-10 | P2 | The provider-transition plan contained stale statements that partnership document disks default to S3, conflicting with current [`filesystems.php:16,57,70`](backend/api-gateway/config/filesystems.php#L16) and the Hetzner env template. | **Documentation corrected in this phase.** Current local defaults and optional S3 support are now described accurately; no AWS archive/configuration was removed. |
| HZ-11 | P2 | Production Compose explicitly sets `DEPOSIT_MONITOR_ENABLED: "false"` alongside the custody and global-financial kill switches in the blockchain service. | **Repository-level control remediated.** Compose was not started; deposits remain disabled and require a separate activation approval. |
| HZ-12 | P2 | The canonical deploy/backup scripts require root-owned mode-600 environment/configuration files in mode-700 directories. Backup requires a protected rclone config, uses a public age recipient, and restore requires the private age identity at `/etc/exaearn/secrets/backup_identity`; templates and this runbook describe separate escrow, rotation, and recovery handling. | **Partially remediated; human/host controls remain.** Secrets still enter some containers as environment variables, host disk encryption and actual permissions are unverified, and backup-key escrow/rotation/recovery have not been implemented or tested. No signing material is allowed in these files. |

### Compose and host assessment

- **Network exposure:** Caddy is the only Compose service publishing ports 80/443. PostgreSQL and Redis have no host port mappings and are on the internal backend network. Caddy proxies HTTP(S) and websocket paths to internal services. The separately defined custody gateway binds to a configured private host address and is not part of the default backend stack; custody remains disabled.
- **Persistence:** Named volumes exist for PostgreSQL, Redis, API/reward storage and caches, and Caddy state. Volumes are host-local and are not a backup strategy. The repository backup bundle now includes PostgreSQL globals/data, Redis state, API/reward/Caddy data and configuration, and non-secret Compose recovery configuration. These file-volume snapshots remain non-atomic with database and Redis snapshots and have not been restored in an actual container environment.
- **Container controls:** API and reward PHP services plus their Nginx frontends use read-only roots, dropped capabilities, and `no-new-privileges`; PostgreSQL, Redis, blockchain, queue, scheduler, and Caddy do not all receive equivalent explicit capability/read-only controls. Several still run as non-root. A least-privilege review remains required.
- **Resources:** Declared service limits total approximately 4.15 CPU and 5,184 MiB RAM. A planning baseline of at least 8 vCPU and 16 GiB RAM is a sizing estimate, not a tested minimum or capacity guarantee. Disk cannot be responsibly fixed from repository evidence: measure database, WAL, uploads, Redis AOF, logs, and local backup retention, then leave at least 30% free space. No load or growth test was run.
- **Host requirements:** A clean supported Ubuntu LTS host, maintained Docker Engine and Compose plugin, SSH key-only named administrator access, verified recovery access, accurate host time, monitored disk, and a reviewed TLS/DNS plan are prerequisites. The README contains host/firewall assertions, but none were confirmed on a live machine.
- **Ports:** Inbound TCP 22 only from the currently approved administrator network; TCP 80/443 for HTTP/TLS and ACME as required. Do not publish 5432, 6379, Node 4000, FastCGI 9000, or custody 8443 publicly. Restrict outbound access to DNS, approved RPC/mail, package/artifact, time, and backup destinations; egress policy is not implemented/verified in this repository.
- **TLS/DNS:** Caddy requires `API_DOMAIN` and `ACME_EMAIL`; public DNS must resolve to the intended origin and the chosen ACME challenge must be reachable. No DNS, certificate issuance, or external TLS check was performed.

### Provider portability

Hetzner Compose uses PostgreSQL, Redis, local named volumes, Docker networking, and environment-driven RPC/service configuration; no AWS credentials or AWS services are required in the normal Compose startup path. Laravel's storage abstraction defaults to local storage and retains optional S3 configuration. AWS KMS is an optional signing adapter, not a functioning production signer. Hetzner firewall/deployment scripts and host paths are provider-specific; keep them separate from application behavior. The AWS archive and migration references remain preserved. A future AWS migration still requires its own data, storage, secret, IAM, network, backup, and cutover validation.

### Phase 5 validation and change record

- Docker/Compose CLI: **unavailable**; no Compose config validation or containers were run.
- PostgreSQL 16: **not tested**. Prior reported tests used disposable PostgreSQL 18.3 only.
- Deployment, backup, restore, firewall, and monitoring scripts: **read-only source inspection only**; none executed.
- `git diff --check` and `git diff --cached --check`: reported pre-existing trailing whitespace in the unrelated `PRODUCTION_READINESS_REPORT.md`; no changes were made to that file. Existing staged, unstaged, renamed, and untracked work was preserved.
- No production credentials, keys, data, services, endpoints, or funds were accessed. No commit or push was made.

## 16. Current verdict and approval gates

- **Deployment readiness: NOT READY.**
- **Hetzner remains the intended primary provider; live infrastructure state is unverified.**
- **Deposits, withdrawals, custody signing, and production deployment remain disabled.**
- **AWS remains an optional future migration target; archived AWS work is preserved.**

No action in this phase requires production approval because no production action was taken. Separate, explicit human approval is still required before live host inspection, provisioning or rotating secrets, changing SSH/firewall/DNS/TLS, purchasing resources, enabling the dormant workflow/dispatcher, running the canonical deployment script, applying migrations/grants, starting custody, or enabling deposits/withdrawals. The runbook records the safe sequence and does not authorize or execute those actions.

## 17. Phase 6 remediation and verification

| Phase 6 finding | Status | Exact files changed | Evidence and remaining blockers |
|---|---|---|---|
| HZ-01 — encrypted and complete recovery backups | **Partially remediated; production blocker remains.** | `infrastructure/production/hetzner/backup.sh`, `restore-drill.sh`, `safe_extract_backup_bundle.py`, `safe_extract_storage_archive.py`, `wal-archive-upload.sh`, `postgresql-pitr.conf.example`, `systemd/exaearn-backup.*`, `systemd/exaearn-wal-archive.*`, `infrastructure/production/backend/financial-invariants.sql`, `backend.env.example`, README and runbook. | Unit tests cover bundle integrity/unsafe members and source-level encryption/off-site checks; a disposable PostgreSQL 18.3 fixture passed balanced-ledger checks and rejected unbalanced ledger/account projections. File-volume archives are captured separately from the database/Redis snapshots and are not atomic. Docker, age, and rclone were unavailable. No real encrypted transfer, disposable PostgreSQL 16 restore, base backup, WAL continuity/PITR, timer activation, full restore, or financial reconciliation was performed. |
| HZ-02 — alternate deployment paths | **Repository-level bypass closed.** | `infrastructure/production/backend/deploy.sh`, `infrastructure/production/custody/deploy.sh`, `infrastructure/production/hetzner/deploy.sh`. | Regression tests confirm the backend entry point delegates to the canonical deployer and the custody entry point fails closed. Canonical migration/grant/deploy approvals and health checks remain. No script was executed; deployment workflow/dispatcher remain disabled. |
| HZ-03 — canonical release path | **Repository-level control implemented.** | `infrastructure/production/hetzner/validate_release_path.py`, `hetzner/deploy.sh`, `backend/deploy.sh`, `scripts/tests/test_hetzner_infrastructure_remediation.py`. | The canonical deployer validates both the release root and its backend Compose directory for containment/traversal/symlinks. Tests cover root containment, missing/outside paths, and traversal. The symlink test was skipped because symlink creation was unavailable in this Windows environment. No server path or deployment was accessed. |
| HZ-04 — build-context exclusions | **Configuration remediated; artifact review remains.** | Root/API/reward/blockchain/custody `.dockerignore` files and `scripts/tests/test_hetzner_infrastructure_remediation.py`. | Static tests check secret/database/backup exclusions and avoid broad wallet/seed patterns that would omit application source. No Docker build or image-layer secret scan was possible. |
| HZ-05 — immutable image inputs | **Partially remediated.** | `infrastructure/production/backend/compose.yaml`, `infrastructure/production/custody/compose.yaml`, API/reward/blockchain/custody Dockerfiles. | OCI digests are pinned and related Dockerfile security tests pass. Alpine package upgrades remain intentionally enabled for patching and resolve mutable repositories; host builds still lack CI artifact promotion, scanning, and provenance. Docker builds were not run. |
| HZ-09 — PostgreSQL 16 compatibility | **Unresolved blocker.** | Restore tooling is pinned to PostgreSQL 16; no application migration was added. | Docker and PostgreSQL 16 were unavailable. The PostgreSQL 18.3 invariant fixture is not compatibility evidence for PostgreSQL 16. |
| HZ-11 — production deposit monitor disablement | **Repository-level control remediated.** | `infrastructure/production/backend/compose.yaml`, `scripts/tests/test_hetzner_infrastructure_remediation.py`. | Compose YAML parsing and regression tests confirm `DEPOSIT_MONITOR_ENABLED: "false"`; no Compose service was started. |
| HZ-12 — host secrets and lifecycle | **Partially remediated; host controls remain unverified.** | `infrastructure/production/hetzner/deploy.sh`, `backup.sh`, `restore-drill.sh`, `wal-archive-upload.sh`, `load-compose-secrets.sh`, `backend.env.example`, README and runbook. | Scripts now enforce root ownership/modes and reject selected symlink paths; documentation specifies secret locations, rotation/recovery handling, and key escrow boundaries. No host permissions, at-rest disk encryption, rclone credentials, or age identity were inspected or changed. |

### Phase 6 tests and limitations

- Focused Python suite: `python -m unittest scripts.tests.test_api_dockerfile_security scripts.tests.test_hetzner_restore_archive scripts.tests.test_hetzner_infrastructure_remediation scripts.tests.test_hetzner_postgres_preflight scripts.tests.test_hetzner_production_security_config scripts.tests.test_production_deploy_provider_boundary` — **25 tests run: 23 passed, 2 skipped**. The skips were the Windows symlink-creation case and the opt-in PostgreSQL role-preflight integration test (no isolated test database was configured).
- Bash syntax validation (`bash -n`) — **passed** for the changed Hetzner backup/deploy/restore/WAL/secrets scripts and both legacy deployment entry points.
- PyYAML parsing of backend and custody Compose files — **passed**; the production blockchain monitor flag was confirmed false and all externally referenced production images are digest-pinned. This is not equivalent to `docker compose config`.
- Disposable PostgreSQL **18.3** financial-invariant test — **passed** for a balanced transaction; unbalanced ledger and account-projection mismatch negative cases were rejected. The cluster used a loopback-only random port and was stopped/removed. This does **not** establish PostgreSQL 16 compatibility.
- Scoped `git diff --check` on the Phase 6 files — **passed**. The full-repository check still reports trailing whitespace in the unrelated existing `PRODUCTION_READINESS_REPORT.md` changes (lines 9–13 and 170); those changes were not altered.
- Docker, age, rclone, and PostgreSQL 16 were unavailable. Image builds, container behavior, encrypted remote transfer, the restore-drill script, systemd unit parsing/activation, and PITR remain untested.

No application database migration was added or run. The financial invariant SQL is a read-only restore assertion. No production service, credential, key, database, or infrastructure was accessed or changed; no deployment, commit, or push occurred.

### Remaining blockers and required approvals

Production remains **NOT READY**. Before any production review, operators must provision and independently protect the backup destination and recovery identities; install and exercise scheduled backup/WAL jobs; create a physical PostgreSQL base-backup/PITR chain; execute and document a disposable PostgreSQL 16 restore/reconciliation drill; approve RPO/RTO and monitoring/alerting; validate host disk encryption, SSH/firewall/DNS/TLS, mail, trusted proxies, and resource sizing; and complete signer/HSM, historical-deposit, and production financial-control reviews.

Separate human approval is required before provisioning/rotating secrets or backup keys, installing/enabling systemd timers, enabling PostgreSQL WAL settings, accessing any provider/production host, running deployment/migrations/grants, enabling custody or the dormant workflow, or activating deposits/withdrawals. Hetzner remains the primary target; backup uses age/rclone interfaces and requires no AWS runtime dependency. AWS archive and migration files remain preserved as an optional future target.

## 18. Phase 7 realistic local infrastructure verification (2026-12-23)

### Environment assessment

| Component | Result | Evidence |
|---|---|---|
| Docker Engine/Desktop | **Unavailable.** `Get-Command docker` returned no command; the standard Docker Desktop executable path and service were absent. | `docker version` and `docker compose version` could not run. |
| Docker Compose v2 | **Unavailable.** No Docker CLI/Desktop was present. | No `docker compose config`, build, container, or image-layer command could run. |
| Linux / WSL2 | **Unavailable for tests.** `wsl.exe` exists, but WSL status returned exit 50 and `wsl -l -q` returned exit 1 with the WSL usage page; no distro is installed. Git for Windows Bash is present, but is not a Linux environment. | Linux symlink/path tests were not run. |
| PostgreSQL | **No PostgreSQL 16 runtime detected; available command resolution found PostgreSQL 18.3 only.** | `psql --version`, `pg_ctl --version`, and the installed `postgres.exe --version` reported 18.3; the standard PostgreSQL 16 install path was absent. This was not an exhaustive filesystem search. No PostgreSQL server was started in Phase 7. |
| age / rclone / MinIO | **Unavailable.** | `Get-Command age`, `Get-Command rclone`, `Get-Command minio`, and `Get-Command mc` returned no commands. |
| Python/testing dependencies | **Python 3.14.3 available; PyYAML available.** `unittest` is in the standard library. `pytest`, `psycopg`, `psycopg2`, and the Docker Python package were absent. | `python --version` and `python -B -c "import importlib.util; ..."`; no packages were installed. |

### Tests executed

| Test | Exact command | Result and evidence |
|---|---|---|
| Focused repository tests | PowerShell removed `EXAEARN_TEST_PGHOST`, `EXAEARN_TEST_PGDATABASE`, `EXAEARN_TEST_PGUSER`, `EXAEARN_TEST_PGPASSWORD`, `EXAEARN_TEST_PGPORT`, and `EXAEARN_TEST_PSQL`; set `PYTHONDONTWRITEBYTECODE=1`; then ran `python -B -m unittest -v scripts.tests.test_api_dockerfile_security scripts.tests.test_hetzner_restore_archive scripts.tests.test_hetzner_infrastructure_remediation scripts.tests.test_hetzner_postgres_preflight scripts.tests.test_hetzner_production_security_config scripts.tests.test_production_deploy_provider_boundary`. | **25 tests run: 23 passed, 2 skipped.** The Windows symlink test skipped with WinError 1314; the PostgreSQL role-preflight class skipped because isolated test connection variables were intentionally unset. These skips are not PostgreSQL or Linux test passes. |
| Compose YAML and topology inspection | PowerShell here-string piped to `python -B -` using `yaml.safe_load` on `infrastructure/production/backend/compose.yaml` and `infrastructure/production/custody/compose.yaml`; printed services, healthcheck presence, dependency conditions, ports, volumes, and networks. | **Static parse/inspection passed.** Backend and custody YAML loaded. Internal networks and named volumes are declared. `scheduler` and `caddy` have no Compose healthcheck; other listed services do. Runtime health and networking remain untested. |
| Shell syntax | `& 'C:\Program Files\Git\bin\bash.exe' -n` with the six Hetzner/backend/custody backup, restore, deploy, WAL, and legacy deploy script paths. | **Passed under Git Bash.** This does not constitute execution or Linux runtime verification. |

The Compose YAML/topology inspection used this PowerShell here-string piped to `python -B -`:

```python
from pathlib import Path
import yaml
for path in (Path('infrastructure/production/backend/compose.yaml'), Path('infrastructure/production/custody/compose.yaml')):
    data = yaml.safe_load(path.read_text(encoding='utf-8'))
    print(path, 'services=', ','.join(data.get('services', {})))
    for name, service in data.get('services', {}).items():
        print(' ', name, 'healthcheck=', bool(service.get('healthcheck')), 'depends_on=', list(service.get('depends_on', {})) if isinstance(service.get('depends_on'), dict) else service.get('depends_on', []), 'ports=', service.get('ports', []), 'volumes=', service.get('volumes', []), 'networks=', service.get('networks', []))
```

Dependency startup conditions and network internals were also inspected with a second Python script. It mapped each `depends_on` entry to its declared condition (defaulting to `service_started`) and printed top-level network `internal` flags and named volumes:

```python
from pathlib import Path
import yaml
for file in (Path('infrastructure/production/backend/compose.yaml'), Path('infrastructure/production/custody/compose.yaml')):
    data = yaml.safe_load(file.read_text(encoding='utf-8'))
    print(file)
    for name, service in data.get('services', {}).items():
        dependencies = service.get('depends_on', {})
        if isinstance(dependencies, dict):
            dependencies = {dep: config.get('condition', 'service_started') if isinstance(config, dict) else 'service_started' for dep, config in dependencies.items()}
        print(name, 'depends_on_conditions=', dependencies)
    for name, network in data.get('networks', {}).items():
        print('network', name, 'internal=', network.get('internal', False) if isinstance(network, dict) else False)
    print('volumes=', list(data.get('volumes', {})))
```

### Requested verification not run

| Verification | Result | Reason / remaining evidence needed |
|---|---|---|
| PostgreSQL 16 complete migrations, constraints, custody address uniqueness, concurrent deposits, ledger integrity, extensions, financial invariant SQL, and restore | **Not run; unresolved.** | No PostgreSQL 16 runtime or Docker. The installed PostgreSQL 18.3 is not a substitute; prior 18.3 invariant results are not counted as PostgreSQL 16 evidence. No migrations or database server were run in this phase. |
| Real Docker Compose config, builds, health, dependency startup, volumes, internal network behavior, and image-layer secret scan | **Not run; unresolved.** | Docker Engine/Desktop and Compose v2 absent. The YAML parse and static tests do not prove container behavior, image contents, or secrets exclusion after build. |
| age encryption/decryption, encrypted backup, restore, and financial invariants | **Not run end-to-end; unresolved.** | `age`, Docker, and PostgreSQL 16 are absent. Unit tests did exercise synthetic archive checksum, traversal, link, and file handling; they only inspect backup-script encryption/transfer wiring and do not prove encryption or restoration. |
| Local S3-compatible upload/retrieval/decryption/restore | **Not run; unresolved.** | MinIO, rclone, and Docker are absent. No external storage provider was contacted. |
| PostgreSQL 16 WAL archive, base backup, selected-point-in-time recovery, and post-recovery reconciliation | **Not run; unresolved.** | PostgreSQL 16 and Docker are absent. No WAL settings, archive, recovery target, or database were created. |
| Linux release-path tests for valid, traversal, symlink escape, nested symlink, invalid Compose directory, and invalid release directory | **Not run in Linux; unresolved.** | No WSL distribution or Linux host is available. The Windows unit test exercised non-symlink path checks before the symlink creation call, then reported **skipped** with WinError 1314. It is not evidence that symlink escape or nested symlink rejection passed on Linux. |

The Phase 7 checks were local and read-only except for temporary files created by the unit tests. No production service, provider, credentials, customer data, database, migration, image, or backup destination was accessed. No software was installed. **Readiness remains NOT READY.**

A whitespace scan found no trailing whitespace in the new Phase 7 report/runbook additions. Pre-existing trailing whitespace elsewhere in this readiness report (lines 366, 459–461, and 531–535) was preserved rather than rewritten.

## 19. Phase 7 blocker-resolution follow-up (2026-12-23)

### Repository fixes

The existing Compose worktree had healthcheck commands that did not reflect the service being checked: API and reward API ran `php-fpm -t` (configuration validation only), the scheduler tried `caddy version` inside the PHP image, and Caddy ran `caddy validate` (configuration validation without checking the running server). The following repository-level changes were made:

- API and reward API healthchecks now attempt a loopback TCP connection to the PHP-FPM listener on port 9000. These are listener-liveness probes, not application readiness; the Nginx `/up` checks continue to exercise the HTTP application path.
- The scheduler healthcheck confirms PID 1's command line contains `schedule:work`. It verifies process identity/liveness, not that scheduled tasks are making progress; independent scheduler-heartbeat monitoring remains required.
- Caddy now probes its local admin API at `127.0.0.1:2019/config/` rather than validating only the Caddyfile.
- Dollar signs in the PHP healthcheck commands are escaped for Compose interpolation so the PHP runtime receives the intended variables.
- Added `test_runtime_healthchecks_probe_the_service_not_just_configuration` to [`test_hetzner_production_security_config.py`](scripts/tests/test_hetzner_production_security_config.py).

### Verification

| Test | Command / evidence | Result |
|---|---|---|
| Healthcheck regression | `python -B -m unittest -v scripts.tests.test_hetzner_production_security_config.HetznerProductionSecurityConfigTest.test_runtime_healthchecks_probe_the_service_not_just_configuration` | **Passed.** Static regression verifies PHP-FPM listener checks, scheduler process check, and Caddy admin API probe. |
| Focused suite | With all `EXAEARN_TEST_PG*` variables removed and `PYTHONDONTWRITEBYTECODE=1`: `python -B -m unittest -v scripts.tests.test_api_dockerfile_security scripts.tests.test_hetzner_restore_archive scripts.tests.test_hetzner_infrastructure_remediation scripts.tests.test_hetzner_postgres_preflight scripts.tests.test_hetzner_production_security_config scripts.tests.test_production_deploy_provider_boundary` | **26 tests run: 24 passed, 2 skipped.** Skips remain the Windows symlink test and the PostgreSQL integration class without an isolated database. |
| Compose YAML | PyYAML `safe_load` of backend and custody `compose.yaml`; inspected parsed healthcheck values. | **Passed static parse.** The expected commands and `start_period` values parsed. This does not execute them. |

Docker was still unavailable. No Docker Compose config, image build, container health, healthcheck command, image scan, SBOM, or provenance operation ran. In particular, verify in the pinned Caddy image that BusyBox `wget` exists and that the admin API is enabled at the configured loopback endpoint. Test PHP-FPM socket probes and scheduler `/proc/1/cmdline` behavior in the Linux container runtime before treating health status as operational evidence.

The existing [`ConcurrentCustomerDepositTest.php`](backend/api-gateway/tests/Feature/ConcurrentCustomerDepositTest.php) and [`ConcurrentCustodyDepositTest.php`](backend/api-gateway/tests/Feature/ConcurrentCustodyDepositTest.php) each configure 100 concurrent worker processes and assert a single stored deposit/ledger credit and one balance increase. The acceptance test code exists, but it was **not run**: no disposable PostgreSQL 16 instance was available. Deposit idempotency is therefore implemented with regression coverage but not verified against the required database version in this environment.

### Remaining findings and external prerequisites

- **F-01 / F-11 / HZ-09:** Run the migrations, constraints, full financial tests, 100-worker deposit tests, rollback tests, and restore assertions on disposable PostgreSQL 16. PostgreSQL 18.3 is not a substitute.
- **F-03:** Production signing remains blocked on a reviewed HSM-backed signer and verified chain adapters. Signing and withdrawals remain disabled.
- **F-05 / HZ-01:** age encryption, rclone transfer, MinIO round-trip, recovery-key escrow, atomic/consistent volume capture, PostgreSQL 16 restore, WAL archiving, PITR, and financial reconciliation remain unverified. No backup was created in this follow-up.
- **F-06 / F-07 / HZ-12:** Mail credentials, actual trusted-proxy ranges, host secret permissions, disk encryption, and backup-key custody remain human/host prerequisites.
- **F-13 / HZ-02:** Deployment remains intentionally disabled. The deployment workflow, dispatcher, release pointer, and rollback operations were not executed.
- **HZ-08:** Host firewall and SSH state remain unverified. The reviewed firewall script was not run; a live administrator source CIDR and recovery path require human confirmation.
- **HZ-04 / HZ-05:** Build-context rules and digest pins exist, but real image builds, secret-layer scans, vulnerability scans, SBOMs, provenance, and artifact promotion still require Docker/CI evidence.
- **HZ-07:** Independent telemetry, alert delivery, backup-age monitoring, scheduler heartbeat, and financial reconciliation alerting remain unconfigured.
- **HZ-06:** Healthchecks are improved in Compose, but runtime verification is blocked; API/FPM, scheduler liveness, Caddy admin endpoint, and dependency recovery still need container tests.
- **Migration rollback:** The earlier reported full-rollback dependency issue around `2026_09_08_000001_complete_phase15a_listing_automation.php` remains unverified. The later foreign-key migration has a `down()` path, but no PostgreSQL 16 rollback test was available to establish that the overall rollback order succeeds.

The safe WSL2/Docker setup instructions in the runbook remain manual. WSL features, Docker Desktop, PostgreSQL 16, age, rclone, and MinIO were not installed. No staging environment was provided or contacted. **Production readiness remains NOT READY.**

## 20. Backup coverage follow-up

The encrypted backup bundle now also includes the persistent `caddy_data` and `caddy_config` volumes. These may contain TLS private keys, so the complete archive must remain age-encrypted, temporary plaintext files must remain protected by restrictive host permissions, and the private age identity must be held separately from the application host. The restore drill safely extracts API, reward, Caddy data, and Caddy configuration archives into disposable temporary directories; it does not restore or overwrite production Compose volumes.

| Test | Command / evidence | Result |
|---|---|---|
| Backup archive and safe extraction regressions | `python -B -m unittest -v scripts.tests.test_hetzner_restore_archive` | **Passed: 13 tests.** Covers bundle membership/checksums, traversal and link rejection, Caddy archive extraction under the storage extractor's rules, and static backup/restore safeguards. |
| Production configuration regressions | `python scripts/tests/test_hetzner_production_security_config.py` | **Passed: 7 tests.** |
| Focused infrastructure suite | `python -B -m unittest -v scripts.tests.test_api_dockerfile_security scripts.tests.test_hetzner_restore_archive scripts.tests.test_hetzner_infrastructure_remediation scripts.tests.test_hetzner_postgres_preflight scripts.tests.test_hetzner_production_security_config scripts.tests.test_production_deploy_provider_boundary` with all `EXAEARN_TEST_PG*` variables removed | **27 tests: 25 passed, 2 skipped.** The skips were the Windows symlink test (WinError 1314) and the PostgreSQL preflight test because no disposable database/credentials were provided. |
| Compose YAML syntax | Python/PyYAML `safe_load` of backend and custody Compose files | **Passed static parse.** Does not verify Compose interpolation or runtime behavior. |
| Shell syntax | Git Bash `bash -n` for `backup.sh`, `restore-drill.sh`, and `wal-archive-upload.sh` | **Passed.** Syntax validation only; scripts were not executed. |
| Pytest invocation | `python -m pytest -q scripts/tests/test_hetzner_restore_archive.py scripts/tests/test_hetzner_production_security_config.py` | **Not run:** pytest is not installed (`No module named pytest`). Equivalent focused tests were run using Python's built-in `unittest`; no dependency was installed. |

This verifies repository-level bundle composition and archive safety only. No age encryption/decryption, rclone or MinIO transfer, Docker build/container restore, PostgreSQL 16 restore, file/database consistency, WAL/PITR, or Linux symlink test was performed. File-volume copies are still not atomic with database/Redis snapshots. HZ-01 and production backup readiness remain **unresolved**; overall readiness remains **NOT READY**.

## 21. Local PostgreSQL concurrency verification follow-up (2026-12-23)

The local PostgreSQL 18.3 cluster was started and a separate `exaearn_test_security` database was created for Laravel integration tests. The test database was migrated using the application migration set; the development database was not used by PHPUnit. The concurrency regression fixtures use ten synchronized worker processes, each issuing ten attempts for the same event (100 attempts total), to avoid starting 100 PHP runtimes simultaneously on this Windows host while still synchronizing the first attempt across workers.

| Test | Result |
|---|---|
| `php artisan test tests/Feature/ConcurrentCustomerDepositTest.php` | **Passed:** one stored chain-event transaction, one wallet ledger row, one balance increase after 100 attempts; 14 assertions. |
| `php artisan test tests/Feature/ConcurrentCustodyDepositTest.php` | **Passed:** one custody deposit and one ledger credit after 100 callback attempts; 14 assertions. |
| `php artisan test tests/Feature/Phase9CustodyInfrastructureTest.php tests/Feature/CustomerBlockchainDepositIntegrityTest.php` | **Passed:** 37 tests, 118 assertions. Includes replay identity, confirmation, reorg compensation, disabled custody/address paths, and withdrawal controls. |
| Focused Hetzner Python regression suite | **Passed:** 27 tests, 2 skipped. Windows symlink creation was unavailable; the PostgreSQL role-preflight test was run separately and refused the application role because it requires an isolated test superuser. |

These results establish local application behavior against PostgreSQL 18.3 only. They do not clear the PostgreSQL 16 compatibility gate. Docker/Compose image builds, vulnerability scan/SBOM/provenance execution, encrypted off-site backup, PostgreSQL base backup/WAL/PITR, restore rehearsal, Linux symlink tests, host controls, monitoring delivery, production signing, and Hetzner deployment remain unverified or externally blocked. Production readiness remains **NOT READY**, with deposits, withdrawals, signing, and deployment disabled.

## 22. Local PostgreSQL and Compose reassessment (2026-12-23)

PostgreSQL 18.3 was started locally and accepted connections on loopback port 5432. PHPUnit used only the disposable `exaearn_test_security` database. Both 100-attempt deposit race tests and the custody/webhook regression suite passed, as recorded in Section 21. The existing development database was not used by PHPUnit. PostgreSQL 16 compatibility remains unverified.

Docker Engine is unavailable. Compose YAML and the production image workflow YAML parsed locally, but no Compose services or image builds were started. The blockchain production monitor remains explicitly disabled. Local verification does not establish image health, vulnerability scan results, SBOM/provenance execution, encrypted backup transfer, PITR, Linux path behavior, host controls, external alert delivery, custody signing, or deployment safety.

The blockchain service's targeted monitor/notifier/configuration Jest suites passed **28/28 tests** on a repeated run. A prior run under concurrent host load had one readiness HTTP test exceed Jest's five-second timeout; the isolated readiness test and the subsequent complete three-suite run passed. No live chain or production callback was contacted.

Overall readiness remains **NOT READY**. Deploying requires a PostgreSQL 16 migration/restore gate, CI image build/scan/provenance evidence, an exercised off-host encrypted backup and recovery chain, externally protected secrets and host controls, an approved signing solution before withdrawals, operational monitoring, and a reviewed deployment and rollback process. Deposits, withdrawals, signing, and deployment remain disabled.

## 23. Compose parser blocker correction (2026-12-23)

Docker Compose CLI 5.8.1 was available even though Docker Engine/CLI was not. `docker-compose config --quiet` found a duplicate `DEPOSIT_MONITOR_ENABLED` key in the blockchain service; the YAML parser used in prior static checks had not rejected it. The redundant entry was removed, retaining the explicit production value `"false"`. A regression assertion now verifies the key occurs exactly once.

| Test | Result |
|---|---|
| Backend Compose `config --quiet`, using inert process-local values and temporary placeholder secret/env files | **Passed.** No services were started. |
| Custody Compose `config --quiet`, using loopback/test-only values and temporary placeholders | **Passed.** No services were started. |
| `python -B -m unittest -v scripts.tests.test_api_dockerfile_security scripts.tests.test_hetzner_infrastructure_remediation scripts.tests.test_hetzner_production_security_config scripts.tests.test_hetzner_restore_archive` | **26 tests: 25 passed, 1 skipped.** Windows symlink creation skipped (WinError 1314). |

No Docker image was built or run. The available Docker Compose executable does not provide an Engine; Docker Desktop installation was approved, but the current session is not elevated and WSL is not installed, so host installation was not attempted. The runbook gives the required administrator action. PostgreSQL 18.3 concurrency evidence is recorded in Sections 21–22, but PostgreSQL 16 compatibility remains unresolved. This session did not rerun database tests because the required `EXAEARN_TEST_PG*` variables were absent; its read-only `postgres`-role version query was denied for lack of a password. No credentials were accessed and no database writes occurred.

Container builds/health, vulnerability scans, SBOM/provenance, PostgreSQL 16 validation, encrypted/off-site backup, PITR, and Linux symlink tests remain outstanding. Overall readiness remains **NOT READY**; financial operations and production deployment remain disabled.

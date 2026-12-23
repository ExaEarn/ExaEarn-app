# Hetzner production transition and AWS preservation plan

## Status

- **Intended current production provider:** Hetzner Cloud.
- **AWS production GitHub Actions deployment:** removed from the active
  workflow directory; original workflow preserved in
  [`infrastructure/archive/aws/`](../../archive/aws/).
- **Hetzner production deployment:** not activated. The checked-in workflow is
  an unconditional disabled stub; the server-side dispatcher remains dormant.
- **Production changes:** none. No containers were started, migrations run,
  secrets changed, or cloud resources modified during this transition.
- **Phase 6 repository remediation:** encrypted off-site backup/restore
  tooling, pinned OCI digests, canonical deployment routing, and build-context
  exclusions were added; none were exercised against a host or provider.
- **Application rewrite:** not required.
- **Live infrastructure and provider charges:** not verified. Repository
  documents contain conflicting historical AWS resource and cost claims.

## Target architecture

```text
Vercel-hosted frontends
        |
        | HTTPS to reviewed API domain
        v
Hetzner VPS: Caddy edge -> Nginx/API + reward API + Node blockchain service
                                  |          |
                                  +-- private backend network --+
                                                             PostgreSQL
                                                             Redis
```

The current Hetzner Compose model keeps PostgreSQL and Redis unpublished, on an
internal Docker network. Caddy is the only service publishing host ports 80/443.
The Compose file does not mount the Docker socket. API and reward PHP processes
use `www-data`; the blockchain process uses its dedicated `exaearn` user; Nginx
services use an unprivileged user. PostgreSQL uses the upstream image's
initialization behavior and then its database user; review the exact pinned
image and runtime identity during release qualification. No custody signer,
wallet private key, deposit/withdrawal execution, or financial worker is
enabled by the target configuration.

The repository describes a Hetzner host and a dormant `exaearn-deploy`
dispatcher. These descriptions do not independently verify the live host,
firewall, SSH, sudoers, CI identity, DNS, TLS, or external monitoring state.

The current Hetzner Compose/Dockerfiles pin PostgreSQL, Redis, Nginx, Caddy,
Node, Composer, and custody PHP inputs to OCI digests. Existing Alpine package
upgrade steps were retained to preserve security patching; package resolution
therefore remains mutable. The deployer builds images on the host rather than
promoting CI-built, scanned artifacts with provenance. Build-context ignore
files now exclude environment, credential, key, backup, runtime storage, and
local-database files; no image was built or scanned in this phase.

## Application portability assessment

| Capability | Current interface / evidence | Transition treatment |
| --- | --- | --- |
| Database | Laravel uses environment-driven PostgreSQL configuration; Compose provides PostgreSQL and distinct API/reward roles. | Keep PostgreSQL and schema contracts; transfer data only through a separately approved backup/restore and reconciliation procedure. |
| Cache and queues | Laravel supports database/Redis defaults, with optional DynamoDB and SQS connections. Hetzner Compose supplies Redis and explicitly configures service queues. | Use internal Redis/database connections on Hetzner. Do not provision AWS SQS or DynamoDB for this target. |
| Files | Laravel filesystem abstraction has local and S3 drivers; the default filesystem and partnership quarantine/approved disks currently default to private local storage. Optional S3-compatible settings retain AWS-named compatibility aliases. | **Readiness blocker:** validate local-volume persistence and recovery, or separately approve an S3-compatible object store; document retention, private ACLs, encryption and restore behavior before changing drivers. |
| Mail and notifications | Laravel mail is configured via `MAIL_MAILER` and provider configuration; SES is an optional AWS service entry. | Select and verify a mail provider independently. Keep credentials server-side; do not put them in Vercel frontend variables. |
| Blockchain RPC | Laravel and Node read network URLs and optional provider API keys from environment variables. | Keep endpoint selection outside application code. Use only approved provider endpoints and preserve execution/signing flags as disabled. |
| Logging and health | Application logs can go to stderr; Compose has bounded `json-file` logs and internal container health checks. Hetzner monitoring scripts check services from the host. | Add off-host retention, infrastructure metrics, alert routing, and external health checks only after a provider and budget are approved. Local health checks do not prove public TLS/DNS. |
| Secrets | Runtime configuration is environment-driven. AWS SSM/Secrets Manager scripts are AWS-specific and archived. | Hetzner backup scripts require root-owned mode-600 configuration/secret files and a mode-700 parent directory; age private-key escrow remains an out-of-band human control. No AWS secret fallback is used. Never copy secrets into images, Git, Vercel frontend bundles, or CI logs. |
| Custody | `AwsKmsSigningProvider` is an AWS CLI/KMS-specific implementation guarded by custody policy. | Preserve it as an optional future adapter; keep signing disabled. It is not a portable cloud interface and must not be replaced or activated as part of the hosting transition. |

## Environment and secret provisioning checklist

Provision only after a separately approved release plan. Read the corresponding
example file for configuration context; examples are not production values.
Never copy actual `.env` files into the archive.

### Vercel / frontend build configuration

Only public, browser-visible values belong in Vercel frontend project
environment settings. Values compiled into Vite bundles are public, including
API URLs, project identifiers, Firebase browser configuration and Google
client IDs. The examples identify:

`VITE_API_URL`, `VITE_ADMIN_API_URL`, `VITE_NODE_SERVICE_URL`,
`VITE_API_ENVIRONMENT`, `VITE_BASE_PATH`, `VITE_ADMIN_BASE_PATH`,
`VITE_WEB_APP_URL`, `VITE_GOOGLE_CLIENT_ID`, `VITE_TAWK_WIDGET_URL`,
`VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`,
`VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`,
`VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`, and
`VITE_FIREBASE_MEASUREMENT_ID`.

Set only variables consumed by the selected Vercel project's build. Confirm each
project's root directory, production branch, domain, and API origin in Vercel;
these external settings were not verified here. Mobile uses
`EXPO_PUBLIC_API_URL` in its EAS/native build configuration, not as a server
secret. Do not set private RPC credentials, backend keys, `GITHUB_TOKEN`,
signing material, or database passwords in a frontend build environment.

### Hetzner host configuration

The current Compose/README contract requires:

- Application and database: `APP_KEY`, `APP_URL`, `DB_DATABASE`,
  `DB_USERNAME`, `DB_PASSWORD`, `DB_REWARD_USERNAME`, `REDIS_PASSWORD`.
- Root-only secret file paths: `POSTGRES_ADMIN_PASSWORD_FILE` and
  `REWARD_DB_PASSWORD_FILE`. Their contents must be separate, root-owned
  mode-600 files under a root-owned mode-700 secret directory. The reward
  database password is loaded by the host helper and must **not** be placed in
  the shared `backend.env`.
- Service and public edge: `NODE_SERVICE_SECRET`, `NODE_CORS_ORIGINS`,
  `API_DOMAIN`, `ACME_EMAIL`.
- Required blockchain RPC URLs: `BASE_RPC_URL`, `ETHEREUM_RPC_URL`,
  `BSC_RPC_URL`, `POLYGON_RPC_URL`, `BITCOIN_RPC_URL`, `SOLANA_RPC_URL`,
  `XRPL_RPC_URL`, and `TRON_RPC_URL`.
- Keep `APP_ENV=production`, `APP_DEPLOYMENT_ENV=production`,
  `APP_DEBUG=false`, `FINANCIAL_SERVICES_ENABLED=false`,
  `STAGING_WORKERS_ENABLED=false`, `CUSTODY_PRODUCTION_ENABLED=false`,
  `CUSTODY_SIGNING_PROVIDER=development_local`,
  `BLOCKCHAIN_EVENT_LISTENER_ENABLED=false`,
  `BLOCKCHAIN_TRANSACTION_EXECUTION_ENABLED=false`,
  `BLOCKCHAIN_DEPOSIT_ENABLED=false`,
  `BLOCKCHAIN_WITHDRAWAL_ENABLED=false`,
  `BLOCKCHAIN_SWEEP_ENABLED=false`, and
  `BLOCKCHAIN_AUTO_CREDIT_ENABLED=false`. Keep
  `ETHEREUM_WITHDRAWAL_ENABLED`, `BASE_WITHDRAWAL_ENABLED`,
  `BSC_WITHDRAWAL_ENABLED`, `POLYGON_WITHDRAWAL_ENABLED`,
  `BITCOIN_WITHDRAWAL_ENABLED`, `SOLANA_WITHDRAWAL_ENABLED`,
  `XRPL_WITHDRAWAL_ENABLED`, `TRON_WITHDRAWAL_ENABLED`,
  `ARBITRUM_WITHDRAWAL_ENABLED`, and `TON_WITHDRAWAL_ENABLED` false as well.
- `POSTGRES_ADMIN_USER` defaults to `exaearn_admin`; review rather than
  overriding defaults without a database change plan.
- Optional RPC/provider values, only when needed: `ARBITRUM_RPC_URL`,
  `TON_RPC_URL`, `ETH_RPC_BACKUP`, `ETH_WSS_BACKUP`, `BNB_RPC_BACKUP`,
  `BNB_WSS_BACKUP`, `BASE_RPC_BACKUP`, `BASE_WSS_BACKUP`,
  `POLYGON_RPC_BACKUP`, `POLYGON_WSS_BACKUP`, `ARBITRUM_RPC_BACKUP`,
  `ARBITRUM_WSS_BACKUP`, `SOL_RPC_BACKUP`, `XRP_RPC_BACKUP_URL`,
  `XRP_RPC_BACKUP_WSS_URL`, `TON_RPC_BACKUP_API_KEY`, `ALCHEMY_API_KEY`,
  `HELIUS_API_KEY`, `DATA_WALLET_API_KEY`, and `TRON_API_KEY`.
- Optional server-side integration credentials, only for approved features:
  mail `MAIL_USERNAME`, `MAIL_PASSWORD`, `BREVO_API_KEY`,
  `RESEND_API_KEY`, `POSTMARK_SERVER_TOKEN`; messaging
  `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_VERIFY_SERVICE_SID`,
  `TWILIO_PHONE_NUMBER`, `TWILIO_WHATSAPP_FROM`,
  `TWILIO_EMAIL_SERVICE_SID`, `TWILIO_OAUTH_CLIENT_ID`,
  `TWILIO_OAUTH_CLIENT_SECRET`; Firebase administration
  `FIREBASE_SERVICE_ACCOUNT_JSON` or `FIREBASE_ADMIN_SDK_PRIVATE_KEY`;
  payments `NOMBA_CLIENT_ID`, `NOMBA_CLIENT_SECRET`, `NOMBA_ACCOUNT_ID`,
  `NOMBA_API_KEY`, `NOMBA_TOKEN`, `NOMBA_WEBHOOK_SECRET`,
  `FLUTTERWAVE_SECRET_KEY`, `FLUTTERWAVE_WEBHOOK_SECRET`; KYC
  `SUMSUB_API_KEY`, `SMILE_API_KEY`; and market/data providers
  `JUPITER_API_KEY`, `BIRDEYE_API_KEY`, `SOLSCAN_API_KEY`,
  `INFINIHASH_API_KEY`, `RELOADLY_API_KEY`, `GIFQ_API_KEY`,
  `GIFQ_API_SECRET`, `RUNA_API_KEY`, and `CHAINSTACK_PROJECT_ID`.
  Provision only each integration's minimum required credentials and only
  after provider connectivity, data handling, and financial controls are
  approved.
- Partnership storage requires an explicit decision for
  `PARTNERSHIPS_QUARANTINE_DISK`, `PARTNERSHIPS_APPROVED_DISK`,
  `PARTNERSHIPS_QUARANTINE_DRIVER`, `PARTNERSHIPS_QUARANTINE_BUCKET`,
  `PARTNERSHIPS_AWS_ACCESS_KEY_ID`, `PARTNERSHIPS_AWS_SECRET_ACCESS_KEY`,
  `PARTNERSHIPS_AWS_DEFAULT_REGION`, `PARTNERSHIPS_AWS_URL`,
  `PARTNERSHIPS_AWS_ENDPOINT`, `PARTNERSHIPS_AWS_USE_PATH_STYLE_ENDPOINT`,
  `PARTNERSHIPS_APPROVED_DRIVER`, `PARTNERSHIPS_APPROVED_BUCKET`,
  `PARTNERSHIPS_APPROVED_AWS_ACCESS_KEY_ID`,
  `PARTNERSHIPS_APPROVED_AWS_SECRET_ACCESS_KEY`,
  `PARTNERSHIPS_APPROVED_AWS_DEFAULT_REGION`,
  `PARTNERSHIPS_APPROVED_AWS_URL`, `PARTNERSHIPS_APPROVED_AWS_ENDPOINT`, and
  `PARTNERSHIPS_APPROVED_AWS_USE_PATH_STYLE_ENDPOINT`. Both partnership disks
  currently default to local storage, and the Hetzner environment example
  explicitly selects `local`. No object storage endpoint or credentials are
  provisioned or required for the local default.
- The general filesystem S3 disk uses `FILESYSTEM_DISK` and, if selected,
  `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_DEFAULT_REGION`,
  `AWS_BUCKET`, `AWS_URL`, `AWS_ENDPOINT`, and
  `AWS_USE_PATH_STYLE_ENDPOINT`. These existing AWS-named keys may target a
  compatible S3 endpoint, but no such endpoint has been selected.
- Additional internal/provider secrets, only when required by an approved
  feature: `SECURITY_API_SIGNATURE_SECRET`, `NODE_WEBHOOK_SECRET`,
  `WEBHOOK_SECRET`, and `REWARD_ENGINE_SECRET`, along with the provider
  credentials listed above. Consult the backend service examples for all
  non-secret settings; do not copy every example variable into production.
- Do not configure AWS access keys, AWS SSM parameters, SQS, DynamoDB, KMS
  signing, or wallet secrets for the Hetzner host unless a separate migration
  design explicitly requires an AWS integration.

### GitHub Actions

The existing Hetzner README proposes these values for a future protected
`Production` environment:

- Environment variables: `HETZNER_SSH_HOST`, `HETZNER_SSH_USER`,
  `HETZNER_KNOWN_HOSTS`, and `DEPLOY_PRODUCTION`.
- Environment secret: `HETZNER_SSH_PRIVATE_KEY`.
- Optional smoke-notification secret: `SLACK_WEBHOOK_URL` (not a deployment
  credential).

The current disabled Hetzner workflow references none of them and does not
build, publish, or deploy images. Do not create or upload the CI private key or
set `DEPLOY_PRODUCTION=true` yet. Before any future workflow is enabled, replace
the proposed unrestricted SSH concept with a dedicated identity constrained to
the server-side dispatcher, strict host-key verification, no port/agent
forwarding or interactive shell, a protected production environment with
required human reviewers, authorized `main` branch, verified immutable
artifacts, deployment lock, audit log, and duplicate-release rejection. Never
give CI Docker-socket access or unrestricted root SSH.

## Database protection, backup and migration strategy

The Hetzner Compose model keeps PostgreSQL private and separates API and reward
roles. The reward service uses the `reward_service` schema and a dedicated
role; existing database ACL changes require separate approval. Compose
initialization scripts only create roles on a new data volume and do not
silently replay grants into an existing database.

The repository backup implementation now creates an age-encrypted bundle with
PostgreSQL custom-format data and globals, Redis monitor/queue state, API and
reward storage, and non-secret Compose recovery configuration. It uploads via
the provider-neutral rclone interface and verifies the remote copy; the
destination and rclone credentials must be provisioned independently. Restore
drills are designed to use disposable, network-isolated PostgreSQL 16 and Redis
containers and verify ledger/account invariants. Backup/WAL systemd unit
templates and a PostgreSQL WAL configuration example are present but are not
installed or enabled. No encrypted transfer, restore, or PITR run was performed;
RPO/RTO, key escrow, remote retention, and WAL continuity are not established.

The Hetzner runtime does not require AWS. A future off-site backup destination
can use a Hetzner-compatible rclone backend; an AWS/S3-compatible destination
can remain an optional migration choice without changing the backup/application
interfaces. AWS credentials, SSM, S3, or KMS are not required by the active
Hetzner path.

Before any migration:

1. Review the exact release and every migration for locks, destructive DDL,
   backfill duration, financial-ledger effects, and forward/backward
   compatibility.
2. Verify an encrypted off-host backup exists, is checksummed, and can be
   restored into isolated disposable PostgreSQL 16 and Redis instances; record
   restore duration and financial-invariant results.
3. Freeze relevant writes if the migration requires it. Take a final approved
   recovery point and compare ledger totals, wallet balances, deposits,
   withdrawals, escrow, staking and transaction records.
4. Require a named human migration approval. Run only the migration command
   that was reviewed; do not automatically run reverse migrations.
5. Check application, reward, database, Redis and blockchain health, queue
   lag, error rates, and financial invariants before reopening any traffic.
6. If validation fails, restore the previous application image only when its
   schema compatibility is known. Restore database data only through a
   separately approved recovery procedure, then reconcile every financial
   record against independent chain/provider evidence.

## Deployment and rollback runbook (not executed)

1. **Preflight:** verify the approved commit, clean release artifact, CI tests
   and image scans, environment values, server host key, firewall policy,
   secret file ownership/modes, database health and disabled financial flags.
2. **Backup:** use the canonical encrypted bundle and verify its off-site copy;
   verify restore and financial invariants in disposable infrastructure before
   a schema change. The repository tooling has not been operationally exercised.
3. **Approval:** obtain separate approvals for deployment, database migration,
   reward-role grant changes, and any firewall/DNS/TLS operation. Do not bundle
   approvals.
4. **Deploy:** only a future approved CI workflow may request the server-side
   dispatcher. The dispatcher must validate an immutable commit/artifact and
   reject arbitrary commands. Do not grant the deployment account Docker-group
   membership.
5. **Health checks:** verify Compose service health, API `/up`, reward `/up`,
   blockchain `/health`, migration status, PostgreSQL/Redis connectivity,
   public TLS and routing, logs, disk, memory, queue state, and financial
   kill-switch state. External TLS/DNS checks require approved public routing.
6. **Rollback:** stop promotion, preserve logs and backups, and point the
   application to the prior immutable release only if schema compatibility is
   confirmed. Do not reverse migrations automatically. If data changed, use
   the approved restore-and-reconcile procedure.

## Future AWS migration playbook

Future AWS deployment should primarily replace infrastructure and adapters:
EC2/ECS or another approved compute target, private networking, ECR, managed or
self-hosted PostgreSQL/Redis, S3-compatible object storage, AWS secret delivery,
IAM/OIDC, CloudWatch/alerting, and backup controls. Keep Laravel/Node environment
contracts and standard database, cache, queue, filesystem, mail, RPC, and log
interfaces. Reuse the archived AWS design only after a fresh review; do not
assume its cost, permissions, topology or resource status is still valid.

Any cutover involving financial data must include:

- A rehearsed, encrypted database backup and restore, explicit downtime/write
  freeze, and rollback window.
- Ledger-entry and transaction-count/integrity comparisons, wallet-balance
  reconciliation, and checks for deposits, withdrawals, P2P escrow, staking,
  and in-flight jobs against independent chain/provider evidence.
- Object-storage inventory/checksum and ACL/retention validation.
- DNS TTL and cutover planning as a separately approved operation; verify TLS
  on the new origin before directing traffic.
- A no-write/dual-read rehearsal where feasible, signed-off cutover criteria,
  named decision-makers, and a tested rollback that does not assume schema
  reverse migrations.
- Post-cutover reconciliation and monitoring before resuming financial
  operations.

## Outstanding blockers and approval stages

| Stage | Exact action / affected resources | Security implications and required credentials | Recurring cost | Verification and safe rollback |
| --- | --- | --- | --- | --- |
| 1. Storage and recovery design | Validate persistent local storage or separately approve an S3-compatible object store; define encrypted off-host PostgreSQL/storage backups, retention, recovery key and RPO/RTO. Affects `backend/api-gateway/config/filesystems.php`, Hetzner environment, host storage and backup destination. | Storage access keys and a separately escrowed encryption/recovery key may be required; least-privilege bucket access only. | Likely; current provider, volume, retention and traffic are unpriced. | Verify private ACLs, encryption, checksums and isolated restore. Roll back by disabling a new disk configuration only after records are copied and reconciled; do not delete stored objects. |
| 2. CI identity and authorization | Create a dedicated CI identity/key, configure protected `Production` environment reviewers, authorized branch, host-key pinning and dispatcher request contract. Affects GitHub environment settings/secrets and later server-side authorized-key/dispatcher policy. | Requires a new private key (or short-lived SSH certificate if a trusted CA is established), public host key and named reviewers. Never reuse an operator key. | No direct infrastructure cost established; CI/artifact storage may incur usage charges. | Verify a non-deploying authentication/self-test and audit log, then prove arbitrary shell/Docker commands are rejected. Revoke the CI key and leave the workflow disabled if checks fail. Server-side/SSH changes require separate approval. |
| 3. Monitoring and resource budget | Select off-host logs, metrics, alerts, health probes and backup-failure notifications. Affects host agents/configuration and provider accounts. | Monitoring credentials must be write-only/scoped; logs must exclude secrets and sensitive financial payloads. | Yes, provider-dependent and currently unpriced. | Trigger approved synthetic checks and verify alert delivery. Disable the integration and retain local logs if it fails; do not remove existing monitoring. |
| 4. Network, DNS and TLS | Approve exact firewall ingress/egress, origin routing, DNS records and certificate method. Affects Hetzner firewall/host firewall, DNS, Caddy and possibly Vercel API origins. | Requires provider/DNS admin access and TLS issuance authority; changes can expose the origin or interrupt service. | Address, traffic or certificate-adjacent services may incur charges; exact amount unverified. | Verify private DB/Redis ports from outside, only approved public ports, certificate chain and origin routing. Roll back DNS/firewall to the recorded prior values under an approved change; do not change these during preparation. |
| 5. Production release and migration | Approve a specific immutable artifact, backup, migration plan, dispatcher activation and release window. Affects production containers, database schema/data and release pointer. | Requires protected CI identity, host secrets, database credentials and explicit migration/grant approvals. | Existing server/runtime charges continue; no new deployment cost estimated. | Run preapproved health and financial-invariant checks; roll back the app image only if schema-compatible. Data restore/reversal requires separate approval and reconciliation. |
| 6. Future AWS cutover | Independently inventory AWS resources/billing and approve an AWS target, data migration, IAM/secrets/network changes and DNS cutover. Affects AWS and Hetzner resources, databases, registry, IAM, DNS and backups. | Requires authorized read-only inventory first, then separately approved AWS administrator, database, secret and DNS credentials. | Potentially substantial; archived AWS estimates conflict and are not current. | Reconcile data and balances, verify recovery and health, then cut over with an approved rollback window. Preserve both providers' data until reconciliation and retention approval. |

**Immediate go-live blockers:** no approved off-host encrypted backup/restore
evidence; storage provider decision for partnership documents; no externally
verified CI environment/reviewer policy or restricted deploy identity; no
monitoring/alert verification; no DNS/TLS/firewall approval; no PostgreSQL
integration test evidence from a disposable PostgreSQL instance; and no approved
production release or migration. The AWS live-resource inventory and actual
AWS costs remain unverified.

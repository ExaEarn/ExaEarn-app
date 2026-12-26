# ExaEarn Hetzner Deployment Runbook

- **Status:** Preparation document only — not an authorization to deploy.
- **Primary target:** Hetzner Cloud.
- **Future target:** AWS remains optional; AWS archive and migration references are preserved.
- **Current readiness:** **NOT READY**. Deposits, withdrawals, custody signing, and deployment remain disabled.

This runbook describes a controlled deployment path and the work required before it can be used. No host, provider account, production database, key, credential, or customer data was accessed while preparing it. Do not copy example values into production or enable a dormant workflow as part of this preparation.

## 1. Architecture

```mermaid
flowchart TB
    Clients[Clients and web applications] --> DNS[Approved DNS records]
    DNS --> FW[Hetzner Cloud Firewall]
    FW -->|TCP 80/443| Caddy[Caddy: TLS and public ingress]

    subgraph VPS[Ubuntu Hetzner VPS — Docker Compose]
        Runner[exaearn-runner — proposed local Actions runner]
        Dispatcher[Root-owned deployment dispatcher]
        Runner -->|local sudo, dispatcher only| Dispatcher
        Dispatcher --> DeployScript[Approved local deployment script]

        subgraph Proxy[proxy_internal]
            Caddy --> Web[Nginx: API frontend]
            Caddy -->|websocket routes| Node[Node blockchain service]
        end

        subgraph Backend[backend_internal — not published]
            Web --> API[Laravel API]
            Web --> RewardWeb[Nginx: reward frontend]
            RewardWeb --> RewardAPI[Laravel reward API]
            API --> PG[(PostgreSQL 16)]
            RewardAPI --> PG
            API --> Redis[(Redis 7)]
            RewardAPI --> Redis
            Node --> Redis
            Queue[Queue worker] --> PG
            Queue --> Redis
            Scheduler[Scheduler] --> PG
            Scheduler --> Redis
        end

        API --> APIStore[(api_storage)]
        RewardAPI --> RewardStore[(reward_storage)]
        PG --> PGData[(postgres_data)]
        Redis --> RedisData[(redis_data / AOF)]
        Caddy --> CaddyState[(Caddy data and config)]
    end

    API -. approved RPC, mail, and egress only .-> External[External service endpoints]
    Node -. approved chain RPC endpoints .-> External
    Runner -. outbound HTTPS polling only .-> GitHub[GitHub Actions: restricted Production workflow]
    Backup[Host backup timer template: not installed] -. age-encrypted, rclone-verified bundle .-> Offsite[(Independent backup destination)]
    WAL[WAL archive uploader template: not enabled] -. encrypted WAL, after base-backup design approval .-> Offsite

    subgraph Custody[Separate custody stack — not active]
        Gateway[mTLS gateway on private address] --> Signer[Isolated signer / HSM: not provisioned]
    end
```

The diagram reflects repository configuration, not a verified live topology. Caddy is the only service that publishes host ports in the backend Compose file. PostgreSQL and Redis are private to Docker networks. The custody stack is separate; its private gateway must not be exposed publicly and is not an operational production signer.

## 2. Server and host prerequisites

### Capacity planning

The current Compose service limits total approximately **4.15 CPU** and **5,184 MiB RAM**. Use **8 vCPU and 16 GiB RAM as an initial planning baseline**, not a tested minimum or a capacity guarantee. Capacity must be validated with realistic concurrent API, queue, blockchain polling, database, and backup load tests before accepting funds.

There is no defensible fixed disk minimum in the repository. Measure the live database, WAL, uploaded documents, reward files, Redis AOF, logs, and backup retention before sizing. Include space for at least one local recovery copy if local backups remain enabled, alert well before exhaustion, and maintain at least 30% free space. Prefer separating database data and backup storage from the OS filesystem where the approved host design supports it. A named Docker volume is persistent across container replacement, but it is not an off-host backup.

### Host baseline

- Use a currently supported Ubuntu LTS release and record the exact OS, kernel, Docker Engine, and Compose plugin versions.
- Install Docker Engine and the Compose v2 plugin from a verified vendor package source; apply an approved patch cadence. Do not use an unreviewed install script.
- Install and maintain `age`, `rclone`, Python 3.12+, GNU tar/coreutils, and PostgreSQL client tooling from reviewed packages. Pin and test tool versions before installing the backup or restore systemd units.
- Use a named administrative account, SSH keys, disabled password authentication, disabled direct root SSH, and a tested recovery-console path. Do not give the CI or application identity unrestricted shell or Docker access.
- Confirm time synchronization, filesystem health, disk alerts, resource monitoring, and host reboot/recovery procedures.
- Protect Docker daemon access. Do not expose the Docker API or mount the Docker socket into an application container.
- Verify the actual host, firewall, SSH policy, DNS, disk encryption, and provider state under separate approval; repository statements do not prove live configuration.

## 3. Network, firewall, DNS, and TLS

### Inbound policy

| Port / protocol | Intended access | Notes |
|---|---|---|
| TCP 22 | Approved administrator source CIDR only | Confirm the source and recovery access before any firewall change. |
| TCP 80 | Public, if required for HTTP redirect or ACME HTTP challenge | Caddy configuration and challenge method must be verified. |
| TCP 443 | Public API/TLS ingress | Caddy is the only intended public application ingress. |
| TCP 5432, 6379, 4000, 8080, 9000 | **Do not publish** | PostgreSQL, Redis, Node, Nginx, and FastCGI remain internal. |
| TCP 8443 | **Do not publish publicly** | Reserved for the separate private mTLS custody gateway; custody is disabled. |

Default-deny inbound traffic. Allow only approved outbound DNS, time synchronization, required package/artifact sources, approved blockchain RPC endpoints, chosen mail transport, and the approved backup destination. Current Docker networking does not enforce a detailed egress allowlist; design and test one before production.

The repository firewall script contains a fixed SSH source CIDR and refuses to replace an already-active UFW policy. The README says the Hetzner cloud firewall is authoritative and UFW is inactive, but live status is unknown. **Do not run the firewall script** until the administrator source, SSH recovery path, cloud firewall, and host rules have been reviewed and separately approved.

The proposed target-host GitHub Actions runner polls GitHub over outbound HTTPS and invokes the local root-owned dispatcher through its narrow sudo rule. It does not require inbound SSH from GitHub-hosted runner addresses; keep TCP 22 restricted to the approved administrator source. The runner group must be restricted to `ExaEarn/ExaEarn-app` and only `.github/workflows/hetzner-production-deploy.yml`. This runner is not installed or verified on the live host.

### DNS and TLS

- Create only the approved API hostname records after a separate DNS change approval. Ensure A/AAAA records point to the intended origin; do not publish an unusable IPv6 record.
- Set `API_DOMAIN` and `ACME_EMAIL` to reviewed values. Caddy persists certificate state in `caddy_data`; include that volume in recovery planning.
- Confirm that the selected ACME challenge can reach the origin on the required port. If a CDN or proxy is used, verify origin TLS, forwarded headers, and `TRUSTED_PROXIES` against the real proxy hops.
- Test certificate chain, renewal, expiry alerting, redirect behavior, websocket routing, and externally visible health only after a separately approved staging environment exists.

## 4. Environment and secret inventory

The examples are templates, not deployable secrets. Do not commit credentials, place them in frontend variables, print them in logs, or copy example placeholders into production. The canonical Hetzner script expects a root-owned mode-600 backend environment file in a root-owned mode-700 directory and root-owned mode-600 secret files below `/etc/exaearn/secrets` (also mode 700). The backup path additionally requires a root-owned mode-600 rclone configuration and an age public recipient. The private age identity must remain off the production server; set `HETZNER_BACKUP_IDENTITY_FILE` only in the approved recovery-workstation process environment, pointing to an owner-only mode-600 file in an owner-only mode-700 directory. The restore drill refuses to run when `/srv/exaearn/backend.env` is present. This is file-permission protection, not a managed secret vault or proof of host-disk encryption.

| Purpose | Required settings / files | Handling |
|---|---|---|
| Laravel runtime | `APP_ENV=production`, `APP_DEBUG=false`, `APP_KEY`, `APP_URL`, `LOG_LEVEL` | Provision and escrow through an approved secret process. Never generate or expose a production key during repository preparation. |
| Public ingress | `API_DOMAIN`, `ACME_EMAIL` | Non-secret reviewed hostname and operations contact. |
| Mail | `MAIL_MAILER`, `MAIL_FROM_ADDRESS`, `MAIL_HOST`, `MAIL_PORT`, `MAIL_SCHEME`, and provider credentials as needed | Production preflight rejects placeholder/log transports. Provider, sender, delivery, bounce handling, and credential custody remain unverified. |
| Trusted proxy | `TRUSTED_PROXIES` | Explicit IP/CIDR entries for the real proxy chain; never `*` or a placeholder. |
| PostgreSQL | `DB_DATABASE`, `POSTGRES_ADMIN_USER`, `DB_USERNAME`, `DB_PASSWORD`, `DB_REWARD_USERNAME`, `REWARD_DB_PASSWORD_FILE`, `POSTGRES_ADMIN_PASSWORD_FILE` | Separate least-privilege app/reward roles; admin password is a Compose secret file. The API DB password is currently interpolated from the protected host environment. |
| Reward service | `REWARD_ENV_FILE` containing only approved reward settings, including `APP_KEY` and `NODE_SERVICE_SECRET`; separate reward DB password file | Do not put blockchain RPC credentials or unrelated backend credentials in this file. |
| Redis | `REDIS_PASSWORD` | Strong unique credential; Redis has no public port. Redis persistence does not replace database-backed financial records or backups. |
| Node/Laravel internal calls | `NODE_SERVICE_SECRET`, `NODE_CORS_ORIGINS`, internal `NODE_SERVICE_URL`, internal `LARAVEL_API_URL` | Use unique protected credentials and the Compose internal service names. Never expose the internal secret in logs. |
| Blockchain endpoints | `BASE_RPC_URL`, `ETHEREUM_RPC_URL`, `BSC_RPC_URL`, `POLYGON_RPC_URL`, `BITCOIN_RPC_URL`, `SOLANA_RPC_URL`, `XRPL_RPC_URL`, `TRON_RPC_URL`; optional network URLs and provider API keys only when approved | Select reliable approved endpoints and rate limits. No production RPC credentials were inspected or configured. |
| Safety controls | `FINANCIAL_SERVICES_ENABLED=false`, `CUSTODY_PRODUCTION_ENABLED=false`, `STAGING_WORKERS_ENABLED=false`, every `*_WITHDRAWAL_ENABLED=false`, `DEPOSIT_MONITOR_ENABLED=false` | Compose now explicitly sets all these production controls to false. Keep them disabled; the Compose stack has not been started or validated. |
| Signer | `CUSTODY_SIGNING_PROVIDER` and signer health/authorization configuration | Do not enable a signer. The current development provider is not a production signer; no HSM is provisioned. Do not set private keys, mnemonics, or signing secrets in ordinary environment variables. |
| Host deployment | `HETZNER_RELEASE_DIR`, `HETZNER_BACKEND_ENV`, `EXAEARN_DEPLOY_APPROVED`, `EXAEARN_MIGRATIONS_APPROVED`, `EXAEARN_REWARD_DB_GRANTS_APPROVED` | Host-only reviewed inputs. Approval flags are not substitutes for change records and named human approval. |
| Backup operations | `HETZNER_BACKUP_REMOTE`, `HETZNER_BACKUP_AGE_RECIPIENT`, `HETZNER_BACKUP_KEEP_DAYS`, `HETZNER_BACKUP_PRUNE_APPROVED`, `RCLONE_CONFIG=/etc/exaearn/secrets/rclone.conf`, `HETZNER_BACKUP_IDENTITY_FILE` (recovery workstation only), `EXAEARN_RESTORE_DRILL_APPROVED` | The backup script requires encryption and verified off-site transfer; it does not source shell code from the environment file. Public recipient and destination are not secrets; rclone credentials and the age identity are secrets. Never place the private identity on the production server. Pruning and restore drills require separate approval. |
| WAL/PITR preparation | `HETZNER_WAL_ARCHIVE_SOURCE`, `HETZNER_BACKUP_REMOTE`, `HETZNER_BACKUP_AGE_RECIPIENT`, `RCLONE_CONFIG` | Templates are provided only. PostgreSQL archive settings, a physical base backup, WAL continuity, remote recovery, and a successful PITR drill are not active or verified. |

### Host secret handling, rotation, and recovery

- Keep `/srv/exaearn/backend.env` root-owned mode 600 under a root-owned mode-700 `/srv/exaearn` directory. Keep `/etc/exaearn/secrets` root-owned mode 700 and each secret file root-owned mode 600. The deployment and backup scripts reject relevant permission/symlink violations; the actual host settings remain unverified.
- Keep rclone credentials in `/etc/exaearn/secrets/rclone.conf`; keep only the age public recipient and remote name in `backend.env`. Do not store an age private identity, wallet key, seed phrase, or signing secret on the application host. Provide the backup identity from separately escrowed recovery custody only during an approved isolated restore drill.
- If WAL upload is separately approved, store `/etc/exaearn/wal-archive.env` as a root-owned mode-600 file under `/etc/exaearn` mode 700. It contains only the WAL source path, destination, age recipient, and rclone config path, not credential contents.
- Linux file permissions do not encrypt disks or hide Docker environment values from host root/Docker administrators. Require approved full-disk encryption, restricted administrator access, backup-key escrow, and a documented secret-manager/recovery process before production.
- Assign an owner and review cadence for application, database, Redis, Node–Laravel, mail, and rclone credentials. Rotate one credential at a time under an approved change: update its authority and dependent services, verify health/authentication, then revoke the prior value. Database-role and Redis rotations require coordinated client updates and may interrupt service.
- Treat `APP_KEY` rotation as a data/session-impacting operation; assess encrypted Laravel values and session invalidation first. Rotate the age recipient by retaining the old recovery key until all retained backups have a verified recovery path; test new-key and retained-backup decryption before retiring any identity. Never rotate or expose signer keys through this procedure.
- No production credential, encryption identity, or wallet key was created, read, rotated, or accessed for this repository change.

Use the current templates in [`backend.env.example`](infrastructure/production/backend/backend.env.example), [`reward.env.example`](infrastructure/production/backend/reward.env.example), and the blockchain service [`environment example`](backend/services/blockchain-service/.env.example) as an inventory only. Their RPC examples and blank secret fields are not evidence of production endpoint approval.

## 5. Persistent data and service operations

| Compose volume | Contents / purpose | Current recovery status |
|---|---|---|
| `postgres_data` | PostgreSQL database, financial records, and future WAL spool | Backup bundle includes a custom database dump and role/global definitions. WAL spool configuration is example-only; no active PITR or physical base backup exists. |
| `redis_data` | Redis AOF, monitor checkpoints/events, and queue/cache state | Backup bundle captures a Redis RDB snapshot. Restoring it may replay transient jobs or stale monitor state; require chain reconciliation before opening service. |
| `api_storage` | Laravel uploaded/application files | Backup bundle includes `storage/app`; restore extraction rejects links, traversal, and unsupported archive entries. |
| `reward_storage` | Reward-service files | Included in the encrypted bundle and isolated restore extraction. |
| `api_cache`, `reward_cache` | Rebuildable application cache | Normally regenerate after restore; do not treat as authoritative data. |
| `caddy_data`, `caddy_config` | TLS certificates and Caddy state/config | Included in the age-encrypted bundle and safely extracted to temporary directories during restore drills. The drill does not restore production Compose volumes; treat certificate private keys as sensitive recovery material. |

Compose applies bounded local JSON logs, but local log rotation is not off-host retention or alerting. Configure a reviewed log/metrics pipeline that redacts authorization headers, secrets, private keys, seed phrases, and sensitive financial payloads. Queue, scheduler, and monitor execution must have independent heartbeats and alerts.

## 6. Backup and disaster-recovery strategy

### Repository implementation (not activated or exercised)

`backup.sh` requires a root-only environment file, an age public recipient, a root-only rclone configuration, and an off-site rclone remote. It creates a private temporary bundle with a PostgreSQL custom dump, PostgreSQL globals without role passwords, Redis RDB state, API/reward storage archives, Caddy data/config archives, and non-secret Compose/proxy/PostgreSQL recovery configuration. Caddy archives can contain TLS private keys and are protected only by the outer age encryption and temporary directory/file permissions; keep the private age identity off the application host. It checks every bundle member, encrypts the bundle with age, computes a SHA-256 sidecar, uploads both with immutable semantics, and verifies the remote copies by download comparison. Local retention pruning is approval-gated; remote deletion/retention is intentionally controlled by the destination's separately approved policy. The temporary plaintext bundle is removed on exit. No `.env` file, rclone config, application secret, or private age identity is placed in the bundle.

The Redis snapshot is included because monitor checkpoints and pending deliveries are persistent there. It also contains queues/cache/session data; after recovery, reconcile deposits and queues before any service is exposed. Database ledger invariants are not inferred from Redis.

Database, Redis, and API/reward/Caddy volume snapshots are captured separately. The `docker cp` archives are not atomic and the application continues running during backup; they may not match the database snapshot under concurrent writes. Before relying on the bundle for production recovery, approve and test a filesystem snapshot or controlled write-quiescence procedure, then verify file/database relationships during restore. The current script does not pause services.

`restore-drill.sh` decrypts and checksum-validates a bundle, rejects unexpected bundle entries, safely extracts API, reward, Caddy data, and Caddy config archives, then restores PostgreSQL globals and the dump into an ephemeral, `--network none` PostgreSQL 16 container. It loads the Redis snapshot into a separate disposable Redis container and runs `financial-invariants.sql` to assert double-entry balance, transaction references, nonnegative user balances, account projection consistency, and reservation bounds. It does not access or repopulate the production Compose database or volumes. This script was not run: Docker, age, and rclone were unavailable locally.

The repository includes daily backup and per-minute WAL systemd unit/timer templates. They are **not installed or enabled**. The backup script and off-site transfer have not been tested with a real destination, and no alerting/backup-age monitoring is implemented.

### WAL/PITR preparation and recovery design

`postgresql-pitr.conf.example` and `wal-archive-upload.sh` are preparation only. The Compose PostgreSQL configuration does not enable `archive_mode`, does not currently have a physical base-backup workflow, and does not provide a tested decrypt/restore path for off-site WAL. Enabling the sample archive settings before provisioning an isolated base-backup, upload timer, key recovery, retention, disk alerts, and a full restore drill could fill the database volume or create an unusable recovery chain. **Do not copy the snippet into production until those gates are approved and the full process has passed in disposable infrastructure.**

### Target service objectives (not established)

1. Define business-approved recovery objectives. Proposed starting targets are **RPO ≤ 5 minutes** and **RTO ≤ 4 hours**; these are design goals, not current capabilities or guarantees.
2. Before enabling PITR, add a physical PostgreSQL base-backup procedure, configure WAL archiving, encrypt and replicate every archive, and rehearse timeline/reorganization recovery using the exact PostgreSQL major version.
3. Keep age recovery keys outside the application host and backup destination, with documented two-person access, escrow, rotation, and loss recovery. The server stores only the public recipient and rclone credentials.
4. Install the systemd timers only after change approval, then alert independently on backup failures, age/size anomalies, remote verification, missing WAL, disk pressure, and restore-test results.
5. Conduct monthly isolated restore drills and pre-migration rehearsals. Verify ledger, wallet balances, deposit identities, pending monitor events/checkpoints, reward schema, storage checksums, and representative application reads. Finance must sign off before any recovered service is opened.
6. Preserve an immutable recovery point before migrations. Prefer backward-compatible expand/migrate/contract changes. Never treat a prior image or Compose symlink as a database rollback.

No encrypted transfer, timer, restore drill, financial reconciliation, or PITR operation was executed during this remediation.

## 7. Deployment sequence (approval-gated; do not execute now)

The only candidate path is [`infrastructure/production/hetzner/deploy.sh`](infrastructure/production/hetzner/deploy.sh), after the blockers in the readiness report are resolved and a separate production change is approved. The legacy [`backend/deploy.sh`](infrastructure/production/backend/deploy.sh) now only validates the release path and delegates to the canonical deployer; it contains no build, migration, or service-start commands. The GitHub workflow is manually dispatched and approval-gated. The target-host runner group, runner service, and installed dispatcher/sudoers state must be verified before the local-runner workflow is enabled.

1. **Resolve readiness blockers:** activate and prove encrypted off-site backups and PITR/restore, run PG16 integration, scan build artifacts, establish image provenance, configure monitoring/alerts, mail, proxy, host, and DNS.
2. **Approve a specific release:** identify the reviewed source commit and immutable image digests, migration set, release window, operator, rollback owner, and financial control owner. Image digests are now pinned in Compose/Dockerfiles, but the current deployer still builds images on the host; do not treat that as a reviewed immutable-artifact pipeline.
3. **Run host preflight under separate approval:** confirm the restricted runner group and unprivileged runner service, OS/Docker versions, SSH recovery, firewall, capacity/free disk, time, DNS/TLS plan, root-owned secret permissions, rclone/age configuration, image provenance, and explicit false financial flags. The runner should invoke the root-owned dispatcher locally; do not open inbound SSH to GitHub runner ranges. Validate Compose configuration without starting containers. Never use live credentials in local validation.
4. **Review database changes:** inspect migration SQL and data-volume state, verify historical deposit identity reconciliation, test on disposable PostgreSQL 16, confirm grants and backward compatibility, and obtain a distinct written migration/grant approval.
5. **Create and verify recovery points:** use the canonical backup script to create the encrypted database/globals/Redis/storage/config bundle and verify off-site copies; test restore in isolated disposable infrastructure. Do not treat the repository templates as proof that backups or PITR work.
6. **Deploy only the approved artifact:** after all gates pass, use the canonical script and its distinct deployment, migration, and reward-grant approvals. The current script runs PostgreSQL/reward preflight, backs up locally, applies migrations/grants, starts the Compose services, and checks selected health endpoints. Do not run either deployment script in this preparation phase.
7. **Verify service health:** check PostgreSQL and Redis readiness, API and reward application health, migration status, Node service health, queue/scheduler heartbeat, Caddy/TLS, disk, memory, logs, backup freshness, and external alert receipt. Use synthetic non-financial checks only. Keep custody, deposit monitoring, deposits, withdrawals, and financial mutations disabled.
8. **Record and observe:** preserve release/image digests, migration result, health evidence, approvals, and recovery-point identifiers. Observe the agreed stabilization period with alerts active before considering any separate financial-operations review.

### Rollback principles

- Keep the prior immutable application artifact and its configuration. Revert application containers only when the old application is compatible with the migrated schema.
- The canonical script has no automatic database rollback. Do not run destructive/down migrations as a reflex.
- For an incompatible schema or corrupted data, stop promotion and follow a separately approved restore/reconciliation plan using a known recovery point. Restoring database state can lose valid transactions; require Finance review and ledger reconciliation.
- A `current` symlink switch does not roll back running containers or database state. Document and rehearse the exact container-version rollback before production approval.
- Do not re-enable deposits or withdrawals as part of a rollback test.

## 8. Monitoring and operational readiness

Before any controlled release, configure independent alerts for:

- host availability, CPU/RAM, disk/inode pressure, Docker/container restarts, and PostgreSQL volume growth;
- PostgreSQL/Redis health, connection saturation, WAL archive gaps, Redis AOF errors, queue depth/age, and scheduler heartbeat;
- API/reward 5xx rates, Caddy certificate expiry, external TLS/health probes, and internal Node–Laravel authentication failures;
- backup age, encryption/transfer failures, restore-drill results, and financial ledger/reconciliation invariants;
- signer/custody readiness remaining disabled or degraded. Alert on any unexpected state change; do not auto-enable custody.

The existing `monitor.sh` performs local status/health/resource checks only. It does not establish an external monitoring or paging system. No alert destination, on-call rotation, log retention, or service-level objectives were verified.

## 9. AWS portability

- Active Hetzner Compose uses ordinary containers, PostgreSQL, Redis, environment-driven service URLs, and local persistent volumes. It does not require AWS for normal application startup.
- The backup tooling uses age encryption and rclone remote configuration rather than AWS SDK/CLI services. Select a Hetzner-compatible destination for the primary deployment; a future AWS/S3 endpoint can be configured independently without adding an AWS runtime dependency.
- Laravel has a filesystem abstraction with local storage as the current default; optional S3-compatible storage retains AWS-named compatibility variables. Changing object storage requires a separately approved migration, ACL, encryption, and recovery plan.
- AWS KMS remains an optional signing adapter. It is not a supported production signer for every chain and is not required for Hetzner runtime. Keep signing disabled until an isolated HSM-backed provider and per-network compatibility are independently validated.
- Hetzner-specific paths, host firewall scripts, and release orchestration remain in the infrastructure layer. Keep provider-specific deployment and secret delivery outside application business logic.
- Existing AWS workflow/configuration and archive references remain preserved. A future AWS move requires a separate data/secret/network/storage/identity design, compatibility tests, cost review, backup validation, financial reconciliation, and approved DNS cutover.

## 10. Explicit blockers and manual approvals

### Blockers before controlled staging

- Docker/Compose validation and image builds on the selected clean Ubuntu LTS host.
- PostgreSQL 16 migration, concurrency, grant, and restore tests on disposable infrastructure.
- Build-context exclusions are added; Docker image builds and secret-layer scans remain outstanding.
- Pinned base/service image digests are added; immutable CI artifact promotion and provenance remain outstanding.
- Health-check/dependency recovery tests and external monitoring/alerting.
- Canonical deployment entry point and symlink/traversal-resistant release validation are implemented; filesystem/deployment execution and rollback rehearsal remain outstanding.
- Production mail transport and accurate trusted-proxy values.

### Blockers before production review

- No HSM-backed production signer or verified per-network signing adapters; withdrawals remain disabled.
- Backup bundle and off-site verification tooling exist, but real encrypted transfer, timer activation, base backup/WAL/PITR, restore drill, approved RPO/RTO, and financial reconciliation remain unverified.
- Historical deposit-identity reconciliation and approved production migration plan.
- Verified host SSH/firewall/DNS/TLS/storage/network state, operational monitoring, backup alerts, on-call ownership, and resource/load testing.
- Independent security review and separate approval for any custody, deposit-monitor, deposit, or withdrawal activation.

### Actions requiring separate human approval

- Live read-only inspection of Hetzner/AWS accounts, host, DNS, firewall, TLS, or costs.
- Provisioning/rotating any secret, mail credential, backup credential, signer/HSM, or encryption recovery key; installing backup/WAL systemd units or changing PostgreSQL WAL settings.
- Purchasing VPS/storage/monitoring resources or changing network/firewall/DNS/SSH policy.
- Enabling the dormant deployment workflow or dispatcher, executing either deployment script, building/publishing production images, or changing the release pointer.
- Running production database migrations, grant changes, backup pruning, restore drills against production services, or data restoration.
- Provisioning an HSM, generating/importing/moving wallet keys, enabling signing/custody, or enabling deposits/withdrawals.

**No such action was taken to prepare this runbook.**

## 11. Phase 7 local verification record (2026-12-23)

### Environment observed

- Windows host; Python 3.14.3 and PyYAML are present. The focused tests use Python's built-in `unittest`; `pytest`, `psycopg`, `psycopg2`, and the Docker Python package are absent.
- Docker CLI/Desktop and Compose v2 are absent. `Get-Command docker` found no command, and the standard Docker Desktop executable/service were not present.
- `wsl.exe` is present, but `wsl --status` exited 50 and `wsl -l -q` exited 1; there is no installed WSL distribution. Git for Windows Bash is not Linux.
- Available PostgreSQL client/server command resolution reports version 18.3; no PostgreSQL 16 runtime was found in the standard install path. This was not an exhaustive filesystem search.
- `age`, `rclone`, MinIO (`minio`/`mc`) are not installed.
- No dependencies were installed and no PostgreSQL server or container was started.

### Verification record

| Category | Status |
|---|---|
| Implemented in repository | Backup/restore scripts, financial invariant SQL, path validation, Compose definitions, image/build-context controls, and disabled financial-service flags are present. |
| Locally tested | Focused Python suite: **25 tests run, 23 passed, 2 skipped**. YAML was statically parsed and service dependency/volume/network/healthcheck declarations inspected. Relevant scripts passed `bash -n` under Git Bash. |
| Not runtime-tested | PostgreSQL 16 migrations/concurrency/restore, Docker Compose config/build/health, image-layer secret scan, age encryption/decryption, backup restore, MinIO transfer, WAL/PITR, and Linux symlink/path tests. |
| Externally verified | **None.** No Hetzner, AWS, or other provider account was accessed. |
| Production-approved | **None.** No production changes or approvals occurred. |

Two static Compose observations require follow-up: `scheduler` and `caddy` have no configured Compose healthcheck. Other inspected services declare healthchecks, and dependency entries use `service_healthy`; those checks and dependency behavior were not exercised in containers.

The Windows path regression test validated non-symlink cases before attempting symlink creation, then skipped with WinError 1314. Treat Linux symlink-escape and nested-symlink validation as **unverified**, not passed.

### Prerequisites for a future disposable local lab

Do not install these prerequisites as part of this runbook review. With separate operator approval, one Windows route is:

1. From an administrator PowerShell, install WSL and Ubuntu, then restart if requested:

   ```powershell
   wsl --install --distribution Ubuntu-24.04
   wsl --list --verbose
   ```

   Confirm the Ubuntu distribution uses WSL version 2. Run Linux-specific path tests inside that distribution, not Git Bash.

2. Install Docker Desktop from Docker's official distribution channel, or with the approved Windows Package Manager source:

   ```powershell
   winget install --exact --id Docker.DockerDesktop
   ```

   Start it manually, enable integration for the Ubuntu WSL distribution, and verify:

   ```powershell
   docker version
   docker compose version
   ```

   Do not run `docker compose up` on the production Compose files. Use a copied, explicitly isolated test configuration with loopback-only ports, financial features disabled, and no external RPC or mail settings.

3. In the Ubuntu test distribution, install only reviewed package versions and verify their versions before use:

   ```bash
   sudo apt-get update
   sudo apt-get install age rclone postgresql-client-16 python3-yaml
   age --version
   rclone version
   psql --version
   ```

   Use a disposable PostgreSQL 16 instance bound only to loopback and an `exaearn_test_` database. Never reuse `.env`, provider credentials, customer data, or production backup keys. Use a local MinIO test instance with newly generated test-only credentials for S3-compatible exercises; do not configure a real provider account.

4. Run Linux path tests only after a real WSL2 Linux environment exists. Test valid roots, traversal, missing paths, a symlink escaping the release root, a nested symlink in the Compose path, and invalid Compose/release directories.

These are setup instructions only; none of the commands above was executed during Phase 7. After prerequisites are available, repeat the complete Phase 7 matrix from the readiness report and retain logs from the disposable environment.

**Current verdict remains NOT READY.** Local unit tests and static YAML checks do not establish PostgreSQL 16 compatibility, container behavior, restore correctness, PITR, or production approval.

## 12. Healthcheck follow-up (2026-12-23)

The backend Compose healthchecks were corrected in the repository:

- API and reward API probe the local PHP-FPM TCP listener on port 9000. Their paired Nginx `/up` healthchecks remain the application-level HTTP checks.
- Scheduler checks that PID 1 is running `schedule:work`; this is process liveness only, not a scheduler-progress heartbeat.
- Caddy probes its loopback admin API instead of only validating the Caddyfile.
- PHP dollar signs are escaped in Compose so interpolation passes the intended PHP variables through.

The regression test `python -B -m unittest -v scripts.tests.test_hetzner_production_security_config.HetznerProductionSecurityConfigTest.test_runtime_healthchecks_probe_the_service_not_just_configuration` passed, and PyYAML parsed both Compose files with the new probes. The full focused suite ran **26 tests: 24 passed, 2 skipped**. The Windows symlink test and the optional PostgreSQL test were skipped; neither is an operational pass.

Docker was unavailable, so no healthcheck was run inside the pinned images. Before depending on these health states, verify the PHP-FPM listener behavior, `/proc/1/cmdline` access, BusyBox `wget` presence in the Caddy image, Caddy admin API response, and all Compose `service_healthy` startup sequences in the isolated Linux lab described above. Add an independent scheduler heartbeat and alert if scheduled work stalls.

The 100-worker customer-deposit and custody-deposit PostgreSQL tests already exist, but have not been executed against PostgreSQL 16. The exact local prerequisites are still missing; do not treat source-level test coverage or PostgreSQL 18 results as PostgreSQL 16 evidence. Backup encryption/transfer, restore, WAL/PITR, vulnerability scanning, SBOM/provenance, and Linux symlink checks remain unverified. Financial operations and production deployment remain disabled.

## 13. Backup bundle coverage follow-up

The encrypted bundle now includes `caddy_data` and `caddy_config` in addition to PostgreSQL, Redis, API, and reward state. Caddy archives may include TLS private keys: treat the encrypted bundle as sensitive key material, keep age decryption identities off the application host, and protect any temporary plaintext during backup/restore. The restore drill safely extracts all four file-state archives into temporary directories and does not restore production Compose volumes.

Local regression evidence: `python -B -m unittest -v scripts.tests.test_hetzner_restore_archive` passed 13 tests; `python scripts/tests/test_hetzner_production_security_config.py` passed 7 tests. The broader focused suite passed 25 of 27 tests; the Windows symlink test and the PostgreSQL preflight test were skipped because Windows symlink privileges and a disposable PostgreSQL environment were unavailable. Git Bash `bash -n` passed for `backup.sh`, `restore-drill.sh`, and `wal-archive-upload.sh`; PyYAML parsed backend and custody Compose configuration. `pytest` was unavailable, so tests were executed with the standard-library `unittest` runner without installing packages.

These are static and unit-test results, not an actual backup/restore drill. Docker, PostgreSQL 16, age, rclone, MinIO, and Linux remain unavailable. Encryption/decryption, off-site transfer, actual restore, financial invariants after PostgreSQL 16 restoration, atomic file/database snapshots, WAL/PITR, and Linux symlink behavior are still unverified. Do not rely on this backup workflow for production recovery until the full isolated verification matrix passes.

## 14. Local Compose/PostgreSQL recheck (2026-12-23)

Docker Compose CLI 5.8.1 is installed, but the Docker CLI/Engine is unavailable. Backend and custody Compose configuration parsing passed with inert process-local values and temporary placeholder secret files; no service or container was started. Parsing caught a duplicate `DEPOSIT_MONITOR_ENABLED` key in the blockchain service. The duplicate was removed, the one production setting remains explicitly `"false"`, and a regression assertion checks uniqueness.

The readiness report records Laravel concurrency and deposit-integrity tests against disposable PostgreSQL 18.3 database `exaearn_test_security`; those reported tests were not rerun during this Compose check. PostgreSQL 16 compatibility remains unverified. This check also found `127.0.0.1:5432` accepting connections, but its read-only `postgres`-role version query was not authenticated (`fe_sendauth: no password supplied`). No credentials were read or supplied and no SQL changes were made. The current process lacks the `EXAEARN_TEST_PG*` variables required by the isolated PostgreSQL preflight tests.

The Docker/config unittest group passed 25 of 26 tests; the Windows symlink test skipped (WinError 1314). Compose parsing is not a Docker build or runtime test. Image builds, container health, vulnerability scanning, SBOM/provenance, PostgreSQL 16 migrations/concurrency/restore, encryption, off-site backup, PITR, and Linux symlink verification remain outstanding.

Docker Desktop/WSL installation was explicitly approved, but this session is not elevated (`ADMIN=False`) and no WSL distribution is installed. Do not attempt installation from this non-administrator session. Manual prerequisite in an elevated PowerShell session:

```powershell
wsl --install --distribution Ubuntu-24.04
winget install --exact --id Docker.DockerDesktop --accept-source-agreements --accept-package-agreements
```

Complete any requested Windows restart, then enable Docker Desktop's WSL integration for Ubuntu and verify `docker version` and `docker compose version`. Keep the backend Compose deployment disabled; use a separate isolated test configuration before building or starting services. **Do not deploy; overall status remains NOT READY.**

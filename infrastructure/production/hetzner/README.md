# ExaEarn Hetzner Production

Hetzner is the intended production provider. The AWS production deployment
workflow and its infrastructure templates are preserved under
`infrastructure/archive/aws/`; they are not active deployment paths. AWS
account resources and current charges have not been independently verified.

## Host and service topology

- Server: `exaearn-mainnet-01`, `77.42.13.113`, Ubuntu 26.04.1, x86_64.
- The production Compose project name is fixed as `exaearn-production` so named
  volumes remain stable across immutable releases.
- Caddy is the only service publishing host ports 80/443. PostgreSQL and Redis
  have no published ports and use the internal Docker network.
- `/api/rates` is routed internally to the reward service. The reward service
  uses the API gateway's `users` and Sanctum token tables; its duplicate identity
  migrations are skipped in shared-identity mode. Its migration ledger and
  service tables use the `reward_service` schema.
- The Postgres initializer creates separate non-superuser API and reward
  roles only when PostgreSQL initializes a new data volume. The reward role
  owns `reward_service`; a separate grant script gives it only the access
  needed to read shared users/tokens, update token last-use time, and satisfy
  foreign keys. Duplicate reward authentication routes are blocked when
  shared identity is enabled. Existing volumes require a separately approved
  role/grant review; initialization scripts are not replayed automatically.
- The API, reward service, queue, scheduler, and blockchain runtime retain
  `FINANCIAL_SERVICES_ENABLED=false` and custody/withdrawal flags disabled.
  The only public reward-service route is the rate API; admin pricing and the
  service's duplicate authentication endpoints are not reverse-proxied.

## Host-local configuration

Create `/srv/exaearn/backend.env` from
`infrastructure/production/backend/backend.env.example`, set ownership to
`root:root`, and mode `600`. The file contains application configuration and
the application database/Redis credentials; never commit or print its values.
The host environment must itself be under `/srv/exaearn`, root-owned mode 600
with a root-owned mode-700 parent directory.

Create the PostgreSQL administrator password file at the path specified by
`POSTGRES_ADMIN_PASSWORD_FILE` and the reward database password file at
`REWARD_DB_PASSWORD_FILE`. Both must be root-owned mode-600 files under
`/etc/exaearn/secrets`, whose mode must be 700. The administrator password is
mounted only into PostgreSQL. The reward password is read by deployment
helpers without printing it and passed only to PostgreSQL initialization and
the reward API; do not put it in `backend.env`. Do not put custody signing
keys or placeholders in the configuration; custody is intentionally disabled.
The rclone configuration belongs at `/etc/exaearn/secrets/rclone.conf` with
root ownership and mode 600. The age recipient in `backend.env` is public;
the corresponding private identity must be held separately and escrowed
off-host. Never copy that identity to the application host for ordinary
operation.

Required application values are `APP_KEY` and `APP_URL`. Required Compose
values are `DB_DATABASE`, `DB_USERNAME`, `DB_PASSWORD`, `DB_REWARD_USERNAME`,
`REWARD_DB_PASSWORD_FILE`, `REDIS_PASSWORD`,
`NODE_SERVICE_SECRET`, `NODE_CORS_ORIGINS`, `BASE_RPC_URL`,
`ETHEREUM_RPC_URL`, `BSC_RPC_URL`, `POLYGON_RPC_URL`, `BITCOIN_RPC_URL`,
`SOLANA_RPC_URL`, `XRPL_RPC_URL`, `TRON_RPC_URL`, `API_DOMAIN`, and
`ACME_EMAIL`. Mail delivery requires an explicitly approved
`MAIL_MAILER`, `MAIL_FROM_ADDRESS`, and `TRUSTED_PROXIES`; SMTP additionally
requires `MAIL_HOST` and `MAIL_PORT`. The deploy preflight rejects log/array
mail transports, example sender addresses, wildcard/placeholder proxies, and
invalid proxy IP/CIDR entries. Populate only the actual proxy hops; a broad or
unverified trust range can let clients spoof forwarded IP/protocol headers.
`POSTGRES_ADMIN_PASSWORD_FILE` is also required; it is a
root-only filesystem path to the PostgreSQL administrator password, not the
password itself. `DB_REWARD_PASSWORD` is loaded from
`REWARD_DB_PASSWORD_FILE` by deployment helpers and must not be added to the
shared env file. `POSTGRES_ADMIN_USER` defaults to `exaearn_admin`.
`BACKEND_ENV_FILE` defaults to `backend.env` when Compose is run directly; the
deployment script supplies `/srv/exaearn/backend.env`. Compose derives
`POSTGRES_DB` from `DB_DATABASE` and `POSTGRES_USER` from
`POSTGRES_ADMIN_USER`; do not set those derived names separately.

Optional Compose values are `ARBITRUM_RPC_URL`, `TON_RPC_URL`,
`ETH_RPC_BACKUP`, `ETH_WSS_BACKUP`, `BNB_RPC_BACKUP`, `BNB_WSS_BACKUP`,
`BASE_RPC_BACKUP`, `BASE_WSS_BACKUP`, `POLYGON_RPC_BACKUP`,
`POLYGON_WSS_BACKUP`, `ARBITRUM_RPC_BACKUP`, `ARBITRUM_WSS_BACKUP`,
`SOL_RPC_BACKUP`, `XRP_RPC_BACKUP_URL`, `XRP_RPC_BACKUP_WSS_URL`,
`TON_RPC_BACKUP_API_KEY`, `ALCHEMY_API_KEY`, `HELIUS_API_KEY`,
`DATA_WALLET_API_KEY`, and `TRON_API_KEY`. Supply these only when the
corresponding integration is intentionally used. `BLOCKCHAIN_RPC_URL` remains
in the template for application compatibility but is not a required Compose
interpolation value. The template also records runtime defaults and explicit
disabled financial/custody flags. Production Compose explicitly sets
`DEPOSIT_MONITOR_ENABLED=false`; do not override it. Do not add custody signing
keys; custody, deposits, and withdrawals remain disabled.

Never put secret values in GitHub workflow logs, source control, or chat. The
GitHub environment needs `HETZNER_SSH_HOST`, `HETZNER_SSH_USER`,
`HETZNER_SSH_PRIVATE_KEY`, and `HETZNER_KNOWN_HOSTS`, plus the repository
variable `DEPLOY_PRODUCTION=true`. Use a separate deployment key; do not reuse
the operator's private key. The `Production` environment must require human
review.

## Deployment and approval gates

The checked-in Hetzner production workflow is deliberately disabled and
contains no SSH credentials or privileged deployment steps. A future workflow
must not be enabled until the exact commit, migration plan, environment,
database state, credentials, reviewer policy, and rollback compatibility have
been reviewed.

The canonical Hetzner deploy script validates the release path, builds pinned
image inputs, starts only PostgreSQL/Redis, creates and verifies the encrypted
off-site backup bundle before migrations, checks reward-role privileges, schema ownership,
and password authentication before migrations, applies API migrations, grants
the role only its shared identity permissions, and then applies reward
migrations after the approval gate. It then starts application services and
checks internal HTTP, migration connectivity, and blockchain health. On an
existing data volume, deployment fails closed if the dedicated reward role has
not been separately provisioned. The role preflight also rejects database
ownership, ownership outside `reward_service`, unexpected schema/table
privileges, and host authentication that accepts an invalid password.

The grant script changes database ACLs even on an existing data volume.
Deployment therefore requires the separate
`EXAEARN_REWARD_DB_GRANTS_APPROVED=YES` gate in addition to the deployment and
migration approval gates. Review the existing role/grants and approve this
specific ACL operation before setting it. The disabled CI workflow does not
set any of these gates.

The PostgreSQL role-preflight integration tests are opt-in and destructive to
the `reward_service` schema in their test database. Run them only against a
disposable loopback PostgreSQL database whose name begins `exaearn_test_`;
they require `EXAEARN_TEST_PGHOST`, `EXAEARN_TEST_PGPORT`,
`EXAEARN_TEST_PGDATABASE`, `EXAEARN_TEST_PGUSER`, and
`EXAEARN_TEST_PGPASSWORD`. The test guard rejects non-loopback hosts and other
database-name prefixes. Never point these tests at a production database.

`backup.sh` bundles a PostgreSQL custom dump and globals (role passwords
excluded), Redis state, API and reward storage, Caddy data/config, and non-secret
recovery configuration. Caddy state can contain TLS private keys; the entire
bundle is age-encrypted, and the private age identity must remain off the
application host. It computes a SHA-256 sidecar,
uploads via rclone, and compares the remote files. The host requires
`HETZNER_BACKUP_REMOTE`, `HETZNER_BACKUP_AGE_RECIPIENT`, and the protected
rclone config. Do not place the private age identity on the application host.
Local pruning is disabled unless `HETZNER_BACKUP_PRUNE_APPROVED=YES`; remote
retention/deletion must be configured separately at the destination.

`restore-drill.sh` requires explicit approval and a recovery identity. It checks
the encrypted bundle and its checksum, rejects unexpected archive members,
and restores into disposable PostgreSQL 16 and Redis containers using
`--network none`, not the production Compose database. It runs financial
invariant SQL and safely extracts the API, reward, and Caddy state archives
into temporary directories; it does not repopulate production volumes.
Storage extraction requires Python 3.12 or newer and rejects
traversal, links, sparse files, and special files. No Docker-based restore,
age encryption, or rclone transfer was run in this repository exercise.

Daily-backup and per-minute WAL systemd unit/timer templates are provided but
not installed or enabled. WAL archive settings are example-only; no physical
base-backup/PITR recovery chain has been tested. Do not activate the WAL
settings or timers until a disposable full PITR and key-recovery drill passes.

The application production-config validator additionally requires an approved
mail transport and sender address and validates every trusted proxy as an IP
address or CIDR. Keep the `.env.example` development `log` mail default and
blank proxy setting out of production. SMTP relay and exact proxy-hop values
must be approved and tested through the real proxy chain before deployment.

The deploy and monitor scripts check the API and reward service through their
internal Nginx routes, verify migration connectivity, and check the blockchain
health endpoint. They do not prove public TLS or DNS. The current Caddyfile
uses standard ACME validation; obtaining a publicly trusted certificate before
the DNS record reaches this origin requires an approved DNS-01 challenge
record or another approved certificate method. Do not change DNS or issue a
challenge record without separate approval.

There is no automatic database rollback. Keep the prior immutable release and
require reviewed backward-compatible migrations before deploying; restore
production data only under a separately approved recovery procedure.

## Host firewall and SSH

The existing Hetzner cloud firewall is authoritative for inbound access. UFW
is currently inactive. Do not run `host-firewall.sh` as part of deployment:
it can change the host firewall and its fixed SSH CIDR/ICMP behavior must be
reviewed against the live cloud policy first.

The non-root `exaearn-deploy` account exists and is not a Docker-group member.
Its only sudo permission is the root-owned dispatcher self-test; it cannot
deploy. The workflow currently has an unconditional false job guard and has
no SSH secrets or privileged commands. Any future CI identity must use strict
verified `known_hosts`; host-key checking must never be bypassed.

The initial `/usr/local/sbin/exaearn-deploy` dispatcher is intentionally
dormant: its only permitted sudo invocation is `--self-test`, and it rejects
deployment requests. The former AWS production workflow is archived and no longer resides in the
active GitHub Actions workflow directory. Enabling a Hetzner
release operation requires a separate review
and approval after the workflow and dispatcher implement immutable-commit
validation and migration approval gates.

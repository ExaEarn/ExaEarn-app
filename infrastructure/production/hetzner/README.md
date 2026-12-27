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

Never put secret values in workflow logs, source control, or chat. The
`Production` environment requires `DEPLOY_PRODUCTION=true`,
`HETZNER_SSH_KEY_FINGERPRINT`, and required human reviewers. The deployment
job targets the organization runner group `exaearn-production-deploy` and the
`exaearn-production` label. That group must be restricted to the
`ExaEarn/ExaEarn-app` repository and only
`.github/workflows/hetzner-production-deploy.yml`.

The workflow runs locally on the Hetzner host as the unprivileged
`exaearn-runner` account. It does not use SSH to connect to itself and does not
map the SSH private-key or passphrase secrets into the job. The public
`HETZNER_SSH_KEY_FINGERPRINT` variable is compared locally with the deployment
account's `authorized_keys` by the root-owned dispatcher. `HETZNER_SSH_HOST`,
`HETZNER_SSH_USER`, `HETZNER_KNOWN_HOSTS`, and the legacy SSH key secrets are
not consumed by this workflow; retain or remove them only after auditing other
consumers. The host's separate administrator SSH policy remains unchanged.

## Deployment and approval gates

The checked-in Hetzner workflow supports a non-deploying `preflight` operation
and a separate manual `deploy` operation for a full commit SHA already merged
into `main`. Both require the GitHub `Production` environment with human
reviewers. Deployment additionally requires a separate `confirm_deploy` input
and explicit migration and reward-database-grant approvals. It checks out the
selected immutable revision with a read-only job token, verifies it is
reachable from `origin/main`, then invokes the root-owned dispatcher locally
through non-interactive sudo. The checkout does not persist its token.

The dispatcher validates the release against the public repository's current
`main`, prevents concurrent runs, refuses unsafe release paths, and invokes
the canonical deployment script with fixed paths. The local preflight checks
the deployment key fingerprint in `exaearn-deploy`'s `authorized_keys`, then
validates the runner account, dispatcher, sudoers policy, directories, and
Docker. No SSH private key, passphrase, Hetzner API token, or long-lived GitHub
API token is provided to the runner.

### Production runner setup

The target-host runner is a persistent production code-execution service, not a
sandbox. Do not install or enable it until an organization administrator has
created the `exaearn-production-deploy` runner group and restricted it to only
the `ExaEarn/ExaEarn-app` repository and
`.github/workflows/hetzner-production-deploy.yml`. Attach only the target host's
runner to that group with the `exaearn-production` label. A label alone is not
an access restriction. If workflow-level runner-group restrictions are
unavailable, do not use this target-host runner design.

Run the runner service as a dedicated `exaearn-runner` account with a
non-symlink home directory owned by that account and mode `0700`. The account
must not belong to `docker` or `sudo`, must not have SSH keys or access to
`exaearn-deploy`'s home, and must have only the dispatcher sudo rule shown in
`exaearn-deploy.sudoers`. Do not expose the Docker socket to the runner.
Provision the runner using a short-lived registration token; never store that
token in the repository or workflow. Keep the runner available only to the
protected production workflow, keep its workspace clean between jobs, and
patch the runner software under a controlled host-maintenance process.
Pin workflow actions to reviewed immutable commit SHAs.
Before installing the sudoers policy, create `exaearn-runner` as a dedicated
system account with a mode-`0700` home, its own primary group, no Docker or sudo
group membership, and no SSH authorized key. Install and register the runner
service as that account, not as root.

The workflow group restriction, runner registration, account, service, and
sudoers installation are host/organization settings; they are not configured
by this repository. Do not merge or dispatch this workflow until those
settings are independently verified. The runner initiates outbound HTTPS
connections to GitHub; it requires no new inbound firewall rule and does not
need SSH port 22 opened to GitHub runner ranges.

The workflow and host dispatcher are a matched change. Before the workflow can
run, a host administrator must create the runner account and install the
checked-in dispatcher as
`/usr/local/sbin/exaearn-deploy` (root-owned, mode 0755), validate and install
the updated sudoers policy with `visudo`, and ensure `/srv/exaearn/releases`
exists, is root-owned, and is not group/other-writable. The `exaearn-deploy`
account must retain its constrained deployment key, must not be in the Docker
group, and must retain only its dispatcher sudo permission. The
`exaearn-runner` account must have only the dispatcher sudo permission and no
SSH key. Until this one-time host bootstrap is completed, deployment attempts
must fail closed.
On the server, from a reviewed checkout already present on the host, install
the dispatcher and sudoers policy with the following commands, adapting only
the checkout path:

```sh
sudo install -o root -g root -m 0755 \
  /path/to/checkout/infrastructure/production/hetzner/exaearn-deploy \
  /usr/local/sbin/exaearn-deploy
sudo install -d -o root -g root -m 0700 /srv/exaearn
sudo install -d -o root -g root -m 0755 /srv/exaearn/releases
sudo visudo -cf \
  /path/to/checkout/infrastructure/production/hetzner/exaearn-deploy.sudoers
sudo install -o root -g root -m 0440 \
  /path/to/checkout/infrastructure/production/hetzner/exaearn-deploy.sudoers \
  /etc/sudoers.d/exaearn-deploy
sudo visudo -c
```

Do not run the workflow until the runner group is restricted to the repository
and workflow, the target-host runner is installed under `exaearn-runner`, and
the updated root-owned dispatcher and sudoers policy have been installed and
validated. Keep inbound SSH restricted to the approved administrator source;
the runner does not use SSH to reach the host.

Configure the GitHub `Production` environment with required reviewers and the
following values before running the workflow:

- Variables: `DEPLOY_PRODUCTION=true` and `HETZNER_SSH_KEY_FINGERPRINT` set to
  the dedicated deployment public-key fingerprint (the `SHA256:...` value from
  `ssh-keygen -lf`). The workflow does not consume `HETZNER_SSH_HOST`,
  `HETZNER_SSH_USER`, or `HETZNER_KNOWN_HOSTS`.
- The workflow does not consume `HETZNER_SSH_PRIVATE_KEY` or
  `HETZNER_SSH_KEY_PASSPHRASE`; do not map these secrets into the self-hosted
  job. Remove them only after separately confirming there are no other
  consumers.

### SSH key and host-key bootstrap

The client deploy key and SSH server host key are different keys. Never copy a
server host key into `authorized_keys`, or a client private key into
`known_hosts`. This bootstrap describes administrator/recovery SSH and the
public-key record checked by the local dispatcher; the production workflow
does not load the corresponding private key or use SSH host-key verification.

Generate or identify the dedicated deployment key on a trusted workstation.
Derive its public half without displaying the private key:

```sh
ssh-keygen -y -f /path/to/exaearn-hetzner-deploy > /path/to/exaearn-hetzner-deploy.pub
ssh-keygen -lf /path/to/exaearn-hetzner-deploy.pub
```

In the Hetzner Cloud Console, open the existing server's out-of-band console
and confirm its public address. Check the `exaearn-deploy` account exists with
`getent passwd exaearn-deploy`. Create its `.ssh` directory with owner
`exaearn-deploy:exaearn-deploy` and mode `0700`; append only the matching
deployment `.pub` line to that account's `authorized_keys`, preserving any
existing keys. Set the file owner to `exaearn-deploy:exaearn-deploy` and mode
`0600`. Compare `ssh-keygen -lf` of that `authorized_keys` file with the
workstation's public-key fingerprint. Do not use any unrelated operator or
other-project key.

Independently verify the server host key from that Hetzner out-of-band console,
not with `ssh-keyscan` or an unverified SSH connection:

```sh
sudo ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub
sudo awk -v host='<console-confirmed-public-IP-or-hostname>' \
  '{print host, $1, $2}' /etc/ssh/ssh_host_ed25519_key.pub
```

Compare the displayed `SHA256:` fingerprint against a second trusted record
before saving the generated public `known_hosts` line as the Production
variable `HETZNER_KNOWN_HOSTS`. Do not regenerate or replace server host keys
to resolve a mismatch. If the Ed25519 host-key file is absent or fingerprints
disagree, stop and investigate via Hetzner support/console.

The Production environment permits only protected branches. The active
`ExaEarn Main Branch` repository ruleset targets `main`, requires one approving
pull-request review and the `backend`, `node-realtime`,
`security-supply-chain`, `container-security`, `workflow-validation`, and
`contracts-and-clients` status checks, and blocks branch deletion and
non-fast-forward updates. Do not weaken these rules to enable deployment.

Run `Hetzner Production Deploy` from the `main` branch, supply a full lowercase
40-character commit SHA already merged to `main`, and select `preflight`
first. Preflight verifies strict host-key matching, the deployment key's
presence in the account's `authorized_keys`, and the installed dispatcher,
sudoers policy, and host prerequisites without deploying or changing database
state. Only after preflight succeeds should a separate run select `deploy` and
explicitly confirm deployment, migrations, and reward database grants. Keep
the financial-service, deposit, custody, and withdrawal controls disabled. The
workflow never uses `HETZNER_API_TOKEN` or `GITHUB_ACCESS_TOKEN`; cloud API and
GitHub API tokens are not SSH deployment credentials. Do not place either
token in workflow source or logs.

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
recovery configuration. Before capture it requires the API and reward migration
repositories and verifies that each database migration history exactly matches
the PHP migration files in the active release, in addition to requiring the
recorded ledger/reward baseline migrations and application tables used by
recovery. The versioned `backup-manifest.json` records those expected migration
sets, the database/schema/migration inventory, payload checksums, Redis
keyspace counts observed immediately before the RDB snapshot, and matching
PostgreSQL/Redis Compose release provenance. Redis counts are observations, not
an atomic count of the RDB; the isolated restore reports the counts actually
loaded and rejects a manifest whose recorded migration history differs from
its expected source inventory.

An empty or incomplete database is not a recovery-ready application backup and
fails preflight. There is intentionally no backup bypass. Since deployment
backs up before migrations, an uninitialized database requires a separately
reviewed bootstrap/recovery decision before deployment can proceed.

Caddy state can contain TLS private keys; the entire bundle is age-encrypted,
and the private age identity must remain off the application host. It computes
a SHA-256 sidecar, uploads both immutable objects via rclone, reads both back,
and verifies the bundle digest against the sidecar. The host requires
`HETZNER_BACKUP_REMOTE`, `HETZNER_BACKUP_AGE_RECIPIENT`, and the protected
rclone config. Do not place the private age identity on the application host.
Local pruning is disabled unless `HETZNER_BACKUP_PRUNE_APPROVED=YES`; remote
retention/deletion must be configured separately at the destination.

Backup and deployment scripts log UTC phase start/success and failed phase plus
exit code only. They must not log environment values, passwords, SQL contents,
private identities, or command lines containing credentials.

`restore-drill.sh` must run on an approved off-host recovery workstation. It
requires explicit approval and `HETZNER_BACKUP_IDENTITY_FILE` pointing to an
owner-only mode-600 identity inside an owner-only mode-700 directory; it refuses
to run when `/srv/exaearn/backend.env` is present. Never copy the private age
identity to the application host. The drill checks the encrypted bundle and
its checksum, rejects unexpected archive members, and restores into disposable
PostgreSQL 16 and Redis containers using `--network none`, not the production
Compose database. It runs financial invariant SQL and safely extracts the API,
reward, and Caddy state archives into temporary directories. It also reruns the
bundled database completeness preflight, compares the restored API/reward
migration histories to the backup manifest's source inventories, and reports
Redis keyspace counts after loading the RDB. It does not
repopulate production volumes.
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

The non-root `exaearn-deploy` account is intended not to be a Docker-group
member. Its only sudo permission is the root-owned dispatcher, whose argument
validation limits it to the approved deployment operation. The live account,
SSH key, sudoers file, and installed dispatcher must be checked by the host
administrator; repository files do not prove current host configuration.

The former AWS production workflow is archived and no longer resides in the
active GitHub Actions workflow directory. The deployment workflow does not
perform automatic database rollback; retain prior immutable releases and only
deploy reviewed backward-compatible migrations.

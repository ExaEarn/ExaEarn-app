# ExaEarn Hetzner Production — Stage 2 Security Audit

**Assessment date:** 2026-06-20

**Repository state assessed:** branch `deploy/hetzner-production`, HEAD `6a8ce4c`, with existing uncommitted deployment-preparation changes

**Scope:** repository configuration and scripts, plus the Stage 1 state already verified in the prior stage

**Operational status:** deployment disabled; dispatcher dormant; no Stage 2 production changes

## 1. Executive summary

The Stage 1 boundary is intentionally fail-closed: `exaearn-deploy` can invoke
only the root-owned dispatcher’s `--self-test` operation. The dispatcher
rejects deployment arguments. The production workflow does not use this
dispatcher; its direct `sudo mkdir`, `sudo tar`, and root `bash deploy.sh`
commands therefore fail under the approved sudo policy. Do not broaden sudo to
make that workflow work.

The security reviewer confirmed two medium-severity findings:

1. The workflow’s privileged execution path bypasses the dormant dispatcher
   and its approval booleans are workflow inputs, not independent authorization.
   The current sudo policy prevents execution, so this is not presently an
   enabled remote root path.
2. The API gateway and reward service share one PostgreSQL application role.
   On a database initialized by the supplied SQL, that role can create objects
   in `public` as well as own `reward_service`; a schema search path does not
   isolate database privileges.

No confirmed critical or high-severity exploitable vulnerability was reported
by the security review. This does **not** mean production is deployment-ready.
External GitHub protection, host Docker daemon settings, live database state,
and backup restoration were not inspected. Backup resilience, mutable image
references, broad environment-file injection, and incomplete deployment
authorization remain release blockers or items requiring explicit verification.

## 2. Scope and method

- Reviewed the local Compose model, production workflow, deployment/backup/
  restore scripts, Stage 1 dispatcher and sudoers template, environment
  examples, initialization SQL, and relevant API/reward configuration.
- The dedicated security reviewer performed the vulnerability-focused review.
  Findings HZ-01 and HZ-02 below are its confirmed findings; other items are
  readiness observations, not claims of a proven exploit.
- Reviewed only dotenv **filenames and Git tracking/ignore metadata** for
  local secret files. Their contents were not read or reported.
- No production SSH command, container, migration, database query, backup,
  restore drill, DNS/firewall action, credential change, or CI configuration
  change was performed in Stage 2.
- No tests were run in Stage 2. Earlier preparation had run Docker Compose
  native configuration validation with synthetic values; it did not start
  containers. That earlier result is not a live-host validation.

## 3. Existing infrastructure assessment

### Host and privilege boundary

- Stage 1 installed a root-owned dispatcher and sudoers entry. The allowed
  command is only `/usr/local/sbin/exaearn-deploy --self-test`; the dispatcher
  rejects other arguments.
- The `exaearn-deploy` account is not a Docker-group member and has no general
  sudo permission. No Docker socket is mounted into application containers.
- The workflow is not compatible with this boundary and must remain unusable
  until a separately reviewed request protocol is implemented and approved.
- No current Stage 2 check changed the installed dispatcher or sudoers file.

### Compose and container isolation

- The Compose model publishes only Caddy ports 80 and 443. PostgreSQL and
  Redis publish no host ports and attach to `backend_internal`, which is marked
  internal. `proxy_internal` is also internal.
- PostgreSQL uses a mounted password file for its administrator password.
  Redis requires authentication, enables AOF, and has a persistent volume.
- API and reward API use read-only root filesystems, drop all capabilities, and
  set `no-new-privileges`; Nginx containers also drop capabilities and run as
  UID/GID `101:101`. Resource limits and JSON log rotation are configured.
- Not every service has the same hardening: Caddy and blockchain do not declare
  `cap_drop`/`no-new-privileges` in this Compose file; queue and scheduler do
  not declare a read-only filesystem. The blockchain image’s effective runtime
  user and the host Docker daemon/socket permissions were not verified in
  Stage 2.
- `postgres:16-alpine`, `redis:7-alpine`, `nginx:stable-alpine`,
  `caddy:2-alpine`, and `composer:2.8` are mutable tags. The PHP runtime base
  is digest-pinned; the Redis extension is checked against a specific commit.
  Package installation still uses live Alpine repositories during image build.
- Rootless Docker was not tested. No software was installed and no daemon
  configuration was changed. Do not treat Docker-group membership as a safe
  substitute: access to a rootful Docker socket is effectively host-root
  capability.

### Secrets inventory and handling

- The production examples inspected contain empty values for key credentials;
  the tagged `.env.production.local.example` is an example, not a credential
  store. Its secret fields were blank when inspected.
- Actual local dotenv files exist but are ignored by Git. Their values were
  deliberately not inspected. Current Git metadata does not show actual `.env`
  files tracked; this is not a historical repository secret scan and does not
  prove that no secret was ever committed.
- Compose mounts `POSTGRES_ADMIN_PASSWORD_FILE` to PostgreSQL. `BACKEND_ENV_FILE`
  is supplied to API, reward API, queue, and scheduler; this means every one of
  those processes receives every value in that common file, even when it does
  not need it. The blockchain service receives its own interpolated RPC and
  node-service settings.
- The CI private key has not been installed on the server or added to GitHub.
  GitHub Production secrets, variables, reviewers, and branch protections were
  not inspected or changed.
- Never place custody signing material in these deployment environments.
  Custody/financial flags are explicitly disabled in the Compose configuration.

### Database, backup, and migration model

- Database: PostgreSQL 16 Alpine image reference; Redis is a separate internal
  service. The PostgreSQL initializer creates an application role and
  `reward_service` schema only when the data volume is initialized for the
  first time. Do not assume it has been applied to an existing volume.
- `backup.sh` creates a local custom-format PostgreSQL dump and, if present, an
  API storage archive. It does not configure encrypted off-host retention,
  point-in-time recovery/WAL archiving, Redis recovery, or reward storage
  recovery. Retention pruning is opt-in in the script.
- `restore-drill.sh` restores into a temporary database and optionally extracts
  storage into a temporary directory. It has not been run against production
  or a production backup in this stage. The archive extraction path/member
  safety should be hardened and tested with hostile archive fixtures in an
  isolated test environment before the script is approved for operational use.
- `deploy.sh` invokes both API and reward migrations after checking environment
  approval flags. It performs a local backup first, but the workflow itself
  sets both approval variables after checking user-selectable dispatch inputs.
  There is no automatic database rollback.
- No production database contents, backups, migrations, or restore targets
  were accessed or changed.

## 4. Confirmed security findings

### HZ-01 — Privileged workflow bypasses the dormant dispatcher

- **Severity:** Medium
- **Confidence:** 9/10
- **Evidence:** `.github/workflows/hetzner-production-deploy.yml:32-37, 89-92`;
  `infrastructure/production/hetzner/exaearn-deploy:4-6`;
  `infrastructure/production/hetzner/exaearn-deploy.sudoers:1-2`.
- **Description:** The workflow directly invokes `sudo mkdir`, `sudo tar`, and
  `sudo env ... bash .../deploy.sh`; it does not call the Stage 1 dispatcher.
  Its deployment/migration confirmations are workflow-dispatch booleans. If
  those are true, the workflow itself sets both approval environment variables
  to `YES`. The presence of `environment: Production` in YAML does not prove
  that the GitHub environment has required reviewers.
- **Impact:** Broadening server sudo to make this workflow succeed would let a
  CI job run repository-supplied shell as root, including migrations. If
  Production environment review is absent or misconfigured, dispatch access
  could become production execution authorization.
- **Current reachability:** Under the verified Stage 1 sudoers policy, those
  direct commands are not permitted and the workflow fails closed. The
  dispatcher remains self-test-only.
- **Remediation:** Keep current sudo restrictions. Replace direct shell/archive
  execution with a fixed, root-owned request handler that accepts only a
  strictly validated, authenticated deployment manifest and immutable artifact
  identifiers. Require independently enforced Production reviewers and a
  separately approved migration gate.
- **Implementation approval required:** Yes.

### HZ-02 — Reward service shares the API database principal

- **Severity:** Medium
- **Confidence:** 9/10
- **Evidence:** `infrastructure/production/backend/compose.yaml:63, 140-149`;
  `infrastructure/production/backend/postgres-init.sql:1-7`.
- **Description:** API and reward API load the same backend environment file
  and database credentials. The initializer grants that application role
  `USAGE, CREATE` on `public` and makes it owner of `reward_service`.
  `DB_SEARCH_PATH=reward_service,public` selects name resolution; it does not
  restrict the role’s database privileges.
- **Impact:** A reward-service compromise can act with the shared role’s
  privileges, including creating objects in `public` and accessing objects
  available to that role. This weakens the intended API/reward service
  isolation. Existing-volume grants have not been inspected.
- **Remediation:** Design a reward-specific role with only the required
  permissions for reward tables and the explicitly shared identity/token
  tables. Review existing grants before any change; use a compatibility plan
  that does not alter production data in this audit stage.
- **Implementation approval required:** Yes.

## 5. Severity summary

- **Critical:** None confirmed by the security review.
- **High:** None confirmed as an exploitable vulnerability. Disaster-recovery
  gaps are high-priority readiness blockers (see below), not a demonstrated
  exploit.
- **Medium:** HZ-01 and HZ-02.
- **Low:** None confirmed.

## 6. Additional readiness blockers and unverified controls

These are not presented as additional confirmed vulnerabilities. They must be
resolved or explicitly accepted before production deployment.

1. **Backup durability:** No encrypted off-host database/storage copy,
   verified retention policy, recovery-key custody, or PITR/WAL plan is
   configured. The financial records in scope include wallet/ledger,
   transaction, deposit/withdrawal, P2P escrow, staking, and user records.
   Local backup alone does not provide server-loss recovery.
2. **Restore safety:** No isolated restore drill has demonstrated recovery of
   PostgreSQL and required file/object data. Restore validation should include
   integrity checks and malicious archive member/path/symlink fixtures; do not
   run such tests on production.
3. **Migrations and rollback:** The current deploy script automatically runs
   both migration sets once its two flags are present. No independent
   migration-authority system, schema compatibility report, or tested
   database rollback procedure exists. Application rollback is safe only when
   schema compatibility is established.
4. **Artifact provenance:** The workflow streams `git archive HEAD` to the
   host and builds there. It does not publish a verified immutable image
   artifact, verify a signature/attestation on the server, or bind the
   deployment request to an independently validated artifact digest.
5. **Authorization controls:** Workflow YAML restricts the job to `main`,
   declares `contents: read`, uses a concurrency group, and pins the checkout
   action by SHA. Actual branch protection, required reviews, environment
   reviewers, prevention of self-approval, and secret access policy are
   external GitHub settings and remain unverified. Boolean inputs alone are
   not an authorization boundary.
6. **Replay/duplicate handling:** Workflow concurrency serializes workflow
   runs, but the server has no deployment request ledger, signed nonce/replay
   protection, or server-side idempotency check. The release/run identifier
   is generated in CI; the host does not independently authenticate it.
7. **Mutable images:** Pin all production images by verified digest and
   define an update/scanning policy. The PHP base digest and Redis source
   commit pin are useful controls, but do not make all build inputs
   reproducible.
8. **Service secret minimization:** Split the common backend environment into
   per-service secret/config inputs. In particular, reward API, queue, and
   scheduler should not receive unrelated RPC/provider credentials.
9. **Session/proxy readiness:** The Hetzner environment template lacks explicit
   production Sanctum/session/proxy settings. The reward proxy currently sets
   `X-Forwarded-Proto` to its internal Nginx `$scheme`; browser session and
   trusted-proxy behavior need a topology-backed configuration and validation.
   Do not guess trusted proxy CIDRs.
10. **Admin demo setting:** `apps/admin/public/env.js` has
    `DEMO_ADMIN_ENABLED: true`. This enables a client-side preview session;
    it is not evidence of a backend authentication bypass. Production admin
    builds must explicitly disable demo mode and test the real auth path.
11. **Live host configuration:** Docker daemon mode, Docker socket ACLs, disk
    encryption, host firewall/cloud firewall, systemd service state, volume
    ownership, and production DB grants were not re-inspected in Stage 2.
    No changes were made to verify them.
12. **Secret assurance limits:** Current Git tracking metadata shows real dotenv
    files are not tracked and are ignored; a full repository-history secret
    scan and GitHub secret inventory were not performed. The ignored local
    production secret source was not read.
13. **RPC/mail provisioning:** Production RPC endpoints/keys, sender identity,
    mail provider, and Vercel environment values remain operator-supplied.
    No credentials were invented or provisioned.

## 7. Recommended security architecture

### Request path and security boundaries

1. **Protected GitHub workflow:** Only the protected production branch can
   request deployment. Use least-privilege workflow permissions, pinned
   third-party actions, required reviewers on the Production environment,
   anti-self-approval policy, and a separate migration approval job.
2. **Short-lived CI identity:** Prefer GitHub OIDC exchanged for a short-lived
   SSH certificate or a signed deployment request over a long-lived SSH
   private key. Pin issuer, audience, repository ID, protected ref, workflow
   identity/SHA, and environment claims. Do not expose a general root key.
3. **Restricted transport:** A dedicated account receives only a forced
   command; disable PTY, agent/X11 forwarding, tunnels, and arbitrary shell.
   If a short-lived identity provider is unavailable, use a dedicated
   non-root key with a forced command and strict known-host verification, then
   rotate it regularly.
4. **Authenticated, replay-resistant request:** The request contains only
   immutable commit/artifact digests, a unique workflow run/attempt identifier,
   and explicit operation type. The server verifies the signed identity and
   authorization policy, rejects replayed run IDs, serializes deployment with
   a host-side lock, and records non-secret audit metadata.
5. **Fixed server-side dispatcher:** The root-owned dispatcher accepts no
   shell, path, archive, environment-variable, or command-string supplied by
   the caller. It validates authorization and allowlisted digests, creates
   releases under a fixed root-owned directory, verifies artifact signatures
   and provenance, and invokes only fixed operations. The current dispatcher
   remains dormant until a separately approved implementation stage.
6. **Artifact pipeline:** Build/test/scan in CI; publish immutable OCI images
   by digest, generate SBOM/provenance, and sign them. On the host, verify the
   signature/attestation and allowlisted repository/workflow identity before
   pulling. The CI identity must not receive Docker socket access.
7. **Container boundary:** Keep the daemon root-controlled and inaccessible
   to CI and the deploy account. The fixed root dispatcher is the only
   orchestrator. Run application processes as non-root, retain read-only
   filesystems, drop capabilities, set `no-new-privileges`, use internal
   networks for data services, minimize egress, and pin every image by digest.
8. **Data boundary:** Use separate database roles and service-specific
   credentials. Mount the PostgreSQL administrator secret only into
   PostgreSQL. Deliver only the minimum app secret set to each container.
   Store host secrets in root-owned mode-600 files or an approved secret
   manager; never put secrets in Vercel `VITE_*` variables or CI logs.
9. **Migration boundary:** Keep migrations out of the ordinary deployment
   request. Require a separate reviewer-protected job, a reviewed migration
   plan, verified recoverable backup, compatibility checks, maintenance/write
   policy, and explicit migration authorization. Use expand/contract
   migrations; do not assume down-migrations are safe.
10. **Recovery boundary:** Maintain encrypted off-host backups and WAL/PITR
    where supported. Restore to an isolated environment using separate
    credentials, validate database integrity and application consistency,
    then retain previous immutable images/releases. Production restore remains
    a separate human-authorized operation.

### Root versus unprivileged operations

- **Unprivileged CI:** checkout, tests, static analysis, SBOM/provenance,
  image build, image signing, request creation, and collection of non-secret
  deployment status.
- **Unprivileged server account:** receive a forced deployment request and
  provide a constrained interface; no Docker group, Docker socket, shell, or
  arbitrary sudo.
- **Root-only dispatcher:** validate the request, reserve a deployment lock,
  install verified immutable release metadata, access root-owned host secret
  files, invoke the local Docker daemon with fixed Compose/image references,
  and perform narrowly defined host filesystem operations.
- **Separate authorization:** database migrations, secret rotation, restore,
  pruning/deletion, SSH changes, DNS, and firewall changes must not be
  implicit side effects of application deployment.

## 8. Database recovery and migration strategy

1. Define business-approved RPO/RTO and retention, including point-in-time
   recovery requirements for financial records.
2. Create encrypted, access-restricted off-host copies of PostgreSQL backups
   and required storage data; archive WAL continuously if the selected
   PostgreSQL backup design supports PITR.
3. Keep backup and recovery credentials separate from app and CI credentials.
   Use immutable/object-lock retention where available; document key rotation
   and emergency access.
4. Restore the backup to an isolated non-production database using no
   production write path. Verify table/index counts, constraints, ledger
   invariants, balance-to-ledger reconciliation, transaction/escrow/staking
   records, and application-level reads.
5. Before any migration, record commit and migration IDs, inspect current
   schema/state, obtain reviewer approval, verify a fresh restorable backup,
   and establish a write/maintenance policy.
6. Apply backward-compatible expand/contract changes in a dedicated,
   separately approved migration job. Deploy compatible app code, verify
   integrity/health, and defer destructive contract migrations to a later
   separately reviewed release.
7. Roll back application images only when the old code is schema-compatible.
   Database restore or repair is never an automatic rollback and needs
   separate authorization.

No backup, restore, migration, or database validation was executed in Stage 2.

## 9. Prioritized remediation roadmap

### P0 — Before any CI identity is enabled

- Keep the dispatcher dormant and current sudoers unchanged.
- Replace workflow direct sudo/archive/root-shell steps with a reviewed
  authenticated request protocol; do not set approval flags unconditionally.
- Establish and test GitHub branch protection and Production environment
  reviewers; record who may approve and prohibit self-approval.
- Resolve HZ-02 by designing least-privilege service database roles and
  explicitly documenting shared identity/token table access.
- Define deployment request signature, claim validation, replay protection,
  host locking, immutable digest allowlist, and audit-log format.

### P1 — Before production data or migrations

- Select encrypted off-host backup/PITR design, retention, recovery key
  custody, and RPO/RTO.
- Complete an isolated restore drill with financial-data integrity checks.
- Separate service environment inputs and database credentials.
- Review migration set and compatibility/rollback plan; require a distinct
  migration approval.
- Resolve proxy/session configuration and disable demo admin mode for
  production.

### P2 — Before production exposure

- Pin all runtime/build images by verified digest and add vulnerability
  scanning, SBOM, provenance, and signing verification.
- Assess Docker daemon/socket ACLs, host capacity, log/volume permissions,
  outbound egress policy, and service users without starting or changing
  production services.
- Add an integration test in isolated PostgreSQL proving gateway-issued
  authentication works in reward service while schema/role permissions remain
  isolated.
- Complete external TLS/DNS plan separately; no DNS/firewall change is part
  of this stage.

## 10. Required approvals and Stage 3 prerequisites

No approval is requested by this report. Before Stage 3 implementation, obtain
separate explicit approval for each applicable change:

1. **Repository remediation:** permission to modify the deployment workflow,
   deployment/backup/restore scripts, Compose/Dockerfiles, service database
   roles, environment templates, proxy/session settings, and production
   admin-demo defaults. These are local code/config changes only; commit and
   push remain separately prohibited unless approved.
2. **Dispatcher enablement:** permission to replace or extend the dormant
   dispatcher and change its sudoers allowlist. This must specify the exact
   permitted request operation and tests. Do not grant general `sudo`, shell,
   `tar`, `env`, or Docker socket access.
3. **GitHub controls:** permission for an authorized repository/environment
   administrator to configure branch protection, Production reviewers,
   workflow permissions, OIDC/certificate trust, and any required secrets.
   The private key/token must never be pasted into chat or logs.
4. **Host secret provisioning:** separate permission to create or rotate
   root-owned app/database/provider secret files. Requires approved values,
   service-specific scope, and secure delivery.
5. **Backup service:** permission to select/provision an off-host provider,
   encryption/key custody, retention, and restore-test resources. This may
   incur recurring storage/transfer costs.
6. **Database operations:** separate permission for starting data services,
   inspecting/creating roles on a real database, taking production backups,
   running migrations, restoring data, or altering retention. No such action
   is authorized by this audit.
7. **Exposure/host policy:** separate permission for DNS, firewall, TLS
   challenge, SSH authentication, or Docker daemon changes.
8. **Deployment itself:** separate release-specific production approval after
   artifact, backup, migration, health-check, and rollback evidence is
   available.

Stage 3 prerequisites: accepted findings, approved architecture and
authorization claims, branch/environment protection evidence, selected
artifact registry and signature policy, reviewed per-service DB grants,
approved secret inventory, documented RPO/RTO and encrypted backup design,
isolated restore evidence, integration-test plan, and a release-specific
rollback strategy.

## 11. Acceptance status

- Deployment architecture reviewed: **Yes, with implementation blockers**
- Security weaknesses documented: **Yes**
- Docker isolation requirements established: **Yes; host daemon details remain unverified**
- Production secrets strategy documented: **Yes; GitHub inventory and history scan remain unverified**
- Database recovery strategy documented: **Yes; off-host backup and restore evidence remain absent**
- GitHub authentication architecture reviewed: **Yes; external protection settings remain unverified**
- Deployment authorization mechanism designed: **Yes; not implemented or enabled**
- Prioritized remediation roadmap exists: **Yes**

**STAGE 2 SECURITY AUDIT: COMPLETE**

**HETZNER PRODUCTION DEPLOYMENT: DISABLED**

**SEPARATE AWS PRODUCTION WORKFLOW: CONDITIONALLY ACTIVE; NOT PART OF THE HETZNER STAGE 2 SCOPE**

**DISPATCHER: DORMANT**

**PRODUCTION CHANGES: NONE DURING STAGE 2**

**WORKTREE: UNCOMMITTED**

## Appendix A — Local-only remediation follow-up

The findings above describe the original audit snapshot. In a subsequent
repository-only follow-up, local uncommitted changes were made for the two
confirmed findings:

- **HZ-01:** The production workflow has an unconditional false job guard;
  its direct SSH, `sudo`, archive-upload, and root-shell deployment path has
  been removed. This does not implement or enable deployment.
- **HZ-02:** Compose supplies the reward service with a separate database
  username/password. Fresh database initialization creates a non-superuser,
  non-inheriting reward role and its own `reward_service` schema. The grants
  script limits access to the shared identity/token tables. A preflight
  rejects an absent or over-privileged role, a role that does not own its
  schema, or failed password authentication before migrations. Existing
  databases are not modified by initialization scripts and require separately
  approved provisioning.
- The reward service's duplicate authentication routes are blocked in shared
  identity mode. The deployment README documents the separate role and
  existing-volume limitation.

Local validation completed without production access or container startup:

- Docker Compose native configuration validation with synthetic values:
  passed. PostgreSQL and Redis have no published ports, the backend network is
  internal, and no Docker socket mount was found.
- Focused Python security-configuration tests: 2 passed.
- Reward shared-identity feature tests using SQLite `:memory:`: 2 passed.
- Bash syntax checks for the deployment, backup, restore-drill, monitor,
  secret-loader, and dispatcher scripts: passed.
- `git diff --check`: passed.

The host has no Docker CLI/daemon available in this local environment; the
standalone `docker-compose.exe` was used only for native config parsing. The
PostgreSQL role/grant scripts were reviewed but not executed against a
PostgreSQL server. No containers, production databases, migrations, secrets,
SSH/sudoers settings, DNS, firewall, or production resources were changed.
All follow-up changes remain uncommitted. Production deployment remains
disabled for Hetzner and the dispatcher remains dormant. The separate AWS
production workflow was not changed and remains conditionally deploy-capable;
its GitHub environment settings and deployment variable were not inspected.

## Appendix B — Independent verification and Hetzner-only follow-up

The independent review found no direct SSH deployment path in the repository
workflows. It did identify the separate AWS workflow, which uses SSM rather
than SSH and does not target Hetzner. The Hetzner workflow remains unconditionally
disabled. The report's global production-disabled statement is therefore
scoped to Hetzner; global deployment status is not verified.

The Hetzner-only follow-up tightened the reward-role preflight to reject
database ownership, ownership outside `reward_service`, unexpected schema and
table privileges, and overbroad shared-table permissions. Fresh PostgreSQL
initialization explicitly requests SCRAM host authentication. Deployment
checks that the correct reward password works and a derived invalid password
fails, and requires the separate
`EXAEARN_REWARD_DB_GRANTS_APPROVED=YES` gate before any deployment work.

Focused static tests and the SQLite reward feature tests passed. An optional
PostgreSQL integration test suite now covers valid least-privilege access,
database/public schema CREATE, superuser status, schema/database/object
ownership, and password rejection. It was not completed: local PostgreSQL
18.3 test instances started, but their readiness probe failed before any test
assertions ran. Those instances were stopped and their temporary files
cleaned. No test SQL was executed. The suite refuses non-loopback hosts and
databases not named with the `exaearn_test_` prefix.

No AWS workflow, installed host configuration, production database, GitHub
settings, secrets, DNS, firewall, SSH/sudoers, or containers were changed.
Off-host backups, restore evidence, deployment authorization/provenance,
GitHub environment protection, image pinning, per-service secrets,
session/proxy settings, admin demo mode, live host verification, secret
inventory, provider provisioning, and TLS/DNS readiness remain unresolved
items requiring their listed approvals.

## Appendix C - Isolated PostgreSQL preflight verification (2026-12-22)

The opt-in role-preflight suite was subsequently run against a disposable
PostgreSQL 18.3 cluster bound only to `127.0.0.1`. The database name was
`exaearn_test_reward_preflight`; credentials were synthetic and stored only in
the temporary test directory. The cluster was stopped and its temporary files
were removed after the test run.

The first run exposed a fail-open behavior: this `psql` version ignores the
exit-code argument in `\quit 3`, so invalid reward-role configurations
returned success. The preflight now enables `ON_ERROR_STOP` itself and raises
a SQL exception when the role check fails. The suite then passed **8/8**:
least-privilege role acceptance; rejection of database/public-schema CREATE
privileges, superuser status, database/schema/table ownership outside the
allowed boundary; and rejection of an invalid password.

This verifies the preflight behavior against a local PostgreSQL instance; it
does not verify production grants, existing database state, deployment
authorization, or migration safety. No production service, database, secret,
container, host policy, DNS, or firewall was accessed or changed.

## Appendix D - Restore archive hardening (2026-12-22)

The restore drill now validates all storage archive entries before extraction
and uses Python's filtered `tarfile` extraction. Only relative members under
`app/` are accepted; duplicate/conflicting paths, symbolic and hard links,
sparse files, and special files are rejected. Direct `tar` extraction was
removed from the restore script. Python 3.12 or newer is required.

Hostile-archive tests cover traversal, absolute and out-of-scope paths,
symbolic/hard links, special files, duplicate members, and file/parent
conflicts; the valid `app/` archive case also passes. The CLI refusal behavior
and restore-script wiring are tested. **Nine** focused Python tests and the
Bash syntax check passed.

No production archive was inspected or extracted, and no server-side restore
was run. The server's Python version and actual storage archive contents
remain unverified. Archives containing links are deliberately rejected; if
such files are legitimately required, review their handling before running
the restore drill.

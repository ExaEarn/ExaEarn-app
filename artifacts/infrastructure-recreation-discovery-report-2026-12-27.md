# ExaEarn Infrastructure Recreation Discovery Report

**Date:** 2026-12-27
**Scope:** Read-only discovery, isolated implementation, and preparation only
**Production changes:** None

## New backup Age identity

- A new Age identity and public recipient were created locally outside the repository.
- The initially generated pair was retired after key material appeared in diagnostic tool output.
- Replacement identity: `%USERPROFILE%\.config\age\exaearn-2026-12-27-v2.identity.txt`
- Replacement recipient: `%USERPROFILE%\.config\age\exaearn-2026-12-27-v2.recipient.txt`
- The private identity was not printed, copied into the repository, or included in this report.
- The recipient file is a public backup recipient, not a secret.
- Synthetic test: encrypted and decrypted successfully; restored plaintext SHA-256 matched the source.
- The isolated synthetic test files were removed.
- The private key remains under the local user configuration directory; access should also be reviewed in a vault/password manager or other approved secure backup location.
- No production server, backup configuration, or recipient setting was changed.
- Bitwarden CLI 2026.11.2 was installed and API-key login succeeded, but vault unlock requires the account master password/session.
- No Bitwarden master-password variable is present in `.env.production.local`.
- A session token was exposed in chat and was reported invalidated/locked out; it was not used for vault access.
- Repeated terminal/VS Code restart checks showed `BW_SESSION` was not inherited by the tool process.
- Bitwarden web vault login was completed in the browser.
- Personal-vault folder created: `Bitwarden – ExaEarn Production Recovery` (the logged-in account is a personal vault; no separate organization vault was created).
- Secure Note created: `ExaEarn Production Recovery – Age Backup Identity`.
- Browser vault item ID: `223987de-8b45-4e80-b641-b52d0159c275`.
- Owner-confirmed status: the private Age identity backup is complete in the approved personal Bitwarden vault.
- Bitwarden Two-step login page confirmed: Authenticator app is listed as "Turned on".
- The page provides a single-use recovery-code warning and recovery-code view action; recovery codes and authentication codes were not read or recorded.
- Browser automation confirmed the item exists and its note field became non-empty.
- Browser automation cannot independently verify that the stored text is the exact valid Age identity, because it must not read or repeat private-key contents.
- Browser automation independently observed that the Authenticator app provider is turned on on the shared account page.
- The browser page snapshot surfaced note text into tool state. Treat the current browser/tool session and any logs containing that snapshot as sensitive; rotate/recreate the Age identity if organizational policy requires no tool visibility.
- Private-key contents were not intentionally copied into chat or repository/report files.
- CLI/API-key login was also tested successfully, but CLI unlock remains separate and requires an interactive master-password/session handoff.

## Existing infrastructure retained

- Hetzner server `exaearn-mainnet-01` (ID `182029396`) was running at discovery time.
- Public IPv4: `77.42.13.113`
- No Hetzner volumes or cloud snapshots/backups were returned by the Hetzner API inventory.
- Docker volumes are present on the server, including PostgreSQL 16, Redis, API, Reward, Caddy, and web volumes.
- Docker containers for API, Reward API/Web, Caddy, web, PostgreSQL 16, and Redis were present.
- The blockchain container was restarting.
- Historical encrypted Age backup bundles remain under `/srv/exaearn/backups`.
- Cloudflare zone `exaearn.com` is active and 29 DNS records were inventoried.
- Vercel token access and 24 projects were identified.
- GitHub repository access was verified.
- GitHub Actions repository secrets present: `HETZNER_API_TOKEN`, `HETZNER_SSH_PUBLIC_KEY`, `SERVER_IP`.
- GitHub Production environment secrets present: `HETZNER_SSH_PRIVATE_KEY`, `HETZNER_SSH_PASSPHRASE`.
- GitHub Production environment variables: none returned.
- Production environment required reviewer: `Charity-Voting`.

## Access and credential findings

The values in `.env.production.local` were not printed or copied. Presence checks confirmed non-empty entries for:

- GitHub
- Hetzner
- Cloudflare
- Vercel

Cloudflare token verification succeeded and the ExaEarn zone was accessible. Vercel user/project API access succeeded.

The `exaearn-runner` dedicated SSH keys tested locally did not authenticate. A local default key authenticated as root to the Hetzner server. Dedicated runner access should be reconciled before further deployment work.

## Database findings

PostgreSQL 16 accepted connections and reported databases `exaearn_production`, `exaearn_admin`, and `postgres`.

Using the available configured administrative role, no user tables were visible in `exaearn_production` or `reward_service`. This is not sufficient to prove data loss: database selection, role/schema visibility, and application credentials must be reconciled.

The Docker Compose release interpolation failed for missing `DB_DATABASE`, so compose status could not be established for the release inspected.

### Read-only live topology reconciliation

- Live PostgreSQL server: PostgreSQL 16.16.
- Live databases: `exaearn_production` and `postgres` (an earlier inventory did not list `exaearn_admin`; the database name appears in container configuration but was not returned as a live database).
- Database owner: `exaearn_admin`.
- Live login roles: `exaearn_admin`, `exaearn_api`, `exaearn_reward`.
- `exaearn_production` size: approximately 7.8 MB.
- As `exaearn_admin`, zero non-system relations/tables were visible in `public` or `reward_service`.
- Zero table grants were visible for `public` or `reward_service`.
- This is consistent with an empty/missing application schema, wrong database/destination, or a schema initialized under another role/database; it is not sufficient alone to prove either data loss or correct topology.
- API container topology: `DB_HOST=postgres`, `DB_PORT=5432`, `DB_DATABASE=exaearn_production`, `DB_USERNAME=exaearn_api`.
- Reward container topology: `DB_HOST=postgres`, `DB_PORT=5432`, `DB_SEARCH_PATH=reward_service,public`, `DB_USERNAME=exaearn_reward`; its container did not have `DB_DATABASE` in the inspected environment.
- The production compose uses `POSTGRES_DB: ${DB_DATABASE:?set DB_DATABASE}`.
- No live production migration or write was performed.

## Isolated rebuild validation

An isolated PostgreSQL 16 container was created locally with a disposable password.

- API migrations: 208 migration records; 708 public-schema tables.
- Reward migrations in a separate isolated database: 11 migration records; 21 public-schema tables.
- Running Reward migrations in the API-populated isolated database failed because `users.referral_code` was already present.
- This indicates that the Reward service's migrations need to be evaluated as a separate database deployment or made safe for shared-database deployment.

The API Dockerfile security tests passed. API and Reward production Docker builds completed successfully.

No live Hetzner database was migrated or altered.

## Missing components and required recreations

1. Reconcile dedicated `exaearn-runner` SSH access and GitHub Production SSH secrets.
2. Reconcile `DB_DATABASE`, application database roles, API/Reward database topology, and compose interpolation.
3. Determine whether API and Reward intentionally share a database or use separate databases/schemas.
4. Prepare a new restricted Hetzner API token only if current token rotation or reduced scope is required.
5. Prepare new GitHub Actions/Production secrets through a coordinated secret-loading plan.
6. Prepare a new restricted Cloudflare API token if least-privilege operations require it.
7. Prepare Vercel project/environment mappings and deployment configuration.
8. Productionize future backup recipient configuration only after separate cutover approval; the new identity/recipient and isolated synthetic test are complete.
9. Preserve historical encrypted backups and recipients.
10. Investigate the restarting blockchain container and application routing/health failures.

## Credential and configuration rotation plan

Do not overwrite or revoke active credentials until replacements are available and dependent services are ready.

1. Inventory exact required scopes and project/zone identifiers.
2. Create replacements outside production if possible.
3. Record secret names and variable names only; never values.
4. Test replacements in isolated or staging contexts.
5. Update GitHub, Vercel, Cloudflare, and Hetzner configurations in a coordinated batch.
6. Verify dependent jobs/projects using replacements.
7. Revoke old credentials only after rollback and verification.

## Database cutover plan

1. Preserve and snapshot the live server/database volume where authorized.
2. Reconcile live database names and role/schema visibility.
3. Use the isolated migration result as a schema-validation baseline.
4. Decide and document API/Reward shared-versus-separated database topology.
5. If separate, run and validate each migration set against an isolated empty destination.
6. Restore only under explicit, separately approved database authorization.
7. Validate row counts, constraints, application queries, API connectivity, and Reward connectivity.
8. Preserve rollback and stop conditions.

## Backup recreation plan

1. Generate a new Age identity on an authorized secure workstation or vault.
2. Derive/store the public recipient and restrict private identity access.
3. Configure future backup recipients separately from historical recipients.
4. Encrypt a synthetic test bundle.
5. Restore and validate the synthetic bundle in an isolated destination.
6. Validate checksum and off-host readback.
7. Preserve all historical bundles and identities used to encrypt them.

## Production cutover prerequisites

No DNS, traffic, container, migration, credential, or database cutover should occur until each change is separately approved.

Minimum prerequisites:

- Dedicated runner SSH access verified.
- Database topology and live role visibility reconciled.
- Isolated API/Reward migration validation complete.
- Backup and restore drill complete.
- Application configuration and secrets verified.
- Rollback commit/image and database snapshot identified.
- API/Reward health checks pass.
- DNS and traffic cutover runbook separately approved.

## Remaining blockers

- Runner SSH key mismatch.
- Compose `DB_DATABASE` interpolation failure.
- Live database visibility/topology ambiguity: live `exaearn_production` is small and has no visible application relations/grants through the available admin role.
- Confirm whether live data is in another database/schema or whether the application schema/volume is missing.
- Confirm Reward database-name inheritance and whether shared-database or separate-database topology is intended.
- Reward/API same-database migration collision.
- Restarting blockchain container.
- Public health/routing validation incomplete.
- Public production backup recipient configuration remains separate from this completed local/vault identity preparation.
- No production Vercel environment mapping report completed.

## Additional infrastructure cost

No additional Hetzner resources are necessary based on the API inventory. Reuse should be prioritized. Any added server or volume will have recurring charges that must be confirmed against current Hetzner pricing before approval.

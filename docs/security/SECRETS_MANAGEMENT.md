# ExaEarn Production Secrets Management

## Current Hetzner target

The active target is Hetzner. Do not use the archived AWS SSM provisioning
scripts for the Hetzner host. AWS secret-management assets are preserved under
[`infrastructure/archive/aws`](../../infrastructure/archive/aws/).

Keep the backend environment file at `/srv/exaearn/backend.env`, owned by root
with mode `600`. Keep PostgreSQL administrator and reward-role passwords in
separate root-owned mode-600 files under a root-owned mode-700 directory; the
file paths are `POSTGRES_ADMIN_PASSWORD_FILE` and `REWARD_DB_PASSWORD_FILE`.
`DB_REWARD_PASSWORD` must not be placed in the shared environment file.

Do not commit credentials, include them in Docker build arguments, print them
in logs, or put private values in Vercel frontend variables. Vite and
`EXPO_PUBLIC_*` values are shipped to browsers/devices and must be treated as
public configuration. The example files contain configuration names and
placeholders, not production secret stores.

## Host-side values

The Hetzner host receives only credentials required by its services, including
the Laravel application key, PostgreSQL application/reward credentials, Redis
password, Node shared-service secret, and provider credentials for integrations
that are deliberately enabled. Keep all financial, custody, signing, deposit,
withdrawal, and transaction-execution flags disabled.

The required and optional variable names are listed in
[`PROVIDER-TRANSITION-PLAN.md`](../../infrastructure/production/hetzner/PROVIDER-TRANSITION-PLAN.md)
and [`backend.env.example`](../../infrastructure/production/backend/backend.env.example).
Never add custody signing keys, wallet mnemonics, or private keys to that file.

The current Hetzner workflow is a disabled stub and does not read deployment
secrets. Do not create/upload its proposed CI SSH key or set
`DEPLOY_PRODUCTION=true` until a restricted server-side dispatcher request
contract, protected production environment, human reviewers, and a separate
approval are in place. GitHub Actions must not receive root SSH or Docker
socket access.

## Vercel and CI separation

Vercel receives only public frontend build settings such as API origins and
browser Firebase configuration. It must not receive database, Redis, RPC
provider, Node shared-secret, mail, payment-provider, or signing credentials.

GitHub production environment settings are separate from Vercel and Hetzner
host files. Store a future dedicated CI private key only as a protected
environment secret, use a separately verified host-key pin, and scope the key
to the approved server-side dispatcher. The optional `SLACK_WEBHOOK_URL` is
only for smoke-check notifications and is not a deployment credential.

## Future AWS use

The archived AWS SSM/OIDC/KMS configuration is retained for a future provider
migration. If AWS is selected again, review its current IAM trust, resource
inventory, key policy, account costs, secret path, backup recovery, and
credential-rotation process before use. Do not assume archived permissions or
historical resource claims remain accurate.

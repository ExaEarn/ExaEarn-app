#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
COMPOSE_FILE="$ROOT/compose.production.yaml"
ENV_FILE="/srv/exaearn/.env.production"

if [[ "${ENABLE_API_TRAFFIC:-false}" != "true" ]]; then
  echo "Refusing deployment: set ENABLE_API_TRAFFIC=true only after the production release is explicitly approved." >&2
  exit 2
fi

"$ROOT/scripts/load-secrets.sh"

if [[ ! -f "$ENV_FILE" || "$(stat -c '%a' "$ENV_FILE")" != "600" ]]; then
  echo "Expected $ENV_FILE with mode 600, sourced from the approved secret manager." >&2
  exit 2
fi

"$ROOT/scripts/load-cloudflare-tls.sh"

for file in origin.crt origin.key cloudflare-origin-pull-ca.pem; do
  if [[ ! -s "/srv/exaearn/tls/$file" ]]; then
    echo "Missing required Cloudflare TLS file: /srv/exaearn/tls/$file" >&2
    exit 2
  fi
done

if [[ -z "${API_IMAGE:-}" || "$API_IMAGE" == *:latest ]]; then
  echo "Set API_IMAGE to an immutable ECR image reference (never latest)." >&2
  exit 2
fi

for image_name in API_IMAGE BLOCKCHAIN_IMAGE POSTGRES_IMAGE REDIS_IMAGE NGINX_IMAGE; do
  image="${!image_name:-}"
  if [[ "$image" != *@sha256:* ]]; then
    echo "$image_name must be pinned to a verified SHA-256 digest." >&2
    exit 2
  fi
done

if [[ -z "${AWS_REGION:-}" || -z "${BACKUP_BUCKET:-}" ]]; then
  echo "Set AWS_REGION and BACKUP_BUCKET from approved CloudFormation outputs." >&2
  exit 2
fi

if ! grep -Eq '^BLOCKCHAIN_EVENT_LISTENER_ENABLED="?false"?$' "$ENV_FILE"; then
  echo "BLOCKCHAIN_EVENT_LISTENER_ENABLED=false must be present in the production environment." >&2
  exit 2
fi

for key in FINANCIAL_SERVICES_ENABLED STAGING_WORKERS_ENABLED CUSTODY_PRODUCTION_ENABLED \
  BLOCKCHAIN_DEPOSIT_ENABLED BLOCKCHAIN_WITHDRAWAL_ENABLED BLOCKCHAIN_SWEEP_ENABLED \
  BLOCKCHAIN_AUTO_CREDIT_ENABLED BLOCKCHAIN_TRANSACTION_EXECUTION_ENABLED; do
  if ! grep -Eq "^${key}=\"?false\"?$" "$ENV_FILE"; then
    echo "$key=false must be present in the production environment." >&2
    exit 2
  fi
done

if ! grep -Eq '^BLOCKCHAIN_TRANSACTION_EXECUTION_ENABLED="?false"?$' "$ENV_FILE"; then
  echo "BLOCKCHAIN_TRANSACTION_EXECUTION_ENABLED=false must be present in the production environment." >&2
  exit 2
fi

if ! grep -Eq '^NODE_SERVICE_SECRET="[A-Za-z0-9_-]{64}"$' "$ENV_FILE"; then
  echo "NODE_SERVICE_SECRET must be a 48-byte random URL-safe token." >&2
  exit 2
fi

if ! grep -Eq '^REDIS_URL="redis://:[^"]+@redis:6379"$' "$ENV_FILE"; then
  echo "REDIS_URL must point to the private Redis service with URL-encoded authentication." >&2
  exit 2
fi

for key in PRIVATE_KEY DEPLOYER_PRIVATE_KEY WITHDRAWAL_SIGNING_KEY HD_WALLET_MNEMONIC HD_WALLET_PASSPHRASE \
  BITCOIN_HOT_WALLET_WIF ETHEREUM_HOT_WALLET_PRIVATE_KEY BASE_HOT_WALLET_PRIVATE_KEY \
  BSC_HOT_WALLET_PRIVATE_KEY POLYGON_HOT_WALLET_PRIVATE_KEY TRON_HOT_WALLET_PRIVATE_KEY \
  SOLANA_HOT_WALLET_SECRET_KEY TON_HOT_WALLET_MNEMONIC XRPL_HOT_WALLET_SECRET; do
  value="$(sed -n "s/^${key}=//p" "$ENV_FILE" | tail -n 1 | tr -d "\"'[:space:]")"
  if [[ -n "$value" ]]; then
    echo "Refusing deployment: signing material $key must remain unset." >&2
    exit 2
  fi
done

if ! grep -Eq '^TRUSTED_PROXIES="([[:xdigit:]:.]+/[0-9]{1,3},)*[[:xdigit:]:.]+/[0-9]{1,3}"$' "$ENV_FILE"; then
  echo "Set TRUSTED_PROXIES to the reviewed Cloudflare proxy CIDRs before enabling traffic." >&2
  exit 2
fi
if grep -Eq '^TRUSTED_PROXIES="(0\.0\.0\.0|::)/0(,|")' "$ENV_FILE"; then
  echo "TRUSTED_PROXIES cannot include a catch-all CIDR." >&2
  exit 2
fi

if ! grep -Eq '^[[:space:]]*set_real_ip_from[[:space:]]+[0-9a-fA-F:.]+/[0-9]+;' "$ROOT/nginx/cloudflare-realip.conf"; then
  echo "Populate nginx/cloudflare-realip.conf with current Cloudflare CIDR ranges." >&2
  exit 2
fi

docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" config --quiet
aws ecr get-login-password --region "$AWS_REGION" |
  docker login --username AWS --password-stdin "${API_IMAGE%%/*}"

export API_IMAGE
docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" pull api postgres redis edge blockchain-service

# Blockchain is internal and authenticated; event listening and transaction execution are disabled.
# Financial workers and scheduler remain inactive.
docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" up -d postgres redis blockchain-service

for attempt in $(seq 1 60); do
  container="$(docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" ps -q postgres)"
  if [[ -n "$container" ]] && [[ "$(docker inspect --format '{{.State.Health.Status}}' "$container")" == "healthy" ]]; then
    break
  fi
  if [[ "$attempt" -eq 60 ]]; then
    echo "PostgreSQL did not become healthy; migration and deployment aborted." >&2
    exit 1
  fi
  sleep 5
done

# Require a verified pre-migration backup. The migration itself must be separately reviewed.
BACKUP_BUCKET="$BACKUP_BUCKET" "$ROOT/scripts/backup-postgres.sh"
docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" run --rm api php artisan migrate --force
docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" up -d api edge
docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" restart edge

cat >/etc/systemd/system/exaearn-postgres-backup.service <<UNIT
[Unit]
Description=Encrypted ExaEarn PostgreSQL backup to S3
After=docker.service

[Service]
Type=oneshot
Environment=BACKUP_BUCKET=$BACKUP_BUCKET
Environment=AWS_REGION=$AWS_REGION
ExecStart=$ROOT/scripts/backup-postgres.sh
UNIT

cat >/etc/systemd/system/exaearn-postgres-backup.timer <<'UNIT'
[Unit]
Description=Daily ExaEarn PostgreSQL backup

[Timer]
OnCalendar=*-*-* 02:15:00 UTC
Persistent=true
RandomizedDelaySec=15m

[Install]
WantedBy=timers.target
UNIT

systemctl daemon-reload
systemctl enable --now exaearn-postgres-backup.timer

for attempt in $(seq 1 30); do
  container="$(docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" ps -q api)"
  if [[ -n "$container" ]] && [[ "$(docker inspect --format '{{.State.Health.Status}}' "$container")" == "healthy" ]]; then
    docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" exec -T edge nginx -t
    printf '\nLocal API and Nginx configuration are healthy. Independently verify Cloudflare Full (strict) and mTLS before DNS changes. Financial workers remain disabled.\n'
    exit 0
  fi
  sleep 5
done

echo "API did not become healthy; do not enable DNS or financial workers." >&2
exit 1

#!/usr/bin/env bash
set -euo pipefail

if [[ "${EXAEARN_DEPLOY_APPROVED:-}" != "YES" ]]; then
  echo "Refusing deployment without EXAEARN_DEPLOY_APPROVED=YES" >&2
  exit 2
fi
if [[ "${EXAEARN_MIGRATIONS_APPROVED:-}" != "YES" ]]; then
  echo "Refusing deployment without explicit approval of the database state and migration impact." >&2
  exit 2
fi
if [[ "${EXAEARN_REWARD_DB_GRANTS_APPROVED:-}" != "YES" ]]; then
  echo "Refusing deployment without separate approval of reward database grants." >&2
  exit 2
fi

RELEASE_DIR="${HETZNER_RELEASE_DIR:-}"
if [[ -z "$RELEASE_DIR" ]]; then
  echo "HETZNER_RELEASE_DIR must identify an approved release under /srv/exaearn/releases." >&2
  exit 2
fi
if ! command -v python3 >/dev/null 2>&1; then
  echo "python3 is required for canonical release path validation." >&2
  exit 2
fi
SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)"
if ! RELEASE_DIR="$(python3 "$SCRIPT_DIR/validate_release_path.py" "$RELEASE_DIR")"; then
  echo "HETZNER_RELEASE_DIR failed canonical path validation." >&2
  exit 2
fi

if ! COMPOSE_DIR="$(python3 "$SCRIPT_DIR/validate_release_path.py" \
  "$RELEASE_DIR/infrastructure/production/backend" "$RELEASE_DIR")"; then
  echo "Production Compose directory is outside the release or contains symlinks." >&2
  exit 2
fi
ENV_FILE="${HETZNER_BACKEND_ENV:-/srv/exaearn/backend.env}"
if [[ ! -r "$ENV_FILE" ]]; then
  echo "Missing host-local production environment: $ENV_FILE" >&2
  exit 2
fi
if [[ -L "$ENV_FILE" || -L "$(dirname "$ENV_FILE")" \
  || "$(stat -c '%U:%a' "$ENV_FILE")" != "root:600" \
  || "$(stat -c '%U:%a' "$(dirname "$ENV_FILE")")" != "root:700" ]]; then
  echo "Production environment must be a non-symlink root-owned mode-600 file in a root-owned mode-700 directory: $ENV_FILE" >&2
  exit 2
fi
source "$(dirname "${BASH_SOURCE[0]}")/load-compose-secrets.sh"
load_reward_db_password "$ENV_FILE"
validate_reward_environment "$ENV_FILE"
validate_mail_and_proxy_environment() {
  local mailer from_address mail_host mail_port trusted_proxies
  for required_setting in MAIL_MAILER MAIL_FROM_ADDRESS TRUSTED_PROXIES; do
    if ! awk -F= -v key="$required_setting" '
      $1 == key { count++; value = substr($0, index($0, "=") + 1) }
      END { exit !(count == 1 && value != "") }
    ' "$ENV_FILE"; then
      echo "${required_setting} must occur once and have a non-empty value in backend.env." >&2
      return 2
    fi
  done
  mailer="$(awk -F= '$1 == "MAIL_MAILER" { print substr($0, index($0, "=") + 1); exit }' "$ENV_FILE")"
  from_address="$(awk -F= '$1 == "MAIL_FROM_ADDRESS" { print substr($0, index($0, "=") + 1); exit }' "$ENV_FILE")"
  case "$mailer" in
    smtp|mailgun|ses|ses-v2|postmark|resend|sendmail) ;;
    *)
      echo "MAIL_MAILER must select an approved delivery transport; log and array are forbidden." >&2
      return 2
      ;;
  esac
  if [[ ! "$from_address" =~ ^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$ \
    || "$from_address" =~ @example\.(com|invalid)$ ]]; then
    echo "MAIL_FROM_ADDRESS must be a valid non-example sender address." >&2
    return 2
  fi
  if [[ "$mailer" == "smtp" ]]; then
    mail_host="$(awk -F= '$1 == "MAIL_HOST" { print substr($0, index($0, "=") + 1); exit }' "$ENV_FILE")"
    mail_port="$(awk -F= '$1 == "MAIL_PORT" { print substr($0, index($0, "=") + 1); exit }' "$ENV_FILE")"
    if [[ -z "$mail_host" || "$mail_host" =~ ^(localhost|127\.0\.0\.1|::1)$ \
      || ! "$mail_port" =~ ^[0-9]+$ || "$mail_port" -lt 1 || "$mail_port" -gt 65535 ]]; then
      echo "SMTP requires a non-local MAIL_HOST and valid MAIL_PORT." >&2
      return 2
    fi
  fi
  trusted_proxies="$(awk -F= '$1 == "TRUSTED_PROXIES" { print substr($0, index($0, "=") + 1); exit }' "$ENV_FILE")"
  if [[ "$trusted_proxies" == "*" || "$trusted_proxies" == "REQUIRED_AT_DEPLOYMENT" ]]; then
    echo "TRUSTED_PROXIES must contain explicit proxy IP addresses or CIDRs." >&2
    return 2
  fi
  if ! python3 -c 'import ipaddress, sys; entries=sys.argv[1].split(","); assert all(entry.strip() for entry in entries); [ipaddress.ip_network(entry.strip(), strict=False) for entry in entries]' "$trusted_proxies"; then
    echo "TRUSTED_PROXIES contains an invalid IP address or CIDR." >&2
    return 2
  fi
}
validate_mail_and_proxy_environment
ADMIN_PASSWORD_FILE="$(awk -F= '$1 == "POSTGRES_ADMIN_PASSWORD_FILE" { print substr($0, index($0, "=") + 1); exit }' "$ENV_FILE")"
if [[ -z "$ADMIN_PASSWORD_FILE" || ! -r "$ADMIN_PASSWORD_FILE" ]] \
  || [[ "$(stat -c '%U:%a' "$ADMIN_PASSWORD_FILE")" != "root:600" ]] \
  || [[ "$(stat -c '%U:%a' "$(dirname "$ADMIN_PASSWORD_FILE")")" != "root:700" ]]; then
  echo "PostgreSQL administrator secret must be in a root-owned 700 directory as a root-owned mode-600 file." >&2
  exit 2
fi

validate_backup_prerequisites() {
  local key count value recipient config_file
  for key in HETZNER_BACKUP_REMOTE HETZNER_BACKUP_AGE_RECIPIENT; do
    count="$(awk -F= -v key="$key" '$1 == key { count++ } END { print count + 0 }' "$ENV_FILE")"
    value="$(awk -F= -v key="$key" '$1 == key { print substr($0, index($0, "=") + 1) }' "$ENV_FILE")"
    if [[ "$count" != "1" || -z "$value" ]]; then
      echo "${key} must occur once and be non-empty in backend.env." >&2
      return 2
    fi
    if [[ "$key" == "HETZNER_BACKUP_AGE_RECIPIENT" ]]; then
      recipient="$value"
    fi
  done
  if [[ ! "$recipient" =~ ^age1[0-9a-z]+$ ]]; then
    echo "HETZNER_BACKUP_AGE_RECIPIENT must be an age public recipient." >&2
    return 2
  fi
  config_file="/etc/exaearn/secrets/rclone.conf"
  if [[ -L /etc/exaearn || -L /etc/exaearn/secrets || -L "$config_file" \
    || ! -r "$config_file" \
    || "$(stat -c '%U:%a' /etc/exaearn)" != "root:700" \
    || "$(stat -c '%U:%a' /etc/exaearn/secrets)" != "root:700" \
    || "$(stat -c '%U:%a' "$config_file")" != "root:600" ]]; then
    echo "rclone configuration must be root-owned mode 600 under a root-owned mode-700 secret directory." >&2
    return 2
  fi
  for command_name in age rclone; do
    if ! command -v "$command_name" >/dev/null 2>&1; then
      echo "Required backup command is unavailable: ${command_name}." >&2
      return 2
    fi
  done
}
validate_backup_prerequisites

cd "$COMPOSE_DIR"
export BACKEND_ENV_FILE="$ENV_FILE"

compose() {
  docker compose --env-file "$ENV_FILE" -f compose.yaml "$@"
}

compose config --quiet
compose build
compose up -d --wait --wait-timeout 180 postgres redis

compose exec -T postgres psql -v ON_ERROR_STOP=1 -U "$POSTGRES_ADMIN_USER" \
  -d "${DB_DATABASE:?set DB_DATABASE}" -f /tmp/exaearn-postgres-check-reward-role.sql
compose exec -T postgres sh -eu -c \
  'CONTAINER_IP="$(hostname -i | awk "{print \$1}")"; PGPASSWORD="$DB_REWARD_PASSWORD" exec psql -h "$CONTAINER_IP" -U "$DB_REWARD_USERNAME" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 -Atqc "SELECT 1"' \
  | grep -qx 1
if compose exec -T postgres sh -eu -c \
  'CONTAINER_IP="$(hostname -i | awk "{print \$1}")"; PGPASSWORD="${DB_REWARD_PASSWORD}-invalid-auth-probe" exec psql -h "$CONTAINER_IP" -U "$DB_REWARD_USERNAME" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 -Atqc "SELECT 1" >/dev/null 2>&1'; then
  echo "PostgreSQL accepted an invalid reward-role password; refusing deployment." >&2
  exit 2
fi

HETZNER_COMPOSE_DIR="$COMPOSE_DIR" HETZNER_BACKEND_ENV="$ENV_FILE" \
  bash "$RELEASE_DIR/infrastructure/production/hetzner/backup.sh"
compose run --rm --no-deps api php artisan migrate --force
compose exec -T postgres psql -v ON_ERROR_STOP=1 -U "$POSTGRES_ADMIN_USER" \
  -d "${DB_DATABASE:?set DB_DATABASE}" -f /tmp/exaearn-postgres-reward-grants.sql
compose run --rm --no-deps reward-api php artisan migrate --force
compose up -d --wait --wait-timeout 180

compose exec -T api php artisan optimize:clear
compose exec -T api php artisan optimize
compose exec -T reward-api php artisan optimize:clear
compose exec -T reward-api php artisan optimize
compose exec -T api php artisan migrate:status --no-ansi
compose exec -T web wget -q -O /dev/null http://127.0.0.1:8080/up
compose exec -T reward-web wget -q -O /dev/null http://127.0.0.1:8080/up
compose exec -T blockchain \
  node -e "fetch('http://127.0.0.1:4000/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

ln -sfn "$RELEASE_DIR" /srv/exaearn/current.new
mv -Tf /srv/exaearn/current.new /srv/exaearn/current

compose ps

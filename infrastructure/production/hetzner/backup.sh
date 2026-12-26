#!/usr/bin/env bash
set -euo pipefail
umask 077

COMPOSE_DIR="${HETZNER_COMPOSE_DIR:-/srv/exaearn/current/infrastructure/production/backend}"
ENV_FILE="${HETZNER_BACKEND_ENV:-/srv/exaearn/backend.env}"
BACKUP_DIR="${HETZNER_BACKUP_DIR:-/srv/exaearn/backups}"
KEEP_DAYS="${HETZNER_BACKUP_KEEP_DAYS:-14}"
RCLONE_CONFIG="${RCLONE_CONFIG:-/etc/exaearn/secrets/rclone.conf}"
PROJECT_NAME="exaearn-production"
SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"

if [[ "$EUID" -ne 0 ]]; then
  echo "Backups must run as root to read host-managed credentials and volumes." >&2
  exit 2
fi
if [[ ! -r "$ENV_FILE" || -L "$ENV_FILE" || -L "$(dirname "$ENV_FILE")" ]]; then
  echo "Missing, unreadable, or symlinked environment file: $ENV_FILE" >&2
  exit 2
fi
if [[ "$(stat -c '%U:%a' "$ENV_FILE")" != "root:600" \
  || "$(stat -c '%U:%a' "$(dirname "$ENV_FILE")")" != "root:700" ]]; then
  echo "Production environment must be a root-owned mode-600 file in a root-owned mode-700 directory: $ENV_FILE" >&2
  exit 2
fi

read_env_setting() {
  local key="$1"
  local count value
  count="$(awk -F= -v key="$key" '$1 == key { count++ } END { print count + 0 }' "$ENV_FILE")"
  if [[ "$count" != "1" ]]; then
    echo "$key must occur exactly once in backend.env." >&2
    return 2
  fi
  value="$(awk -F= -v key="$key" '$1 == key { print substr($0, index($0, "=") + 1) }' "$ENV_FILE")"
  if [[ -z "$value" ]]; then
    echo "$key must not be empty in backend.env." >&2
    return 2
  fi
  printf '%s' "$value"
}

REMOTE="$(read_env_setting HETZNER_BACKUP_REMOTE)"
RECIPIENT="$(read_env_setting HETZNER_BACKUP_AGE_RECIPIENT)"
if [[ ! "$RECIPIENT" =~ ^age1[0-9a-z]+$ ]]; then
  echo "HETZNER_BACKUP_AGE_RECIPIENT must be an age public recipient." >&2
  exit 2
fi
if [[ -L /etc/exaearn || -L /etc/exaearn/secrets || -L "$RCLONE_CONFIG" \
  || ! -r "$RCLONE_CONFIG" \
  || "$(stat -c '%U:%a' /etc/exaearn)" != "root:700" \
  || "$(stat -c '%U:%a' "$(dirname "$RCLONE_CONFIG")")" != "root:700" \
  || "$(stat -c '%U:%a' "$RCLONE_CONFIG")" != "root:600" \
  ]]; then
  echo "rclone configuration must be a root-owned mode-600 file in a root-owned mode-700 directory." >&2
  exit 2
fi
for command_name in age docker rclone sha256sum stat tar; do
  if ! command -v "$command_name" >/dev/null 2>&1; then
    echo "Required command is unavailable: $command_name" >&2
    exit 2
  fi
done
if [[ ! "$KEEP_DAYS" =~ ^[1-9][0-9]*$ ]]; then
  echo "HETZNER_BACKUP_KEEP_DAYS must be a positive integer." >&2
  exit 2
fi
if [[ "${HETZNER_BACKUP_PRUNE_APPROVED:-}" != "" \
  && "${HETZNER_BACKUP_PRUNE_APPROVED:-}" != "YES" ]]; then
  echo "HETZNER_BACKUP_PRUNE_APPROVED must be YES or unset." >&2
  exit 2
fi

if [[ -L "$BACKUP_DIR" || -L "$(dirname "$BACKUP_DIR")" ]]; then
  echo "Backup directory and its parent must not be symlinks." >&2
  exit 2
fi
install -d -o root -g root -m 700 "$BACKUP_DIR"
if [[ "$(stat -c '%U:%a' "$BACKUP_DIR")" != "root:700" \
  || "$(stat -c '%U:%a' "$(dirname "$BACKUP_DIR")")" != "root:700" ]]; then
  echo "Backup directory and parent must be root-owned with mode 700: $BACKUP_DIR" >&2
  exit 2
fi
timestamp="$(date -u +%Y%m%dT%H%M%SZ)"
bundle_name="exaearn-${timestamp}-$$.bundle.tar.gz.age"
bundle_path="$BACKUP_DIR/$bundle_name"
work_dir="$(mktemp -d "$BACKUP_DIR/.exaearn-backup-${timestamp}-XXXXXX")"
payload_dir="$work_dir/payload"
mkdir -m 700 "$payload_dir"
trap 'rm -rf -- "$work_dir"' EXIT

cd "$COMPOSE_DIR"
export BACKEND_ENV_FILE="$ENV_FILE"
compose() {
  docker compose --env-file "$ENV_FILE" -f compose.yaml "$@"
}

compose exec -T postgres sh -c \
  'exec pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom --no-owner --no-acl' \
  > "$payload_dir/database.dump"
test -s "$payload_dir/database.dump"
compose exec -T postgres sh -c \
  'exec pg_dumpall -U "$POSTGRES_USER" --globals-only --no-role-passwords' \
  > "$payload_dir/globals.sql"
test -s "$payload_dir/globals.sql"
POSTGRES_CONTAINER="$(compose ps -q postgres)"
test -n "$POSTGRES_CONTAINER"
docker cp "$payload_dir/database.dump" "$POSTGRES_CONTAINER:/tmp/exaearn-database.dump"
compose exec -T postgres pg_restore --list /tmp/exaearn-database.dump >/dev/null
compose exec -T postgres rm -f /tmp/exaearn-database.dump

copy_volume_archive() {
  local service="$1"
  local volume="$2"
  local source_path="$3"
  local archive="$4"
  local container storage_dir
  if ! docker volume inspect "${PROJECT_NAME}_${volume}" >/dev/null 2>&1; then
    echo "Required persistent storage volume is missing: ${PROJECT_NAME}_${volume}" >&2
    return 2
  fi
  container="$(compose ps -q "$service")"
  if [[ -z "$container" ]]; then
    echo "Required storage service is not running: $service" >&2
    return 2
  fi
  storage_dir="$work_dir/${service}-storage"
  install -d -o root -g root -m 700 "$storage_dir/app"
  docker cp "$container:$source_path/." "$storage_dir/app"
  if [[ -n "$(find "$storage_dir" -type l -print -quit)" ]]; then
    echo "Refusing storage backup containing symbolic links: $service" >&2
    return 2
  fi
  tar -czf "$payload_dir/$archive" -C "$storage_dir" app
  tar -tzf "$payload_dir/$archive" >/dev/null
  rm -rf -- "$storage_dir"
}

copy_volume_archive api api_storage /var/www/html/storage/app api-storage.tar.gz
copy_volume_archive reward-api reward_storage /var/www/html/storage/app reward-storage.tar.gz
copy_volume_archive caddy caddy_data /data caddy-data.tar.gz
copy_volume_archive caddy caddy_config /config caddy-config.tar.gz

for config in \
  "compose.yaml:production-compose.yaml" \
  "Caddyfile:production-caddy.conf" \
  "nginx.conf:production-nginx.conf" \
  "reward-nginx.conf:production-reward-nginx.conf" \
  "postgres-init.sql:production-postgres-init.sql" \
  "postgres-check-reward-role.sql:production-postgres-reward-check.sql" \
  "postgres-reward-grants.sql:production-postgres-reward-grants.sql" \
  "financial-invariants.sql:production-financial-invariants.sql"; do
  source_name="${config%%:*}"
  backup_name="${config#*:}"
  if [[ ! -r "$COMPOSE_DIR/$source_name" || -L "$COMPOSE_DIR/$source_name" ]]; then
    echo "Required non-secret recovery configuration is missing or unsafe: $source_name" >&2
    exit 2
  fi
  cp -- "$COMPOSE_DIR/$source_name" "$payload_dir/$backup_name"
done

redis_container="$(compose ps -q redis)"
if [[ -z "$redis_container" ]]; then
  echo "Redis must be running to back up durable monitor checkpoints and queued work." >&2
  exit 2
fi
compose exec -T redis sh -c \
  'REDISCLI_AUTH="$REDIS_PASSWORD" redis-cli --rdb /tmp/exaearn-backup.rdb'
docker cp "$redis_container:/tmp/exaearn-backup.rdb" "$payload_dir/redis.rdb"
compose exec -T redis redis-check-rdb /tmp/exaearn-backup.rdb
compose exec -T redis rm -f /tmp/exaearn-backup.rdb
test -s "$payload_dir/redis.rdb"

(cd "$payload_dir" && sha256sum \
  database.dump globals.sql api-storage.tar.gz reward-storage.tar.gz \
  caddy-data.tar.gz caddy-config.tar.gz redis.rdb \
  production-compose.yaml production-caddy.conf production-nginx.conf \
  production-reward-nginx.conf production-postgres-init.sql \
  production-postgres-reward-check.sql production-postgres-reward-grants.sql \
  production-financial-invariants.sql > SHA256SUMS)
chmod 600 "$payload_dir"/*
bundle_plain="$work_dir/$bundle_name.plain"
bundle_encrypted="$work_dir/$bundle_name"
tar -czf "$bundle_plain" -C "$payload_dir" \
  database.dump globals.sql api-storage.tar.gz reward-storage.tar.gz \
  caddy-data.tar.gz caddy-config.tar.gz redis.rdb \
  production-compose.yaml production-caddy.conf production-nginx.conf \
  production-reward-nginx.conf production-postgres-init.sql \
  production-postgres-reward-check.sql production-postgres-reward-grants.sql \
  production-financial-invariants.sql SHA256SUMS
tar -tzf "$bundle_plain" >/dev/null
age -r "$RECIPIENT" -o "$bundle_encrypted" "$bundle_plain"
chmod 600 "$bundle_encrypted"
test -s "$bundle_encrypted"
if [[ "$(head -c 21 "$bundle_encrypted")" != "age-encryption.org/v1" ]]; then
  echo "Encrypted backup does not have the expected age format." >&2
  exit 1
fi

mv -- "$bundle_encrypted" "$bundle_path"
(cd "$BACKUP_DIR" && sha256sum "$bundle_name" > "$bundle_name.sha256")
chmod 600 "$bundle_path" "$bundle_path.sha256"

export RCLONE_CONFIG
remote_bundle="${REMOTE%/}/$(basename "$bundle_path")"
remote_checksum="${remote_bundle}.sha256"
verified_bundle="$work_dir/$bundle_name.remote"
verified_checksum="$work_dir/$bundle_name.sha256.remote"
rclone copyto --immutable "$bundle_path" "$remote_bundle"
rclone copyto "$remote_bundle" "$verified_bundle"
if ! cmp -s "$bundle_path" "$verified_bundle"; then
  echo "Uploaded encrypted backup does not match the local bundle." >&2
  exit 1
fi
rclone copyto --immutable "$bundle_path.sha256" "$remote_checksum"
rclone copyto "$remote_checksum" "$verified_checksum"
if ! cmp -s "$bundle_path.sha256" "$verified_checksum"; then
  echo "Uploaded backup checksum does not match the local checksum file." >&2
  exit 1
fi

printf 'Created encrypted database, Redis, API, reward, and Caddy state backup: %s\n' "$bundle_path"
printf 'Verified off-site encrypted backup: %s\n' "$remote_bundle"

if [[ "${HETZNER_BACKUP_PRUNE_APPROVED:-}" == "YES" ]]; then
  find "$BACKUP_DIR" -maxdepth 1 -type f -name 'exaearn-*.bundle.tar.gz.age' -mtime "+$KEEP_DAYS" -delete
  find "$BACKUP_DIR" -maxdepth 1 -type f -name 'exaearn-*.bundle.tar.gz.age.sha256' -mtime "+$KEEP_DAYS" -delete
fi

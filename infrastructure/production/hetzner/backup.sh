#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

COMPOSE_DIR="${HETZNER_COMPOSE_DIR:-/srv/exaearn/current/infrastructure/production/backend}"
ENV_FILE="${HETZNER_BACKEND_ENV:-/srv/exaearn/backend.env}"
BACKUP_DIR="${HETZNER_BACKUP_DIR:-/srv/exaearn/backups}"
KEEP_DAYS="${HETZNER_BACKUP_KEEP_DAYS:-14}"
RCLONE_CONFIG="${RCLONE_CONFIG:-/etc/exaearn/secrets/rclone.conf}"
PROJECT_NAME="exaearn-production"
SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
PHASE="initialization"

set_phase() {
  PHASE="$1"
  printf 'backup_event=phase timestamp=%s phase=%s status=started\n' \
    "$(date -u +%FT%TZ)" "$PHASE" >&2
}

phase_passed() {
  printf 'backup_event=phase timestamp=%s phase=%s status=passed\n' \
    "$(date -u +%FT%TZ)" "$PHASE" >&2
}

fail_backup() {
  local status="$1"
  local reason="$2"
  printf 'backup_event=failed timestamp=%s phase=%s exit_code=%s reason=%s\n' \
    "$(date -u +%FT%TZ)" "$PHASE" "$status" "$reason" >&2
  exit "$status"
}

on_backup_error() {
  local status="$?"
  trap - ERR
  printf 'backup_event=failed timestamp=%s phase=%s exit_code=%s\n' \
    "$(date -u +%FT%TZ)" "$PHASE" "$status" >&2
  exit "$status"
}
trap on_backup_error ERR
set_phase initialization

if [[ "$EUID" -ne 0 ]]; then
  fail_backup 2 "backup process is not running as root"
fi
if [[ ! -r "$ENV_FILE" || -L "$ENV_FILE" || -L "$(dirname "$ENV_FILE")" ]]; then
  fail_backup 2 "backend environment file is missing, unreadable, or symlinked"
fi
if [[ "$(stat -c '%U:%a' "$ENV_FILE")" != "root:600" \
  || "$(stat -c '%U:%a' "$(dirname "$ENV_FILE")")" != "root:700" ]]; then
  fail_backup 2 "backend environment file permissions are unsafe"
fi

REPLACEMENT_EMPTY_MODE=false
if [[ "${1:-}" == "--replacement-empty" ]]; then
  REPLACEMENT_EMPTY_MODE=true
elif [[ $# -ne 0 ]]; then
  fail_backup 2 "unsupported backup argument"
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

DB_DATABASE="$(read_env_setting DB_DATABASE)"
if [[ "$REPLACEMENT_EMPTY_MODE" == "true" ]]; then
  if [[ "$(read_env_setting EXAEARN_DATABASE_REPLACEMENT_APPROVED 2>/dev/null)" != "YES" ]]; then
    fail_backup 2 "database replacement approval is missing"
  fi
  if [[ -L "$BACKUP_DIR" || -L "$(dirname "$BACKUP_DIR")" ]]; then
    fail_backup 2 "backup directory or its parent is a symlink"
  fi
  install -d -o root -g root -m 700 "$BACKUP_DIR"
  cd "$COMPOSE_DIR"
  export BACKEND_ENV_FILE="$ENV_FILE"
  compose() {
    docker compose --env-file "$ENV_FILE" -f compose.yaml "$@"
  }
  compose config --quiet
  postgres_container="$(compose ps -q postgres)"
  if [[ -z "$postgres_container" || "$postgres_container" == *$'\n'* ]]; then
    fail_backup 2 "expected exactly one PostgreSQL container"
  fi
  application_table_count="$(
    compose exec -T postgres sh -c \
      'exec psql -X -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atqc \
        "SELECT count(*) FROM pg_tables WHERE schemaname NOT IN (chr(39)||chr(112)||chr(103)||chr(95)||chr(99)||chr(97)||chr(116)||chr(97)||chr(108)||chr(111)||chr(103)||chr(39),chr(39)||chr(105)||chr(110)||chr(102)||chr(111)||chr(114)||chr(109)||chr(97)||chr(116)||chr(105)||chr(111)||chr(110)||chr(95)||chr(115)||chr(99)||chr(104)||chr(101)||chr(109)||chr(97)||chr(39));"'
  )"
  if [[ "$application_table_count" != "0" ]]; then
    fail_backup 2 "replacement empty-database backup refused: application tables are present"
  fi
  timestamp="$(date -u +%Y%m%dT%H%M%SZ)"
  dump_name="exaearn-${timestamp}-replacement-empty-$$.dump"
  dump_path="$BACKUP_DIR/$dump_name"
  compose exec -T postgres sh -c \
    'exec pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom --no-owner --no-acl' \
    > "$dump_path"
  chmod 600 "$dump_path"
  test -s "$dump_path"
  (cd "$BACKUP_DIR" && sha256sum "$dump_name") > "$dump_path.sha256"
  chmod 600 "$dump_path.sha256"
  printf 'replacement_backup=%s\n' "$dump_name"
  exit 0
fi

REMOTE="$(read_env_setting HETZNER_BACKUP_REMOTE)"
RECIPIENT="$(read_env_setting HETZNER_BACKUP_AGE_RECIPIENT)"
if [[ ! "$RECIPIENT" =~ ^age1[0-9a-z]+$ ]]; then
  fail_backup 2 "HETZNER_BACKUP_AGE_RECIPIENT is not a valid public recipient"
fi
if [[ -L /etc/exaearn || -L /etc/exaearn/secrets || -L "$RCLONE_CONFIG" \
  || ! -r "$RCLONE_CONFIG" \
  || "$(stat -c '%U:%a' /etc/exaearn)" != "root:700" \
  || "$(stat -c '%U:%a' "$(dirname "$RCLONE_CONFIG")")" != "root:700" \
  || "$(stat -c '%U:%a' "$RCLONE_CONFIG")" != "root:600" \
  ]]; then
  fail_backup 2 "rclone configuration permissions are unsafe"
fi
for command_name in age docker grep python3 rclone sha256sum stat tar; do
  if ! command -v "$command_name" >/dev/null 2>&1; then
    fail_backup 2 "required command is unavailable: $command_name"
  fi
done
if [[ ! "$KEEP_DAYS" =~ ^[1-9][0-9]*$ ]]; then
  fail_backup 2 "HETZNER_BACKUP_KEEP_DAYS must be a positive integer"
fi
if [[ "${HETZNER_BACKUP_PRUNE_APPROVED:-}" != "" \
  && "${HETZNER_BACKUP_PRUNE_APPROVED:-}" != "YES" ]]; then
  fail_backup 2 "HETZNER_BACKUP_PRUNE_APPROVED must be YES or unset"
fi

if [[ -L "$BACKUP_DIR" || -L "$(dirname "$BACKUP_DIR")" ]]; then
  fail_backup 2 "backup directory or its parent is a symlink"
fi
install -d -o root -g root -m 700 "$BACKUP_DIR"
if [[ "$(stat -c '%U:%a' "$BACKUP_DIR")" != "root:700" \
  || "$(stat -c '%U:%a' "$(dirname "$BACKUP_DIR")")" != "root:700" ]]; then
  fail_backup 2 "backup directory ownership or permissions are unsafe"
fi
timestamp="$(date -u +%Y%m%dT%H%M%SZ)"
bundle_name="exaearn-${timestamp}-$$.bundle.tar.gz.age"
bundle_path="$BACKUP_DIR/$bundle_name"
work_dir="$(mktemp -d "$BACKUP_DIR/.exaearn-backup-${timestamp}-XXXXXX")"
payload_dir="$work_dir/payload"
mkdir -m 700 "$payload_dir"
trap 'rm -rf -- "$work_dir"' EXIT

cd "$COMPOSE_DIR"
COMPOSE_DIR="$(pwd -P)"
RELEASE_ROOT="$(cd -- "$COMPOSE_DIR/../../.." && pwd -P)"
SCRIPT_RELEASE_ROOT="$(cd -- "$SCRIPT_DIR/../../.." && pwd -P)"
if [[ "$RELEASE_ROOT" != "$SCRIPT_RELEASE_ROOT" ]]; then
  fail_backup 2 "backup script and Compose configuration are from different releases"
fi
MIGRATION_SOURCE_ROOT="$RELEASE_ROOT"
if [[ -L /srv/exaearn/current ]]; then
  ACTIVE_COMPOSE_DIR="$(readlink -e -- /srv/exaearn/current/infrastructure/production/backend || true)"
  if [[ -n "$ACTIVE_COMPOSE_DIR" && "$COMPOSE_DIR" != "$ACTIVE_COMPOSE_DIR" ]]; then
    ACTIVE_RELEASE_ROOT="$(cd -- "$ACTIVE_COMPOSE_DIR/../../.." 2>/dev/null && pwd -P || true)"
    if [[ -n "$ACTIVE_RELEASE_ROOT" ]]; then
      MIGRATION_SOURCE_ROOT="$ACTIVE_RELEASE_ROOT"
    fi
  fi
fi
API_MIGRATIONS_DIR="$MIGRATION_SOURCE_ROOT/backend/api-gateway/database/migrations"
REWARD_MIGRATIONS_DIR="$MIGRATION_SOURCE_ROOT/backend/services/reward-service/database/migrations"
if [[ ! -d "$API_MIGRATIONS_DIR" || ! -d "$REWARD_MIGRATIONS_DIR" ]]; then
  fail_backup 2 "active release migration sources are missing"
fi
export BACKEND_ENV_FILE="$ENV_FILE"
compose() {
  docker compose --env-file "$ENV_FILE" -f compose.yaml "$@"
}

get_single_compose_container() {
  local service="$1"
  local container_ids
  container_ids="$(compose ps -q "$service")"
  if [[ -z "$container_ids" || "$container_ids" == *$'\n'* ]]; then
    fail_backup 2 "expected exactly one Compose container for $service"
  fi
  printf '%s' "$container_ids"
}

assert_compose_container() {
  local container_id="$1"
  local service="$2"
  local state project actual_service working_dir config_files
  state="$(docker inspect --format '{{.State.Running}}' "$container_id")"
  project="$(docker inspect --format '{{ index .Config.Labels "com.docker.compose.project" }}' "$container_id")"
  actual_service="$(docker inspect --format '{{ index .Config.Labels "com.docker.compose.service" }}' "$container_id")"
  working_dir="$(docker inspect --format '{{ index .Config.Labels "com.docker.compose.project.working_dir" }}' "$container_id")"
  config_files="$(docker inspect --format '{{ index .Config.Labels "com.docker.compose.project.config_files" }}' "$container_id")"
  if [[ "$state" != "true" || "$project" != "$PROJECT_NAME" \
    || "$actual_service" != "$service" || "$working_dir" != /* \
    || "$working_dir" != */infrastructure/production/backend \
    || "$config_files" != "$working_dir/compose.yaml" ]]; then
    fail_backup 2 "runtime container failed Compose service or release provenance checks: $service"
  fi
  printf '%s\n%s' "$working_dir" "$config_files"
}

POSTGRES_CONTAINER="$(get_single_compose_container postgres)"
redis_container="$(get_single_compose_container redis)"
postgres_provenance="$(assert_compose_container "$POSTGRES_CONTAINER" postgres)"
redis_provenance="$(assert_compose_container "$redis_container" redis)"
if [[ "$postgres_provenance" != "$redis_provenance" ]]; then
  fail_backup 2 "PostgreSQL and Redis are running from different Compose releases"
fi
docker inspect --format '{{json .Config.Labels}}' "$POSTGRES_CONTAINER" \
  > "$work_dir/postgres-labels.json"
docker inspect --format '{{json .Config.Labels}}' "$redis_container" \
  > "$work_dir/redis-labels.json"

capture_database_metadata() {
  local destination="$1"
  compose exec -T postgres sh -c \
    'exec psql -X -q -A -t -v ON_ERROR_STOP=1 -v "expected_database=$POSTGRES_DB" -U "$POSTGRES_USER" -d "$POSTGRES_DB" -f -' \
    < "$COMPOSE_DIR/backup-preflight.sql" > "$destination"
}

set_phase postgres_completeness_preflight
capture_database_metadata "$work_dir/database-metadata.before.json"
python3 "$SCRIPT_DIR/write_backup_manifest.py" --verify-migrations \
  "$work_dir/database-metadata.before.json" \
  "$API_MIGRATIONS_DIR" \
  "$REWARD_MIGRATIONS_DIR"
python3 "$SCRIPT_DIR/write_backup_manifest.py" --verify-schema-catalog \
  "$work_dir/database-metadata.before.json" \
  "$COMPOSE_DIR/schema-catalog-postgresql16.json"
phase_passed

set_phase postgres_dump
compose exec -T postgres sh -c \
  'exec pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom --no-owner --no-acl' \
  > "$payload_dir/database.dump"
test -s "$payload_dir/database.dump"
compose exec -T postgres sh -c \
  'exec pg_dumpall -U "$POSTGRES_USER" --globals-only --no-role-passwords' \
  > "$payload_dir/globals.sql"
test -s "$payload_dir/globals.sql"
docker cp "$payload_dir/database.dump" "$POSTGRES_CONTAINER:/tmp/exaearn-database.dump"
compose exec -T postgres pg_restore --list /tmp/exaearn-database.dump \
  > "$work_dir/database.toc"
for toc_entry in \
  "TABLE public migrations" \
  "TABLE public ledger_transactions" \
  "TABLE reward_service reward_migrations" \
  "TABLE reward_service daily_checkins" \
  "TABLE reward_service user_points"; do
  if ! grep -Fq "$toc_entry" "$work_dir/database.toc"; then
    fail_backup 1 "custom dump is missing required TOC entry: $toc_entry"
  fi
done
compose exec -T postgres rm -f /tmp/exaearn-database.dump
capture_database_metadata "$work_dir/database-metadata.after.json"
if ! cmp -s "$work_dir/database-metadata.before.json" "$work_dir/database-metadata.after.json"; then
  fail_backup 1 "database schema or migration history changed while the dump was captured"
fi
phase_passed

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

set_phase application_storage_archives
copy_volume_archive api api_storage /var/www/html/storage/app api-storage.tar.gz
copy_volume_archive reward-api reward_storage /var/www/html/storage/app reward-storage.tar.gz
copy_volume_archive caddy caddy_data /data caddy-data.tar.gz
copy_volume_archive caddy caddy_config /config caddy-config.tar.gz
phase_passed

set_phase recovery_configuration_capture
for config in \
  "compose.yaml:production-compose.yaml" \
  "Caddyfile:production-caddy.conf" \
  "nginx.conf:production-nginx.conf" \
  "reward-nginx.conf:production-reward-nginx.conf" \
  "postgres-init.sql:production-postgres-init.sql" \
  "postgres-check-reward-role.sql:production-postgres-reward-check.sql" \
  "postgres-reward-grants.sql:production-postgres-reward-grants.sql" \
  "financial-invariants.sql:production-financial-invariants.sql" \
  "backup-preflight.sql:production-backup-preflight.sql" \
  "schema-catalog-postgresql16.json:production-schema-catalog-postgresql16.json"; do
  source_name="${config%%:*}"
  backup_name="${config#*:}"
  if [[ ! -r "$COMPOSE_DIR/$source_name" || -L "$COMPOSE_DIR/$source_name" ]]; then
    fail_backup 2 "required non-secret recovery configuration is missing or unsafe: $source_name"
  fi
  cp -- "$COMPOSE_DIR/$source_name" "$payload_dir/$backup_name"
done
phase_passed

set_phase redis_snapshot
compose exec -T redis sh -c \
  'REDISCLI_AUTH="$REDIS_PASSWORD" redis-cli --raw INFO keyspace' \
  > "$work_dir/redis-keyspace.info"
redis_keyspace_observed_at="$(date -u +%FT%TZ)"
compose exec -T redis sh -c \
  'REDISCLI_AUTH="$REDIS_PASSWORD" redis-cli --raw CONFIG GET databases' \
  > "$work_dir/redis-database-count.txt"
compose exec -T redis sh -c \
  'REDISCLI_AUTH="$REDIS_PASSWORD" redis-cli --rdb /tmp/exaearn-backup.rdb'
docker cp "$redis_container:/tmp/exaearn-backup.rdb" "$payload_dir/redis.rdb"
compose exec -T redis redis-check-rdb /tmp/exaearn-backup.rdb
compose exec -T redis rm -f /tmp/exaearn-backup.rdb
test -s "$payload_dir/redis.rdb"
phase_passed

set_phase manifest_creation
python3 "$SCRIPT_DIR/write_backup_manifest.py" \
  "$payload_dir" \
  "$work_dir/database-metadata.before.json" \
  "$work_dir/redis-keyspace.info" \
  "$work_dir/redis-database-count.txt" \
  "$work_dir/postgres-labels.json" \
  "$work_dir/redis-labels.json" \
  "$POSTGRES_CONTAINER" \
  "$redis_container" \
  "$COMPOSE_DIR" \
  "$redis_keyspace_observed_at" \
  "$API_MIGRATIONS_DIR" \
  "$REWARD_MIGRATIONS_DIR"
phase_passed

payload_files=(
  database.dump
  globals.sql
  api-storage.tar.gz
  reward-storage.tar.gz
  caddy-data.tar.gz
  caddy-config.tar.gz
  redis.rdb
  production-compose.yaml
  production-caddy.conf
  production-nginx.conf
  production-reward-nginx.conf
  production-postgres-init.sql
  production-postgres-reward-check.sql
  production-postgres-reward-grants.sql
  production-financial-invariants.sql
  production-backup-preflight.sql
  production-schema-catalog-postgresql16.json
  backup-manifest.json
)

set_phase payload_checksums
(cd "$payload_dir" && sha256sum "${payload_files[@]}" > SHA256SUMS)
chmod 600 "$payload_dir"/*
phase_passed
bundle_plain="$work_dir/$bundle_name.plain"
bundle_encrypted="$work_dir/$bundle_name"

set_phase archive_and_encryption
tar -czf "$bundle_plain" -C "$payload_dir" "${payload_files[@]}" SHA256SUMS
tar -tzf "$bundle_plain" >/dev/null
age -r "$RECIPIENT" -o "$bundle_encrypted" "$bundle_plain"
chmod 600 "$bundle_encrypted"
test -s "$bundle_encrypted"
if [[ "$(head -c 21 "$bundle_encrypted")" != "age-encryption.org/v1" ]]; then
  fail_backup 1 "encrypted backup does not have the expected age format"
fi
phase_passed

set_phase local_checksum_creation
mv -- "$bundle_encrypted" "$bundle_path"
(cd "$BACKUP_DIR" && sha256sum "$bundle_name" > "$bundle_name.sha256")
chmod 600 "$bundle_path" "$bundle_path.sha256"
if ! (cd "$BACKUP_DIR" && sha256sum -c "$bundle_name.sha256" >/dev/null); then
  fail_backup 1 "local encrypted bundle checksum sidecar validation failed"
fi
bundle_sha256="$(sha256sum "$bundle_path" | awk '{ print $1 }')"
sidecar_sha256="$(awk 'NR == 1 { print $1 }' "$bundle_path.sha256")"
if [[ ! "$bundle_sha256" =~ ^[0-9a-f]{64}$ || "$sidecar_sha256" != "$bundle_sha256" ]]; then
  fail_backup 1 "local encrypted bundle and checksum sidecar disagree"
fi
phase_passed

export RCLONE_CONFIG
remote_bundle="${REMOTE%/}/$(basename "$bundle_path")"
remote_checksum="${remote_bundle}.sha256"
verified_bundle="$work_dir/$bundle_name.remote"
verified_checksum="$work_dir/$bundle_name.sha256.remote"
set_phase remote_bundle_upload
rclone copyto --immutable "$bundle_path" "$remote_bundle"
rclone copyto "$remote_bundle" "$verified_bundle"
phase_passed

set_phase remote_checksum_upload
rclone copyto --immutable "$bundle_path.sha256" "$remote_checksum"
rclone copyto "$remote_checksum" "$verified_checksum"
phase_passed

set_phase remote_readback_verification
python3 "$SCRIPT_DIR/verify_backup_readback.py" \
  "$bundle_path" "$bundle_path.sha256" "$verified_bundle" "$verified_checksum"
phase_passed

printf 'Created encrypted database, Redis, API, reward, and Caddy state backup: %s\n' "$bundle_path"
printf 'Verified off-site encrypted backup: %s\n' "$remote_bundle"

if [[ "${HETZNER_BACKUP_PRUNE_APPROVED:-}" == "YES" ]]; then
  set_phase approved_local_pruning
  find "$BACKUP_DIR" -maxdepth 1 -type f -name 'exaearn-*.bundle.tar.gz.age' -mtime "+$KEEP_DAYS" -delete
  find "$BACKUP_DIR" -maxdepth 1 -type f -name 'exaearn-*.bundle.tar.gz.age.sha256' -mtime "+$KEEP_DAYS" -delete
  phase_passed
fi

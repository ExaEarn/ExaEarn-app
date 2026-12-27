#!/usr/bin/env bash
set -euo pipefail
umask 077

if [[ "${EXAEARN_RESTORE_DRILL_APPROVED:-}" != "YES" ]]; then
  echo "Refusing restore drill without EXAEARN_RESTORE_DRILL_APPROVED=YES." >&2
  exit 2
fi
if [[ $# -ne 1 || "$1" != /* ]]; then
  echo "Usage: restore-drill.sh /absolute/path/to/encrypted-backup.bundle.tar.gz.age" >&2
  exit 2
fi

BUNDLE_FILE="$1"
IDENTITY_FILE="${HETZNER_BACKUP_IDENTITY_FILE:-}"
SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
POSTGRES_IMAGE="postgres:16-alpine@sha256:e7642ac3e515e24afb33f63eb6a21f3326e4c0ae6110129f5ef206ee48502c93"
REDIS_IMAGE="redis:7-alpine@sha256:7f7d30b7fdd09467bac58198a1f166dd69789d348d4fe859cccb20e0cf287fbe"
suffix="$$-$(date -u +%Y%m%d%H%M%S)"
POSTGRES_CONTAINER="exaearn-restore-drill-pg-$suffix"
REDIS_CONTAINER="exaearn-restore-drill-redis-$suffix"
DRILL_DIR=""

for command_name in age docker python3 realpath sha256sum stat; do
  if ! command -v "$command_name" >/dev/null 2>&1; then
    echo "Required command is unavailable: $command_name" >&2
    exit 2
  fi
done
if [[ ! -r "$BUNDLE_FILE" || -L "$BUNDLE_FILE" || ! -r "$BUNDLE_FILE.sha256" ]]; then
  echo "Encrypted backup or its mandatory checksum is missing or unsafe." >&2
  exit 2
fi
if [[ -e /srv/exaearn/backend.env ]]; then
  echo "Refusing restore drill on the production server; use an off-host recovery workstation." >&2
  exit 2
fi
IDENTITY_DIR="$(dirname -- "$IDENTITY_FILE")"
if [[ "$IDENTITY_FILE" != /* || ! -r "$IDENTITY_FILE" || ! -f "$IDENTITY_FILE" \
  || -L "$IDENTITY_FILE" || -L "$IDENTITY_DIR" \
  || "$(realpath -e -- "$IDENTITY_FILE")" != "$IDENTITY_FILE" \
  || "$(stat -c '%u:%a' "$IDENTITY_DIR")" != "$(id -u):700" \
  || "$(stat -c '%u:%a' "$IDENTITY_FILE")" != "$(id -u):600" ]]; then
  echo "Set HETZNER_BACKUP_IDENTITY_FILE to a canonical, owner-only mode-600 identity in an owner-only mode-700 directory on the recovery workstation." >&2
  exit 2
fi
(
  cd "$(dirname "$BUNDLE_FILE")"
  sha256sum -c "$(basename "$BUNDLE_FILE").sha256"
)

DRILL_DIR="$(mktemp -d /tmp/exaearn-restore-drill-XXXXXX)"
chmod 700 "$DRILL_DIR"
mkdir -m 700 "$DRILL_DIR/payload"
cleanup() {
  if docker container inspect "$REDIS_CONTAINER" >/dev/null 2>&1; then
    docker rm -f "$REDIS_CONTAINER" >/dev/null
  fi
  if docker container inspect "$POSTGRES_CONTAINER" >/dev/null 2>&1; then
    docker rm -f "$POSTGRES_CONTAINER" >/dev/null
  fi
  if [[ -n "$DRILL_DIR" ]]; then
    rm -rf -- "$DRILL_DIR"
  fi
}
trap cleanup EXIT

age -d -i "$IDENTITY_FILE" -o "$DRILL_DIR/backup.tar.gz" "$BUNDLE_FILE"
python3 "$SCRIPT_DIR/safe_extract_backup_bundle.py" "$DRILL_DIR/backup.tar.gz" "$DRILL_DIR/payload"

api_extract="$DRILL_DIR/api-storage"
reward_extract="$DRILL_DIR/reward-storage"
caddy_data_extract="$DRILL_DIR/caddy-data"
caddy_config_extract="$DRILL_DIR/caddy-config"
mkdir -m 700 "$api_extract" "$reward_extract" "$caddy_data_extract" "$caddy_config_extract"
python3 "$SCRIPT_DIR/safe_extract_storage_archive.py" \
  "$DRILL_DIR/payload/api-storage.tar.gz" "$api_extract"
python3 "$SCRIPT_DIR/safe_extract_storage_archive.py" \
  "$DRILL_DIR/payload/reward-storage.tar.gz" "$reward_extract"
python3 "$SCRIPT_DIR/safe_extract_storage_archive.py" \
  "$DRILL_DIR/payload/caddy-data.tar.gz" "$caddy_data_extract"
python3 "$SCRIPT_DIR/safe_extract_storage_archive.py" \
  "$DRILL_DIR/payload/caddy-config.tar.gz" "$caddy_config_extract"

mkdir -m 755 "$DRILL_DIR/redis-data"
cp -- "$DRILL_DIR/payload/redis.rdb" "$DRILL_DIR/redis-data/dump.rdb"
chmod 644 "$DRILL_DIR/redis-data/dump.rdb"
docker create --name "$REDIS_CONTAINER" --network none \
  --mount "type=bind,src=$DRILL_DIR/redis-data,dst=/data" \
  "$REDIS_IMAGE" redis-server --dir /data --dbfilename dump.rdb --appendonly no --save "" >/dev/null
docker start "$REDIS_CONTAINER" >/dev/null
redis_ready=0
for attempt in $(seq 1 30); do
  if docker exec "$REDIS_CONTAINER" redis-cli ping 2>/dev/null | grep -qx PONG; then
    redis_ready=1
    break
  fi
  sleep 1
done
if [[ "$redis_ready" != "1" ]]; then
  echo "Disposable Redis could not load the saved snapshot." >&2
  exit 1
fi

docker run -d --rm --name "$POSTGRES_CONTAINER" --network none \
  -e POSTGRES_PASSWORD=restore-drill-only \
  "$POSTGRES_IMAGE" >/dev/null
postgres_ready=0
for attempt in $(seq 1 30); do
  if docker exec "$POSTGRES_CONTAINER" pg_isready -U postgres >/dev/null 2>&1; then
    postgres_ready=1
    break
  fi
  sleep 1
done
if [[ "$postgres_ready" != "1" ]]; then
  echo "Disposable PostgreSQL 16 did not become ready." >&2
  exit 1
fi

docker exec -i "$POSTGRES_CONTAINER" psql -v ON_ERROR_STOP=1 -U postgres -d postgres -f - \
  < "$DRILL_DIR/payload/globals.sql"
DRILL_DB="exaearn_restore_${suffix//-/_}"
docker exec "$POSTGRES_CONTAINER" createdb -U postgres "$DRILL_DB"
docker exec -i "$POSTGRES_CONTAINER" pg_restore --exit-on-error --no-owner --no-acl \
  -U postgres -d "$DRILL_DB" - < "$DRILL_DIR/payload/database.dump"
docker exec -i "$POSTGRES_CONTAINER" psql -X -q -A -t -v ON_ERROR_STOP=1 \
  -v "expected_database=$DRILL_DB" -U postgres -d "$DRILL_DB" -f - \
  < "$DRILL_DIR/payload/production-backup-preflight.sql" \
  > "$DRILL_DIR/restored-database-metadata.json"
python3 "$SCRIPT_DIR/write_backup_manifest.py" --verify-restored-history \
  "$DRILL_DIR/payload/backup-manifest.json" \
  "$DRILL_DIR/restored-database-metadata.json" \
  "$DRILL_DIR/payload/production-schema-catalog-postgresql16.json"
docker exec -i "$POSTGRES_CONTAINER" psql -v ON_ERROR_STOP=1 -U postgres -d "$DRILL_DB" -f - \
  < "$DRILL_DIR/payload/production-financial-invariants.sql"
restored_tables="$(docker exec "$POSTGRES_CONTAINER" psql -At -U postgres -d "$DRILL_DB" \
  -c "select count(*) from pg_tables where schemaname not in ('pg_catalog', 'information_schema');")"
if [[ ! "$restored_tables" =~ ^[1-9][0-9]*$ ]]; then
  echo "Restore drill failed: expected restored tables, got '$restored_tables'." >&2
  exit 1
fi
redis_keyspace="$(docker exec "$REDIS_CONTAINER" redis-cli --raw INFO keyspace \
  | grep -E '^db[0-9]+:' || true)"
if [[ -z "$redis_keyspace" ]]; then
  redis_keyspace="no keys in any logical database"
fi

printf 'Disposable PostgreSQL 16 restore, full migration-history, and financial-invariant checks passed (%s tables).\n' "$restored_tables"
printf 'Disposable Redis snapshot loaded; restored keyspace counts: %s\n' "${redis_keyspace//$'\n'/; }"
printf 'API, reward, and Caddy state archives were safely extracted.\n'

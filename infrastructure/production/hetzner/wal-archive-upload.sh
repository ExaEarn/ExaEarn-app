#!/usr/bin/env bash
set -euo pipefail
umask 077

SOURCE_DIR="${HETZNER_WAL_ARCHIVE_SOURCE:-}"
REMOTE="${HETZNER_BACKUP_REMOTE:-}"
RECIPIENT="${HETZNER_BACKUP_AGE_RECIPIENT:-}"
RCLONE_CONFIG="${RCLONE_CONFIG:-/etc/exaearn/secrets/rclone.conf}"
ENCRYPTED_DIR="${HETZNER_WAL_ENCRYPTED_DIR:-/srv/exaearn/wal-encrypted}"
WAL_ENV_FILE="/etc/exaearn/wal-archive.env"

if [[ "$EUID" -ne 0 ]]; then
  echo "WAL archive upload must run as root to read the PostgreSQL archive volume." >&2
  exit 2
fi
if [[ -z "$SOURCE_DIR" || -z "$REMOTE" || ! "$RECIPIENT" =~ ^age1[0-9a-z]+$ ]]; then
  echo "WAL archive source, off-site remote, and age recipient are required." >&2
  exit 2
fi
if [[ ! -d "$SOURCE_DIR" || -L "$SOURCE_DIR" ]]; then
  echo "WAL archive source must be an existing real directory." >&2
  exit 2
fi
if [[ ! -r "$WAL_ENV_FILE" || -L /etc/exaearn || -L "$WAL_ENV_FILE" \
  || "$(stat -c '%U:%a' /etc/exaearn)" != "root:700" \
  || "$(stat -c '%U:%a' "$(dirname "$WAL_ENV_FILE")")" != "root:700" \
  || "$(stat -c '%U:%a' "$WAL_ENV_FILE")" != "root:600" ]]; then
  echo "WAL archive environment must be a root-owned mode-600 file in a root-owned mode-700 directory." >&2
  exit 2
fi
if [[ -L /etc/exaearn || -L /etc/exaearn/secrets || -L "$RCLONE_CONFIG" \
  || ! -r "$RCLONE_CONFIG" \
  || "$(stat -c '%U:%a' "$(dirname "$RCLONE_CONFIG")")" != "root:700" \
  || "$(stat -c '%U:%a' "$RCLONE_CONFIG")" != "root:600" ]]; then
  echo "rclone configuration must be a root-owned mode-600 file in a root-owned mode-700 directory." >&2
  exit 2
fi
for command_name in age rclone sha256sum stat; do
  if ! command -v "$command_name" >/dev/null 2>&1; then
    echo "Required command is unavailable: $command_name" >&2
    exit 2
  fi
done

install -d -o root -g root -m 700 "$ENCRYPTED_DIR"
export RCLONE_CONFIG
shopt -s nullglob
for wal_file in "$SOURCE_DIR"/*; do
  if [[ -L "$wal_file" || ! -f "$wal_file" ]]; then
    echo "Refusing non-regular WAL archive entry: $wal_file" >&2
    exit 2
  fi
  name="$(basename "$wal_file")"
  if [[ ! "$name" =~ ^[[:xdigit:]]{24}(\.history)?$ ]]; then
    echo "Refusing unexpected WAL archive filename: $name" >&2
    exit 2
  fi

  encrypted_temp="$(mktemp "$ENCRYPTED_DIR/.${name}.XXXXXX")"
  checksum_temp="$(mktemp "$ENCRYPTED_DIR/.${name}.sha256.XXXXXX")"
  trap 'rm -f -- "$encrypted_temp" "$checksum_temp"' EXIT
  age -r "$RECIPIENT" -o "$encrypted_temp" "$wal_file"
  chmod 600 "$encrypted_temp"
  sha256sum "$encrypted_temp" | awk '{ print $1 }' > "$checksum_temp"
  chmod 600 "$checksum_temp"

  remote_file="${REMOTE%/}/wal/${name}.age"
  remote_checksum="${remote_file}.sha256"
  if ! rclone check --download "$encrypted_temp" "$remote_file" >/dev/null 2>&1; then
    rclone copyto --immutable "$encrypted_temp" "$remote_file"
    rclone check --download "$encrypted_temp" "$remote_file"
  fi
  if ! rclone check --download "$checksum_temp" "$remote_checksum" >/dev/null 2>&1; then
    rclone copyto --immutable "$checksum_temp" "$remote_checksum"
    rclone check --download "$checksum_temp" "$remote_checksum"
  fi
  rm -f -- "$wal_file"
  rm -f -- "$encrypted_temp" "$checksum_temp"
  trap - EXIT
done

#!/usr/bin/env bash
set -euo pipefail

load_reward_db_password() {
  local env_file="$1"
  local secret_file

  DB_DATABASE="$(awk -F= '$1 == "DB_DATABASE" { print substr($0, index($0, "=") + 1); exit }' "$env_file")"
  if [[ ! "$DB_DATABASE" =~ ^[A-Za-z0-9_][A-Za-z0-9_-]{0,62}$ ]]; then
    echo "DB_DATABASE must be a valid PostgreSQL database name." >&2
    return 2
  fi

  DB_REWARD_USERNAME="$(awk -F= '$1 == "DB_REWARD_USERNAME" { print substr($0, index($0, "=") + 1); exit }' "$env_file")"
  if [[ ! "$DB_REWARD_USERNAME" =~ ^[a-z_][a-z0-9_]{0,62}$ ]]; then
    echo "DB_REWARD_USERNAME must be a valid lowercase PostgreSQL role name." >&2
    return 2
  fi
  POSTGRES_ADMIN_USER="$(awk -F= '$1 == "POSTGRES_ADMIN_USER" { print substr($0, index($0, "=") + 1); exit }' "$env_file")"
  POSTGRES_ADMIN_USER="${POSTGRES_ADMIN_USER:-exaearn_admin}"
  if [[ ! "$POSTGRES_ADMIN_USER" =~ ^[a-z_][a-z0-9_]{0,62}$ ]]; then
    echo "POSTGRES_ADMIN_USER must be a valid lowercase PostgreSQL role name." >&2
    return 2
  fi

  secret_file="$(awk -F= '$1 == "REWARD_DB_PASSWORD_FILE" { print substr($0, index($0, "=") + 1); exit }' "$env_file")"
  if [[ "$secret_file" != "/etc/exaearn/secrets/reward_db_password" ]]; then
    echo "REWARD_DB_PASSWORD_FILE must use the provisioned root-only secret path." >&2
    return 2
  fi

  if [[ -L /etc/exaearn || -L /etc/exaearn/secrets || -L "$secret_file" \
    || ! -d /etc/exaearn/secrets || ! -r "$secret_file" \
    || "$(stat -c '%U:%a' /etc/exaearn)" != "root:700" \
    || "$(stat -c '%U:%a' /etc/exaearn/secrets)" != "root:700" \
    || "$(stat -c '%U:%a' "$secret_file")" != "root:600" ]]; then
    echo "Reward database password must be a root-owned mode-600 file in a root-owned mode-700 directory." >&2
    return 2
  fi
  export DB_DATABASE DB_REWARD_USERNAME POSTGRES_ADMIN_USER

  DB_REWARD_PASSWORD="$(< "$secret_file")"
  if [[ -z "$DB_REWARD_PASSWORD" ]]; then
    echo "Reward database password file is empty." >&2
    return 2
  fi
  export DB_REWARD_PASSWORD
}

validate_reward_environment() {
  local env_file="$1"
  local reward_env_file

  reward_env_file="$(awk -F= '$1 == "REWARD_ENV_FILE" { print substr($0, index($0, "=") + 1); exit }' "$env_file")"
  if [[ "$reward_env_file" != "/etc/exaearn/secrets/reward.env" ]]; then
    echo "REWARD_ENV_FILE must use the provisioned root-only secret path." >&2
    return 2
  fi

  if [[ -L /etc/exaearn || -L /etc/exaearn/secrets || -L "$reward_env_file" \
    || ! -d /etc/exaearn/secrets || ! -r "$reward_env_file" \
    || "$(stat -c '%U:%a' /etc/exaearn)" != "root:700" \
    || "$(stat -c '%U:%a' /etc/exaearn/secrets)" != "root:700" \
    || "$(stat -c '%U:%a' "$reward_env_file")" != "root:600" ]]; then
    echo "Reward environment must be a root-owned mode-600 file in a root-owned mode-700 directory." >&2
    return 2
  fi

  if ! awk -F= '
    /^[[:space:]]*#/ || /^[[:space:]]*$/ { next }
    {
      key = $1
      value = substr($0, index($0, "=") + 1)
      if (key !~ /^(APP_KEY|NODE_SERVICE_SECRET)$/) invalid = 1
      if (++count[key] > 1) invalid = 1
      if (value == "") invalid = 1
    }
    END {
      if (invalid || count["APP_KEY"] != 1 || count["NODE_SERVICE_SECRET"] != 1) exit 1
    }
  ' "$reward_env_file"; then
    echo "Reward environment must contain only its required allowlisted settings." >&2
    return 2
  fi

  local app_key_length
  app_key_length="$(awk -F= '$1 == "APP_KEY" { value = substr($0, index($0, "=") + 1); print length(value); exit }' "$reward_env_file")"
  if [[ ! "$app_key_length" =~ ^[0-9]+$ || "$app_key_length" -lt 32 ]]; then
    echo "Reward APP_KEY is missing or too short." >&2
    return 2
  fi

  local node_secret_length
  node_secret_length="$(awk -F= '$1 == "NODE_SERVICE_SECRET" { value = substr($0, index($0, "=") + 1); print length(value); exit }' "$reward_env_file")"
  if [[ ! "$node_secret_length" =~ ^[0-9]+$ || "$node_secret_length" -lt 16 ]]; then
    echo "Reward NODE_SERVICE_SECRET is missing or too short." >&2
    return 2
  fi
}

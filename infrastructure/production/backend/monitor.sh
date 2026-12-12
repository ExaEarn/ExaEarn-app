#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

read_env_value() {
  awk -F= -v key="$1" '$1 == key { count++; value = substr($0, index($0, "=") + 1) } END { if (count != 1) exit 1; print value }' backend.env
}

API_DOMAIN="${API_DOMAIN:-$(read_env_value API_DOMAIN)}"
CUSTODY_PRIVATE_IP="${CUSTODY_PRIVATE_IP:-$(read_env_value CUSTODY_PRIVATE_IP)}"
SECRETS_DIR="${SECRETS_DIR:-$(read_env_value SECRETS_DIR)}"

docker compose --env-file backend.env -f compose.yaml ps
curl --silent --show-error --fail "https://${API_DOMAIN:?set API_DOMAIN in backend.env}/up"
printf '\n'
curl --silent --show-error --fail \
  --cacert "${SECRETS_DIR:?set SECRETS_DIR in backend.env}/custody_server_ca.crt" \
  --cert "${SECRETS_DIR}/backend_client.crt" \
  --key "${SECRETS_DIR}/backend_client.key" \
  "https://${CUSTODY_PRIVATE_IP:?set CUSTODY_PRIVATE_IP in backend.env}:8443/v1/health"
printf '\n'

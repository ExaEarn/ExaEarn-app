#!/usr/bin/env bash
set -euo pipefail

if [[ "${EXAEARN_DEPLOY_APPROVED:-}" != "YES" ]]; then
  echo "Refusing deployment. Set EXAEARN_DEPLOY_APPROVED=YES only after change approval." >&2
  exit 2
fi

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

if ! awk -F= '$1 == "SECRETS_DIR" { count++; value = $2 } END { exit !(count == 1 && value != "") }' custody.env; then
  echo "Missing or duplicate SECRETS_DIR in custody.env." >&2
  exit 2
fi
secrets_dir="$(awk -F= '$1 == "SECRETS_DIR" { print substr($0, index($0, "=") + 1) }' custody.env)"
policy_file="${secrets_dir}/policy.json"
if [[ ! -r "$policy_file" ]] \
  || ! grep -Eq '"signing_enabled"[[:space:]]*:[[:space:]]*false' "$policy_file" \
  || grep -Eq '"signing_enabled"[[:space:]]*:[[:space:]]*true' "$policy_file" \
  || grep -Eq '"withdrawals_enabled"[[:space:]]*:[[:space:]]*true' "$policy_file"; then
  echo "Refusing deployment: custody signing and every network withdrawal must remain disabled." >&2
  exit 2
fi

docker compose --env-file custody.env -f compose.yaml config --quiet
docker compose --env-file custody.env -f compose.yaml build
docker compose --env-file custody.env -f compose.yaml up -d
docker compose --env-file custody.env -f compose.yaml ps

echo "Custody gateway is deployed with signing disabled. Verify private-IP-only binding and mTLS before connecting the backend."

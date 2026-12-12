#!/usr/bin/env bash
set -euo pipefail

if [[ "${EXAEARN_DEPLOY_APPROVED:-}" != "YES" ]]; then
  echo "Refusing deployment. Set EXAEARN_DEPLOY_APPROVED=YES only after change approval." >&2
  exit 2
fi

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

for required in APP_KEY APP_URL DB_PASSWORD REDIS_PASSWORD NODE_SERVICE_SECRET NODE_CORS_ORIGINS BASE_RPC_URL ETHEREUM_RPC_URL BSC_RPC_URL POLYGON_RPC_URL BITCOIN_RPC_URL SOLANA_RPC_URL XRPL_RPC_URL TRON_RPC_URL API_DOMAIN ACME_EMAIL CUSTODY_PRIVATE_IP; do
  if ! awk -F= -v key="$required" '$1 == key { count++; if ($2 == "") invalid = 1 } END { exit !(count == 1 && !invalid) }' backend.env; then
    echo "Missing required value for ${required} in backend.env." >&2
    exit 2
  fi
done

for safety_flag in CUSTODY_PRODUCTION_ENABLED FINANCIAL_SERVICES_ENABLED STAGING_WORKERS_ENABLED ETHEREUM_WITHDRAWAL_ENABLED BASE_WITHDRAWAL_ENABLED BSC_WITHDRAWAL_ENABLED POLYGON_WITHDRAWAL_ENABLED BITCOIN_WITHDRAWAL_ENABLED SOLANA_WITHDRAWAL_ENABLED XRPL_WITHDRAWAL_ENABLED TRON_WITHDRAWAL_ENABLED; do
  if ! awk -F= -v key="$safety_flag" '$1 == key { count++; if ($2 != "false") invalid = 1 } END { exit !(count == 1 && !invalid) }' backend.env; then
    echo "Refusing deployment: ${safety_flag} must be false in backend.env." >&2
    exit 2
  fi
done
if ! awk -F= '$1 == "CUSTODY_SIGNING_PROVIDER" { count++; if ($2 != "development_local") invalid = 1 } END { exit !(count == 1 && !invalid) }' backend.env; then
  echo "Refusing initial deployment: CUSTODY_SIGNING_PROVIDER must remain development_local." >&2
  exit 2
fi

docker compose --env-file backend.env -f compose.yaml config --quiet
docker compose --env-file backend.env -f compose.yaml build
docker compose --env-file backend.env -f compose.yaml up -d
docker compose --env-file backend.env -f compose.yaml ps

echo "Deployment started. Perform database migration, public health, backup, and custody-isolation checks from the runbook."

#!/usr/bin/env bash
set -euo pipefail

region="${AWS_REGION:-us-east-1}"
parameter_path="${SSM_PARAMETER_PATH:-/exaearn/production/app}"

aws sts get-caller-identity --region "$region" --output json >/dev/null
aws ssm get-parameters-by-path \
  --region "$region" \
  --path "$parameter_path" \
  --recursive \
  --with-decryption \
  --query 'Parameters[].Name' \
  --output json >/dev/null

for key in APP_ENV APP_DEBUG APP_KEY DB_PASSWORD REDIS_PASSWORD NODE_SERVICE_SECRET ETH_RPC_URL BASE_RPC_URL SOL_RPC_URL; do
  name="${parameter_path}/${key}"
  value="$(aws ssm get-parameter \
    --region "$region" \
    --name "$name" \
    --with-decryption \
    --query 'Parameter.Value' \
    --output text 2>/dev/null || true)"
  if [[ -z "$value" ]]; then
    echo "Missing production parameter: ${key}" >&2
    exit 2
  fi
  if [[ "$value" =~ ^\<|\byour_|\breplace_|changeme|placeholder ]] ; then
    echo "Placeholder production parameter: ${key}" >&2
    exit 2
  fi
done

app_env="$(aws ssm get-parameter --region "$region" --name "${parameter_path}/APP_ENV" --with-decryption --query 'Parameter.Value' --output text)"
app_debug="$(aws ssm get-parameter --region "$region" --name "${parameter_path}/APP_DEBUG" --with-decryption --query 'Parameter.Value' --output text)"
if [[ "$app_env" != "production" || "$app_debug" != "false" ]]; then
  echo "Unsafe APP_ENV/APP_DEBUG production parameters." >&2
  exit 2
fi

echo "Existing production SSM parameter validation passed."

#!/usr/bin/env bash
set -euo pipefail

destination="${PRODUCTION_ENV_FILE:-/srv/exaearn/backend.env}"
parameter_path="${SSM_PARAMETER_PATH:-/exaearn/production/app}"
tmp_json="$(mktemp /srv/exaearn/.ssm-env.XXXXXX)"
tmp_env="$(mktemp /srv/exaearn/.env.production.XXXXXX)"
mkdir -p "$(dirname "$destination")"
trap 'rm -f "$tmp_json" "$tmp_env"' EXIT
umask 077
if command -v python >/dev/null 2>&1; then PYTHON=python; elif command -v python3 >/dev/null 2>&1; then PYTHON=python3; else echo "Python 3 is required." >&2; exit 2; fi

aws ssm get-parameters-by-path \
  --region "${AWS_REGION:-us-east-1}" \
  --path "$parameter_path" \
  --recursive \
  --with-decryption \
  --query 'Parameters[].{Name:Name,Value:Value}' \
  --output json > "$tmp_json"

"$PYTHON" - "$tmp_json" "$tmp_env" "$parameter_path" <<'PY'
import json
import re
import sys

source, destination, parameter_path = sys.argv[1:]
prefix = parameter_path.rstrip("/") + "/"
with open(source, encoding="utf-8") as file:
    parameters = json.load(file)

values = {}
for parameter in parameters:
    name = parameter["Name"]
    if not name.startswith(prefix):
        raise SystemExit("Unexpected SSM parameter path")
    key = name[len(prefix):]
    if not re.fullmatch(r"[A-Z][A-Z0-9_]*", key):
        raise SystemExit("Invalid SSM environment parameter name")
    value = parameter["Value"]
    if value == "" or "\x00" in value:
        raise SystemExit(f"Empty or invalid SSM value for {key}")
    if re.search(r"(?i)^(<[^>]+>|your_|replace_|changeme|placeholder)", value):
        raise SystemExit(f"Placeholder SSM value for {key}")
    values[key] = value

required = {
    "APP_ENV": "production",
    "APP_DEBUG": "false",
}
for key, expected in required.items():
    if values.get(key) != expected:
        raise SystemExit(f"Required production setting missing or invalid: {key}")
for key in ("APP_KEY", "DB_PASSWORD", "REDIS_PASSWORD", "NODE_SERVICE_SECRET",
            "ETH_RPC_URL", "BASE_RPC_URL", "SOL_RPC_URL"):
    if key not in values:
        raise SystemExit(f"Required production secret missing: {key}")

with open(destination, "w", encoding="utf-8", newline="\n") as file:
    for key in sorted(values):
        value = values[key].replace("\\", "\\\\").replace('"', '\\"').replace("\r", "\\r").replace("\n", "\\n").replace("$", "$$")
        file.write(f'{key}="{value}"\n')
PY

test -s "$tmp_env"
chmod 600 "$tmp_env"
mv "$tmp_env" "$destination"
trap - EXIT
rm -f "$tmp_json"
printf 'Loaded production SSM parameters to %s (values not displayed).\n' "$destination"

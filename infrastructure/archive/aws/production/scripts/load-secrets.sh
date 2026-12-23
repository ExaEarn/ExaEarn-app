#!/usr/bin/env bash
set -euo pipefail

destination="/srv/exaearn/.env.production"
parameter_path="/exaearn/production/app"
tmp_json="$(mktemp /srv/exaearn/.ssm-env.XXXXXX)"
tmp_env="$(mktemp /srv/exaearn/.env.production.XXXXXX)"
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
import ipaddress
import re
import sys
from urllib.parse import quote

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
    if key == "_PYTHON_TEST":
        print(f"Warning: excluding {name} from the production environment; the SSM parameter is retained.", file=sys.stderr)
        continue
    if not re.fullmatch(r"[A-Z][A-Z0-9_]*", key):
        raise SystemExit("SSM environment parameter names must be direct uppercase keys")
    value = parameter["Value"]
    if "\x00" in value:
        raise SystemExit("SSM environment parameter contains an invalid NUL byte")
    if re.search(r"(?i)^(<[^>]+>|your_|replace_|changeme|placeholder)", value):
        raise SystemExit(f"Placeholder SSM environment parameter: {key}")
    values[key] = value

rpc_aliases = {
    "ETHEREUM_RPC_URL": "ETH_RPC_URL",
    "ETHEREUM_WSS_URL": "ETH_WSS_URL",
    "ETHEREUM_RPC_BACKUP": "ETH_RPC_BACKUP",
    "ETHEREUM_WSS_BACKUP": "ETH_WSS_BACKUP",
    "BSC_RPC_URL": "BNB_RPC_URL",
    "BSC_WSS_URL": "BNB_WSS_URL",
    "BSC_RPC_BACKUP": "BNB_RPC_BACKUP",
    "BSC_WSS_BACKUP": "BNB_WSS_BACKUP",
    "BITCOIN_RPC_URL": "BTC_RPC_URL",
    "BTC_RPC_BACKUP": "BTC_RPC_",
    "SOLANA_RPC_URL": "SOL_RPC_URL",
    "XRPL_RPC_URL": "XRP_RPC_URL",
}
for target, source_key in rpc_aliases.items():
    if target not in values and source_key in values:
        values[target] = values[source_key]

for key, expected in (("APP_ENV", "production"), ("APP_DEBUG", "false")):
    if values.get(key) != expected:
        raise SystemExit(f"Required production setting is missing or invalid: {key}")
for key in ("APP_KEY", "DB_DATABASE", "DB_USERNAME", "DB_PASSWORD", "REDIS_PASSWORD", "NODE_SERVICE_SECRET",
            "BASE_RPC_URL"):
    if key not in values or values[key] == "":
        raise SystemExit(f"Required production setting is missing: {key}")
for key in ("FINANCIAL_SERVICES_ENABLED", "STAGING_WORKERS_ENABLED",
            "CUSTODY_PRODUCTION_ENABLED", "BLOCKCHAIN_DEPOSIT_ENABLED",
            "BLOCKCHAIN_WITHDRAWAL_ENABLED", "BLOCKCHAIN_SWEEP_ENABLED",
            "BLOCKCHAIN_AUTO_CREDIT_ENABLED",
            "BLOCKCHAIN_EVENT_LISTENER_ENABLED",
            "BLOCKCHAIN_TRANSACTION_EXECUTION_ENABLED"):
    if values.get(key) != "false":
        raise SystemExit(f"Unsafe production safety setting: {key}")
trusted_proxy_values = values.get("TRUSTED_PROXIES", "")
try:
    trusted_proxies = [
        ipaddress.ip_network(value.strip(), strict=False)
        for value in trusted_proxy_values.split(",")
        if value.strip()
    ]
except ValueError as error:
    raise SystemExit("TRUSTED_PROXIES must contain valid IPv4/IPv6 CIDR ranges") from error
if not trusted_proxies:
    raise SystemExit("Required production setting is missing: TRUSTED_PROXIES")
if any(network.prefixlen == 0 for network in trusted_proxies):
    raise SystemExit("TRUSTED_PROXIES cannot include a catch-all CIDR")
values["TRUSTED_PROXIES"] = ",".join(str(network) for network in trusted_proxies)

values["REDIS_URL"] = f"redis://:{quote(values['REDIS_PASSWORD'], safe='')}@redis:6379"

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

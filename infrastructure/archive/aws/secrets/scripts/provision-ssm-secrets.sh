#!/usr/bin/env bash
set -euo pipefail

if [[ "${EXAEARN_PROVISION_APPROVED:-}" != "YES" ]]; then
  echo "Refusing secret provisioning. Set EXAEARN_PROVISION_APPROVED=YES only after an approved change." >&2
  exit 2
fi

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../../.." && pwd)"
SOURCE_ENV_FILES="${SOURCE_ENV_FILES:-$REPO_ROOT/.env.production.local,$REPO_ROOT/.env,$REPO_ROOT/backend/api-gateway/.env}"
REGION="${AWS_REGION:-us-east-1}"
PARAMETER_PATH="/exaearn/production/app"
allow_rotation="${ALLOW_ROTATION:-NO}"
rotation_approved="${EXAEARN_ROTATION_APPROVED:-NO}"

command -v aws >/dev/null 2>&1 || { echo "AWS CLI is required." >&2; exit 2; }
aws sts get-caller-identity --region "$REGION" --output json >/dev/null
export ALLOW_ROTATION="$allow_rotation" EXAEARN_ROTATION_APPROVED="$rotation_approved"
if command -v python >/dev/null 2>&1; then PYTHON=python; elif command -v python3 >/dev/null 2>&1; then PYTHON=python3; else echo "Python 3 is required." >&2; exit 2; fi
"$PYTHON" - "$SOURCE_ENV_FILES" "$REGION" <<'PY'
import json
import os
import re
import subprocess
import sys
import secrets
import base64
import ipaddress
import tempfile
from pathlib import Path

source_specs = [item.strip() for item in sys.argv[1].split(",") if item.strip()]
parameter_path = "/exaearn/production/app"
region = sys.argv[2]
kms_key_id = os.environ.get("SSM_KMS_KEY_ID", "").strip()
allow_rotation = os.environ.get("ALLOW_ROTATION", "NO")
rotation_approved = os.environ.get("EXAEARN_ROTATION_APPROVED", "NO")

if not re.fullmatch(
    rf"arn:aws:kms:{re.escape(region)}:552466033756:key/[0-9a-f]{{8}}-[0-9a-f]{{4}}-[0-9a-f]{{4}}-[0-9a-f]{{4}}-[0-9a-f]{{12}}",
    kms_key_id,
):
    raise SystemExit("Set SSM_KMS_KEY_ID to the approved production KMS key ARN for this region.")

allowed = {
    "APP_ENV", "APP_DEPLOYMENT_ENV", "APP_DEBUG",
    "APP_KEY", "APP_URL", "DB_DATABASE", "DB_USERNAME", "DB_PASSWORD", "REDIS_PASSWORD",
    "NODE_SERVICE_SECRET", "NODE_CORS_ORIGINS", "SECURITY_API_SIGNATURE_SECRET",
    "TRUSTED_PROXIES",
    "REWARD_ENGINE_SECRET", "WEBHOOK_SECRET", "NODE_WEBHOOK_SECRET",
    "ALCHEMY_API_KEY", "HELIUS_API_KEY", "CHAINSTACK_PROJECT_ID", "DATA_WALLET_API_KEY",
    "ETH_RPC_URL", "ETH_WSS_URL", "ETH_RPC_BACKUP", "ETH_WSS_BACKUP",
    "BNB_RPC_URL", "BNB_WSS_URL", "BNB_RPC_BACKUP", "BNB_WSS_BACKUP",
    "BASE_RPC_URL", "BASE_WSS_URL", "BASE_RPC_BACKUP", "BASE_WSS_BACKUP",
    "POLYGON_RPC_URL", "POLYGON_WSS_URL", "POLYGON_RPC_BACKUP", "POLYGON_WSS_BACKUP",
    "ARBITRUM_RPC_URL", "ARBITRUM_WSS_URL", "ARBITRUM_RPC_BACKUP", "ARBITRUM_WSS_BACKUP",
    "SOL_RPC_URL", "SOL_WSS_URL", "SOL_RPC_BACKUP",
    "TRON_RPC_URL", "TRON_RPC_BACKUP", "TRON_API_KEY",
    "XRP_RPC_URL", "XRP_WSS_URL", "XRP_RPC_BACKUP_URL", "XRP_RPC_BACKUP_WSS_URL",
    "TON_RPC_URL", "TON_RPC_BACKUP_API_KEY", "TONAPI_BASE_URL",
    "BTC_RPC_URL", "BTC_RPC_", "BTC_RPC_AUTH_TOKEN",
    "INFINIHASH_API_KEY", "INFINIHASH_API_BASE_URL",
    "BREVO_API_KEY", "RESEND_API_KEY", "POSTMARK_SERVER_TOKEN",
    "MAIL_USERNAME", "MAIL_PASSWORD",
    "TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "TWILIO_VERIFY_SERVICE_SID",
    "TWILIO_PHONE_NUMBER", "TWILIO_WHATSAPP_FROM", "TWILIO_EMAIL_SERVICE_SID",
    "TWILIO_OAUTH_CLIENT_ID", "TWILIO_OAUTH_CLIENT_SECRET",
    "FIREBASE_SERVICE_ACCOUNT_JSON", "FIREBASE_ADMIN_SDK_PRIVATE_KEY",
    "NOMBA_CLIENT_ID", "NOMBA_CLIENT_SECRET", "NOMBA_ACCOUNT_ID",
    "NOMBA_API_KEY", "NOMBA_TOKEN", "NOMBA_URL", "NOMBA_CHECKOUT_URL", "NOMBA_WEBHOOK_SECRET",
    "FLUTTERWAVE_SECRET_KEY", "FLUTTERWAVE_WEBHOOK_SECRET",
    "SUMSUB_API_KEY", "JUPITER_API_KEY", "BIRDEYE_API_KEY", "SOLSCAN_API_KEY",
    "CUSTODY_SIGNER_HMAC_KEY",
}

blocked = {
    "AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY", "DEPLOYER_PRIVATE_KEY", "WALLET_SECRET",
    "WALLET_PRIVATE_KEY", "WITHDRAWAL_SIGNING_KEY", "HD_WALLET_MNEMONIC",
    "GITHUB_ACCESS_TOKEN", "VERCEL_TOKEN", "CLOUDFLARE_API_TOKEN",
}

placeholder = re.compile(r"(?i)(^$|<[^>]+>|your_|replace[_ -]|changeme|example[_ -]?only|placeholder)")

values = {}
for source_spec in source_specs:
    text = None
    if source_spec.startswith("git:"):
        git_spec = source_spec[4:]
        if ":" not in git_spec:
            continue
        ref, path = git_spec.split(":", 1)
        git_show = subprocess.run(
            ["git", "show", f"{ref}:{path}"],
            text=True,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
        )
        if git_show.returncode == 0:
            text = git_show.stdout
    else:
        source = Path(source_spec)
        if source.is_file():
            text = source.read_text(encoding="utf-8", errors="replace")
    if text is None:
        continue
    for line in text.splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        if key in allowed and key not in blocked and not placeholder.search(value):
            values[key] = value

values.update({
    "APP_ENV": "production",
    "APP_DEPLOYMENT_ENV": "production",
    "APP_DEBUG": "false",
    "FINANCIAL_SERVICES_ENABLED": "false",
    "STAGING_WORKERS_ENABLED": "false",
    "CUSTODY_PRODUCTION_ENABLED": "false",
    "BLOCKCHAIN_DEPOSIT_ENABLED": "false",
    "BLOCKCHAIN_WITHDRAWAL_ENABLED": "false",
    "BLOCKCHAIN_SWEEP_ENABLED": "false",
    "BLOCKCHAIN_AUTO_CREDIT_ENABLED": "false",
    "BLOCKCHAIN_EVENT_LISTENER_ENABLED": "false",
    "BLOCKCHAIN_TRANSACTION_EXECUTION_ENABLED": "false",
})

try:
    trusted_proxies = [
        ipaddress.ip_network(value.strip(), strict=False)
        for value in values.get("TRUSTED_PROXIES", "").split(",")
        if value.strip()
    ]
except ValueError as error:
    raise SystemExit("TRUSTED_PROXIES must contain valid IPv4/IPv6 CIDR ranges") from error
if not trusted_proxies:
    raise SystemExit("Missing required non-placeholder source value for: TRUSTED_PROXIES")
if any(network.prefixlen == 0 for network in trusted_proxies):
    raise SystemExit("TRUSTED_PROXIES cannot include a catch-all CIDR")
values["TRUSTED_PROXIES"] = ",".join(str(network) for network in trusted_proxies)

if "APP_KEY" not in values:
    values["APP_KEY"] = "base64:" + base64.b64encode(secrets.token_bytes(32)).decode("ascii")
if "APP_URL" not in values:
    values["APP_URL"] = "https://api.exaearn.com"
for key, length in (("DB_PASSWORD", 32), ("REDIS_PASSWORD", 32), ("NODE_SERVICE_SECRET", 48),
                    ("SECURITY_API_SIGNATURE_SECRET", 48), ("NODE_WEBHOOK_SECRET", 48)):
    if key not in values:
        values[key] = secrets.token_urlsafe(length)

required = [
    "APP_KEY", "APP_URL", "DB_DATABASE", "DB_USERNAME", "DB_PASSWORD", "REDIS_PASSWORD", "NODE_SERVICE_SECRET",
    "TRUSTED_PROXIES",
    "ETH_RPC_URL", "BASE_RPC_URL", "SOL_RPC_URL",
]
missing = [key for key in required if key not in values]
if missing:
    raise SystemExit("Missing required non-placeholder source values for: " + ", ".join(missing))

created = []
preserved = []
rotated = []
failed = []
failure_messages = {}

for key in sorted(values):
    name = f"{parameter_path}/{key}"
    check = subprocess.run(
        ["aws", "ssm", "describe-parameters", "--region", region,
         "--parameter-filters", f"Key=Name,Option=Equals,Values={name}",
         "--query", "Parameters[0].Name", "--output", "text"],
        text=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
    )
    if check.returncode != 0:
        raise SystemExit("AWS SSM parameter lookup failed.")
    if check.stdout.strip() not in ("", "None"):
        if allow_rotation == "YES" and rotation_approved == "YES":
            payload_overwrite = True
        else:
            preserved.append(key)
            continue
    else:
        payload_overwrite = False

    payload = {
        "Name": name,
        "Description": "ExaEarn production secret. Managed by one-time approved provisioning.",
        "Value": values[key],
        "Type": "SecureString",
        "Overwrite": bool(payload_overwrite),
        "Tier": "Standard",
    }
    if kms_key_id:
        payload["KeyId"] = kms_key_id
    put_args = [
        "aws", "ssm", "put-parameter",
        "--region", region,
        "--name", name,
        "--value", values[key],
        "--type", "SecureString",
        "--tier", "Standard",
        "--output", "json",
    ]
    if kms_key_id:
        put_args.extend(["--key-id", kms_key_id])
    if payload_overwrite:
        put_args.append("--overwrite")
    put = subprocess.run(
        put_args,
        text=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.PIPE,
    )
    if put.returncode == 0:
        if payload_overwrite:
            rotated.append(key)
        else:
            created.append(key)
    else:
        failed.append(key)
        failure_messages[key] = put.stderr.strip().splitlines()[0][:300] if put.stderr.strip() else "AWS CLI write failed"
        print(f"  failure[name={name} key={key}]={failure_messages[key]}")
        break

print("Provisioning summary:")
print(f"  created={len(created)}")
print(f"  rotated={len(rotated)}")
print(f"  preserved={len(preserved)}")
print(f"  failed={len(failed)}")
if failed:
    for key in sorted(failed):
        print(f"  failure[{key}]={failure_messages.get(key, 'unknown')}")
    raise SystemExit("SSM provisioning failed for one or more parameters.")
PY

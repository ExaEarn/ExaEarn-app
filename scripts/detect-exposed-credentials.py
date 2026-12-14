#!/usr/bin/env python3
import subprocess
import sys

patterns = {
    "alchemy_rpc_key": r"(ETH_RPC_URL|BNB_RPC_URL|BASE_RPC_URL|POLYGON_RPC_URL|ARBITRUM_RPC_URL|SOL_RPC_BACKUP|BTC_RPC_URL)=.{8,}",
    "helius_rpc_key": r"(SOL_RPC_URL|SOL_WSS_URL|HELIUS_API_KEY)=.{8,}",
    "chainstack_rpc_key": r"(ETH_RPC_BACKUP|ETH_WSS_BACKUP|CHAINSTACK_PROJECT_ID)=.{8,}",
    "drpc_rpc_key": r"(BNB_RPC_BACKUP|BNB_WSS_BACKUP|BASE_RPC_BACKUP|BASE_WSS_BACKUP|POLYGON_RPC_BACKUP|POLYGON_WSS_BACKUP|ARBITRUM_RPC_BACKUP|ARBITRUM_WSS_BACKUP|XRP_RPC_URL|XRP_RPC_BACKUP_URL)=.{8,}",
    "tron_api_key": r"TRON_API_KEY=.{8,}",
    "bitcoin_rpc_auth": r"(BTC_RPC_AUTH_TOKEN|BTC_RPC_)=.{8,}",
    "twilio_credentials": r"(TWILIO_AUTH_TOKEN|TWILIO_OAUTH_CLIENT_SECRET|TWILIO_ACCOUNT_SID)=.{8,}",
    "provider_api_keys": r"(INFINIHASH_API_KEY|BREVO_API_KEY|RESEND_API_KEY|POSTMARK_SERVER_TOKEN|NOMBA_CLIENT_SECRET|FLUTTERWAVE_SECRET_KEY|NOMBA_WEBHOOK_SECRET)=.{8,}",
    "generic_access_token": r"(GITHUB_ACCESS_TOKEN|AWS_ACCESS_KEY_ID|AWS_SECRET_ACCESS_KEY|VERCEL_TOKEN|CLOUDFLARE_API_TOKEN)=.{8,}",
}

def run(args):
    return subprocess.run(args, check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True).stdout

findings = []
for detector, pattern in patterns.items():
    try:
        output = run([
            "git", "log", "--all", "--format=%H", "--name-only",
            "-G", pattern, "--",
        ])
    except subprocess.CalledProcessError:
        continue
    lines = output.splitlines()
    commit = None
    for line in lines:
        line = line.strip()
        if len(line) == 40 and all(ch in "0123456789abcdef" for ch in line.lower()):
            commit = line
        elif line and commit:
            findings.append((commit, detector, line))

unique = sorted(set(findings))
if not unique:
    print("No exposed credential patterns detected in the latest 500 commits.")
    raise SystemExit(0)

print("Exposed credential findings (values intentionally omitted):")
for commit, detector, path in unique:
    print(f"- commit={commit[:12]} detector={detector} path={path}")
raise SystemExit(1)

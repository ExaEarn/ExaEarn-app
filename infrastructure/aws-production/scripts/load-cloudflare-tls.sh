#!/usr/bin/env bash
set -euo pipefail

secret_id="exaearn/production/cloudflare/origin"
tls_dir="/srv/exaearn/tls"
staging_dir="$(mktemp -d /srv/exaearn/.cloudflare-tls.XXXXXX)"
secret_file="$staging_dir/secret.json"
cleanup() {
  rm -f "$secret_file" "$staging_dir/origin.crt" "$staging_dir/origin.key" "$staging_dir/cloudflare-origin-pull-ca.pem"
  if [[ -d "$staging_dir" ]]; then
    rmdir "$staging_dir"
  fi
}
trap cleanup EXIT
umask 077

aws secretsmanager get-secret-value \
  --region "${AWS_REGION:-us-east-1}" \
  --secret-id "$secret_id" \
  --query SecretString \
  --output text > "$secret_file"

python3 - "$secret_file" "$staging_dir" <<'PY'
import json
import os
import sys

source, destination = sys.argv[1:]
with open(source, encoding="utf-8") as file:
    bundle = json.load(file)

files = {
    "origin_certificate_pem": ("origin.crt", 0o644),
    "origin_private_key_pem": ("origin.key", 0o600),
    "cloudflare_origin_pull_ca_pem": ("cloudflare-origin-pull-ca.pem", 0o644),
}
for key, (filename, mode) in files.items():
    value = bundle.get(key)
    if not isinstance(value, str) or "-----BEGIN CERTIFICATE-----" not in value and key != "origin_private_key_pem":
        raise SystemExit(f"Cloudflare TLS bundle field is missing or invalid: {key}")
    if key == "origin_private_key_pem" and "PRIVATE KEY-----" not in value:
        raise SystemExit(f"Cloudflare TLS bundle field is missing or invalid: {key}")
    path = os.path.join(destination, filename)
    with open(path, "w", encoding="ascii", newline="\n") as file:
        file.write(value.strip() + "\n")
    os.chmod(path, mode)
PY

openssl x509 -in "$staging_dir/origin.crt" -noout -checkend 0 >/dev/null
openssl x509 -in "$staging_dir/cloudflare-origin-pull-ca.pem" -noout >/dev/null
certificate_key="$(openssl x509 -in "$staging_dir/origin.crt" -pubkey -noout | openssl pkey -pubin -outform DER | sha256sum | cut -d ' ' -f 1)"
private_key="$(openssl pkey -in "$staging_dir/origin.key" -pubout -outform DER | sha256sum | cut -d ' ' -f 1)"
if [[ "$certificate_key" != "$private_key" ]]; then
  echo "Cloudflare origin certificate and private key do not match." >&2
  exit 1
fi

install -d -m 0700 "$tls_dir"
install -m 0644 "$staging_dir/origin.crt" "$tls_dir/.origin.crt.new"
install -m 0600 "$staging_dir/origin.key" "$tls_dir/.origin.key.new"
install -m 0644 "$staging_dir/cloudflare-origin-pull-ca.pem" "$tls_dir/.cloudflare-origin-pull-ca.pem.new"
mv -f "$tls_dir/.origin.crt.new" "$tls_dir/origin.crt"
mv -f "$tls_dir/.origin.key.new" "$tls_dir/origin.key"
mv -f "$tls_dir/.cloudflare-origin-pull-ca.pem.new" "$tls_dir/cloudflare-origin-pull-ca.pem"

echo "Cloudflare origin TLS bundle installed with restricted permissions."

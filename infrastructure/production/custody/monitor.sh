#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

docker compose --env-file custody.env -f compose.yaml ps
docker compose --env-file custody.env -f compose.yaml exec -T signer php /srv/custody/bin/healthcheck.php
echo "Custody gateway health check passed; signing remains disabled."

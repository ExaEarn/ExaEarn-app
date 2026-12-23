#!/usr/bin/env bash
set -euo pipefail

echo "Custody deployment is disabled and is not part of the canonical Hetzner application deploy. Do not start the signer or gateway." >&2
echo "A future custody release requires a separately approved signing/HSM readiness review and integration with the canonical backup, migration, and health gates." >&2
exit 2

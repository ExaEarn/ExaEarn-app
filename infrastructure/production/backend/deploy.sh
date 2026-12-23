#!/usr/bin/env bash
set -euo pipefail

if [[ -z "${HETZNER_RELEASE_DIR:-}" ]]; then
  echo "This legacy entry point requires HETZNER_RELEASE_DIR and delegates to the canonical Hetzner deployer." >&2
  exit 2
fi

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)"
VALIDATOR="$SCRIPT_DIR/../hetzner/validate_release_path.py"
if [[ ! -r "$VALIDATOR" ]]; then
  echo "Canonical Hetzner release-path validator is missing." >&2
  exit 2
fi
if ! command -v python3 >/dev/null 2>&1; then
  echo "python3 is required for canonical release path validation." >&2
  exit 2
fi

RELEASE_DIR="$(python3 "$VALIDATOR" "$HETZNER_RELEASE_DIR")"
exec bash "$RELEASE_DIR/infrastructure/production/hetzner/deploy.sh"

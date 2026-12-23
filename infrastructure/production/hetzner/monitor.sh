#!/usr/bin/env bash
set -euo pipefail

COMPOSE_DIR="${HETZNER_COMPOSE_DIR:-/srv/exaearn/current/infrastructure/production/backend}"
ENV_FILE="${HETZNER_BACKEND_ENV:-/srv/exaearn/backend.env}"
source "$(dirname "${BASH_SOURCE[0]}")/load-compose-secrets.sh"
load_reward_db_password "$ENV_FILE"
cd "$COMPOSE_DIR"
export BACKEND_ENV_FILE="$ENV_FILE"

compose() {
  docker compose --env-file "$ENV_FILE" -f compose.yaml "$@"
}

compose ps
compose exec -T api php artisan migrate:status --no-ansi >/dev/null
compose exec -T web wget -q -O /dev/null http://127.0.0.1:8080/up
compose exec -T reward-web wget -q -O /dev/null http://127.0.0.1:8080/up
compose exec -T blockchain \
  node -e "fetch('http://127.0.0.1:4000/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"
df -h /
free -h

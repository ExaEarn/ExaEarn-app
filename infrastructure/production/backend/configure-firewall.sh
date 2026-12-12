#!/usr/bin/env bash
set -euo pipefail

: "${EXAEARN_FIREWALL_APPROVED:?Set EXAEARN_FIREWALL_APPROVED=YES after confirming console recovery access.}"
: "${ADMIN_CIDR:?Set ADMIN_CIDR to a trusted administrator IPv4 CIDR before continuing.}"
if [[ "$EXAEARN_FIREWALL_APPROVED" != "YES" ]]; then
  echo "Refusing firewall changes without explicit approval." >&2
  exit 2
fi

sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow from "$ADMIN_CIDR" to any port 22 proto tcp
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw --force enable
sudo ufw status verbose

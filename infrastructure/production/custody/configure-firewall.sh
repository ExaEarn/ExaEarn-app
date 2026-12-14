#!/usr/bin/env bash
set -euo pipefail

: "${EXAEARN_FIREWALL_APPROVED:?Set EXAEARN_FIREWALL_APPROVED=YES after confirming console recovery access.}"
: "${BACKEND_PRIVATE_IP:?Set BACKEND_PRIVATE_IP to the backend Lightsail private IPv4.}"
if [[ "$EXAEARN_FIREWALL_APPROVED" != "YES" ]]; then
  echo "Refusing firewall changes without explicit approval." >&2
  exit 2
fi

sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow from "$BACKEND_PRIVATE_IP" to any port 22 proto tcp
sudo ufw allow from "$BACKEND_PRIVATE_IP" to any port 8443 proto tcp
sudo ufw --force enable
sudo ufw status verbose

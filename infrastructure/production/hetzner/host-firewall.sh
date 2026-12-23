#!/usr/bin/env bash
set -euo pipefail

: "${EXAEARN_HOST_FIREWALL_APPROVED:?Set EXAEARN_HOST_FIREWALL_APPROVED=YES after SSH recovery}"
: "${ADMIN_CIDR:?Set ADMIN_CIDR to 154.68.194.50/32}"
[[ "$EXAEARN_HOST_FIREWALL_APPROVED" == "YES" ]] || exit 2
if [[ "$ADMIN_CIDR" != "154.68.194.50/32" ]]; then
  echo "Refusing host firewall change: ADMIN_CIDR must match the approved SSH source 154.68.194.50/32" >&2
  exit 2
fi
if sudo ufw status | grep -q '^Status: active$'; then
  echo "Refusing to overwrite an active UFW policy; inspect and reconcile it manually first." >&2
  exit 2
fi

sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow from "$ADMIN_CIDR" to any port 22 proto tcp
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw --force enable
sudo ufw status verbose

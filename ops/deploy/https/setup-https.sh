#!/usr/bin/env bash
set -euo pipefail

DOMAIN="${1:-}"
EMAIL="${2:-admin@${DOMAIN}}"

if [[ -z "$DOMAIN" ]]; then
  echo "用法: sudo bash deploy/https/setup-https.sh <域名> [ACME邮箱]" >&2
  exit 2
fi
if [[ ! "$DOMAIN" =~ ^[a-zA-Z0-9.-]+$ || "$DOMAIN" == .* || "$DOMAIN" == *. || "$DOMAIN" == *..* ]]; then
  echo "域名格式不合法: $DOMAIN" >&2
  exit 2
fi
if [[ "$EUID" -ne 0 ]]; then
  echo "请用 root 执行: sudo bash deploy/https/setup-https.sh $DOMAIN $EMAIL" >&2
  exit 2
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if ! command -v caddy >/dev/null 2>&1; then
  apt-get update
  apt-get install -y caddy
fi

mkdir -p /etc/caddy /var/log/caddy
sed -e "s|__DOMAIN__|${DOMAIN}|g" -e "s|__EMAIL__|${EMAIL}|g" \
  "${SCRIPT_DIR}/Caddyfile.example" > /etc/caddy/Caddyfile
chown root:root /etc/caddy/Caddyfile
chmod 644 /etc/caddy/Caddyfile

systemctl enable --now caddy
systemctl reload caddy

echo "[https] Caddy 已配置：https://${DOMAIN}"
echo "[https] 接下来编辑 /etc/yinling/yinling.env："
echo "  APP_BASE_URL=https://${DOMAIN}"
echo "  COOKIE_SECURE=1"
echo "  TRUST_PROXY=1"
echo "[https] 保存后执行：cd /opt/yinling-shouhu && sudo bash ops/deploy.sh"

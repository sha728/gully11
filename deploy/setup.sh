#!/usr/bin/env bash
# One-time setup of a fresh Ubuntu 24.04 server (Oracle Cloud's free ARM VM) for the
# What If XI API. Run it on the server as the default `ubuntu` user:
#
#   git clone https://github.com/sha728/whatifxi.git ~/whatifxi
#   bash ~/whatifxi/deploy/setup.sh
#
# Safe to run again: it skips what's already done and never replaces deploy/.env.
set -euo pipefail
cd "$(dirname "$0")"
DEPLOY="$(pwd)"

echo "== Packages: Docker, Compose, automatic security updates"
sudo apt-get update -q
sudo DEBIAN_FRONTEND=noninteractive apt-get install -yq docker.io docker-compose-v2 unattended-upgrades iptables-persistent git
sudo systemctl enable --now docker
sudo usermod -aG docker "$USER"

echo "== Firewall: let web traffic in"
# Oracle's Ubuntu images reject everything but SSH in iptables, on top of the cloud
# firewall (the subnet's security list), so 80 and 443 have to be opened in both.
for port in 80 443; do
  sudo iptables -C INPUT -p tcp --dport "$port" -j ACCEPT 2>/dev/null ||
    sudo iptables -I INPUT 5 -p tcp --dport "$port" -m state --state NEW -j ACCEPT
done
sudo netfilter-persistent save

echo "== Settings (deploy/.env)"
if [ ! -f .env ]; then
  ip="$(curl -fsS https://api.ipify.org || hostname -I | awk '{print $1}')"
  umask 077
  cat > .env <<EOF
# Made by setup.sh on $(date -u +%F). Never commit this file.
POSTGRES_PASSWORD=$(openssl rand -hex 24)
XI_SECRET=$(openssl rand -hex 32)
# Until the domain is live: <ip>.sslip.io reaches this server with no DNS setup.
# Then: API_DOMAIN=api.whatifxi.com
API_DOMAIN=${ip//./-}.sslip.io
# Sites allowed to call the API from a browser.
CORS_ORIGIN_REGEX=https://(www\.)?whatifxi\.com|https://gully11[a-z0-9-]*\.vercel\.app|https://fluffy-lightyellow-duck-55\.hostingersite\.com|https?://(localhost|127\.0\.0\.1)(:\d+)?
EOF
  echo "   wrote deploy/.env (API_DOMAIN=${ip//./-}.sslip.io)"
else
  echo "   deploy/.env already exists; left as it is"
fi

echo "== Daily database backup at 03:30 UTC, last 14 kept"
chmod +x "$DEPLOY"/*.sh
( crontab -l 2>/dev/null | grep -v 'deploy/backup.sh' ; echo "30 3 * * * $DEPLOY/backup.sh >> $HOME/backups/backup.log 2>&1" ) | crontab -
mkdir -p "$HOME/backups"

echo "== Starting Postgres, the API and Caddy"
sudo docker compose up -d --build
sudo docker compose ps

domain="$(grep '^API_DOMAIN=' .env | cut -d= -f2)"
echo
echo "Done. In a minute or two: https://$domain/api/v1/health"
echo "The database is empty: load it from your PC with copy_db.ps1 -Ssh (see deploy/README.md)."

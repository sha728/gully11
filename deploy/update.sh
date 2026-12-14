#!/usr/bin/env bash
# Bring the server up to date with main and restart what changed:
#   bash ~/whatifxi/deploy/update.sh
set -euo pipefail
cd "$(dirname "$0")"
git -C .. pull --ff-only
sudo docker compose up -d --build
sudo docker image prune -f >/dev/null
sudo docker compose ps

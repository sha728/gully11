#!/usr/bin/env bash
# Dump the database to ~/backups (compressed), keeping the newest 14. Run daily by cron
# (setup.sh adds it). Restore one with:
#   sudo docker compose exec -T postgres pg_restore -U whatifxi -d whatifxi --clean --if-exists < ~/backups/<file>.dump
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p "$HOME/backups"
file="$HOME/backups/whatifxi-$(date -u +%Y%m%d-%H%M).dump"
sudo docker compose exec -T postgres pg_dump -U whatifxi -d whatifxi -Fc > "$file"
ls -1t "$HOME"/backups/whatifxi-*.dump | tail -n +15 | xargs -r rm --
echo "$(date -u +%FT%TZ) backed up to $file ($(du -h "$file" | cut -f1))"

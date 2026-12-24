#!/bin/bash
# Pull the server's daily database snapshots to the Mac (run daily by the
# LaunchAgent com.conseiller.backup). Local copies are kept 180 days.
# Snapshots are mode 600 on the server and rsync -a keeps that mode.
set -euo pipefail

SERVER="root@mon-serveur"
KEY="$HOME/.ssh/deploy_key"
DEST="$(cd "$(dirname "$0")/.." && pwd)/data/backups"
KEEP_DAYS=180

mkdir -p "$DEST"
chmod 700 "$DEST"

notify_failure() {
  osascript -e 'display notification "Rapatriement de la sauvegarde impossible (serveur injoignable ?)" with title "Budget — sauvegarde"' || true
}
trap 'notify_failure' ERR

# Make sure today's snapshot exists even if the 03:30 timer has not run yet.
ssh -i "$KEY" -o BatchMode=yes -o ConnectTimeout=20 "$SERVER" \
  'test -f /srv/conseiller/backups/finance-$(date +%F).db || systemctl start conseiller-backup.service'

rsync -a -e "ssh -i $KEY -o BatchMode=yes -o ConnectTimeout=20" \
  "$SERVER:/srv/conseiller/backups/" "$DEST/"

find "$DEST" -name 'finance-*.db' -mtime +"$KEEP_DAYS" -delete

latest="$(ls -1 "$DEST"/finance-*.db | tail -1)"
date '+%F %T' > "$DEST/.last-success"
echo "$(date '+%F %T') ok: $(ls -1 "$DEST"/finance-*.db | wc -l | tr -d ' ') sauvegardes, dernière $(basename "$latest")"

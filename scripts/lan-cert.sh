#!/usr/bin/env bash
# Holt bzw. erneuert das Tailscale-HTTPS-Zertifikat für den Zugriff aus dem Heimnetz
# und lädt Caddy neu. Auf dem Pi im Projektordner ausführen, z. B. wöchentlich per Cron:
#   0 4 * * 1 $HOME/apps/familienplaner/scripts/lan-cert.sh >> $HOME/apps/lan-cert.log 2>&1
set -euo pipefail
cd "$(dirname "$0")/.."

ORIGIN=$(grep -E '^ORIGIN=' .env | cut -d= -f2-)
HOST=${ORIGIN#https://}
HOST=${HOST%%/*}
if [[ -z "$HOST" || "$HOST" != *.ts.net ]]; then
	echo "ORIGIN in .env muss eine https://<name>.<tailnet>.ts.net-Adresse sein (ist: '$ORIGIN')" >&2
	exit 1
fi

mkdir -p caddy/certs
# tailscale cert erneuert nur, wenn das Zertifikat bald abläuft; sonst bleibt es unverändert.
sudo tailscale cert --cert-file caddy/certs/site.crt --key-file caddy/certs/site.key "$HOST"
sudo chown root:root caddy/certs/site.crt caddy/certs/site.key
sudo chmod 644 caddy/certs/site.crt
sudo chmod 600 caddy/certs/site.key

# Caddy liest Zertifikatsdateien nur beim (Neu-)Laden. Docker direkt (root-Crontab oder
# Gruppe docker), sonst mit sudo – wie scripts/update.sh.
if docker info >/dev/null 2>&1; then DOCKER="docker"; else DOCKER="sudo docker"; fi
if $DOCKER compose ps --status running --services 2>/dev/null | grep -qx caddy; then
	$DOCKER compose exec -T caddy caddy reload --config /etc/caddy/Caddyfile
fi
echo "$(date -Iseconds) Zertifikat für $HOST aktuell"

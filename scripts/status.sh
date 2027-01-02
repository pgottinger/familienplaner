#!/usr/bin/env bash
# Betriebsstatus des Familienplaners auf dem Pi (docs/betrieb.md, Abschnitt 5).
#
#   scripts/status.sh            Übersicht mit ✅ / ⚠️
#   scripts/status.sh --quiet    nur Warnungen ausgeben (für Cron und Benachrichtigungen)
#
# Endet mit 1, wenn etwas Aufmerksamkeit braucht – so lässt sich das Skript per Cron
# laufen lassen und bei Warnungen eine Nachricht schicken.
#
# Schreibt das Ergebnis jedes Laufs nach data/host-status.json; die Statusseite der App
# (Einstellungen → Status, Issue #125) zeigt daraus, was der Container selbst nicht sieht.
#
# Als normaler Nutzer starten. Darf der Nutzer Docker nicht direkt, laufen nur die
# docker-Abfragen mit sudo; mit --quiet (Cron) ohne Passwortabfrage (`sudo -n`) – geht
# das nicht, entfallen die Container-Prüfungen (die App selbst prüft /healthz trotzdem).
#
# Umgebungsvariablen: APP_PORT (sonst aus .env bzw. 3000), BACKUP_LOG (Log des täglichen
# Backups, Standard logs/backup.log im Repo), BACKUP_MAX_HOURS (26), IMAGE_MAX_DAYS (35),
# ATTACHMENTS_WARN_MB (Platz der Anhänge, ab dem gewarnt wird; 1024).
set -uo pipefail
cd "$(dirname "$0")/.."

QUIET=false
[ "${1:-}" = "--quiet" ] && QUIET=true

SERVICE=familienplaner
DB=data/familienplaner.db
BACKUP_LOG=${BACKUP_LOG:-logs/backup.log}
BACKUP_MAX_HOURS=${BACKUP_MAX_HOURS:-26}
IMAGE_MAX_DAYS=${IMAGE_MAX_DAYS:-35}
ATTACHMENTS=data/anhaenge
ATTACHMENTS_WARN_MB=${ATTACHMENTS_WARN_MB:-1024}
if [ -z "${APP_PORT:-}" ]; then
	APP_PORT=$(grep -E '^APP_PORT=' .env 2>/dev/null | cut -d= -f2- || true)
	APP_PORT=${APP_PORT:-3000}
fi

STATUS_FILE=data/host-status.json

WARNINGS=0
ITEMS=()
# Text als JSON-Zeichenkette (ohne Anführungszeichen): Steuerzeichen raus, \ und " maskiert.
json_str() { printf '%s' "$1" | tr -d '\000-\037' | sed -e 's/\\/\\\\/g' -e 's/"/\\"/g'; }
record() { ITEMS+=("{\"level\":\"$1\",\"label\":\"$(json_str "$2")\",\"text\":\"$(json_str "$3")\"}"); }
ok() {
	record ok "$1" "$2"
	[ "$QUIET" = true ] || printf '✅ %-16s %s\n' "$1" "$2"
}
warn() {
	record warn "$1" "$2"
	printf '⚠️  %-16s %s\n' "$1" "$2"
	WARNINGS=$((WARNINGS + 1))
}
info() {
	record info "$1" "$2"
	[ "$QUIET" = true ] || printf '   %-16s %s\n' "$1" "$2"
}
# Docker direkt, sonst mit sudo (Cron: nur ohne Passwortabfrage), sonst gar nicht.
if docker info >/dev/null 2>&1; then
	DOCKER_OK=true
	dk() { docker "$@"; }
elif [ "$QUIET" = true ]; then
	if sudo -n docker info >/dev/null 2>&1; then DOCKER_OK=true; else DOCKER_OK=false; fi
	dk() { sudo -n docker "$@"; }
else
	if sudo docker info >/dev/null 2>&1; then DOCKER_OK=true; else DOCKER_OK=false; fi
	dk() { sudo docker "$@"; }
fi

# Rechnen mit Zeitpunkten über sqlite3 (gleich auf Linux und macOS).
sq() { sqlite3 ':memory:' "$1"; }

[ "$QUIET" = true ] || echo "Familienplaner – Betriebsstatus $(date '+%d.%m.%Y %H:%M')"
[ "$QUIET" = true ] || echo

# --- App ---------------------------------------------------------------------------
health=$(curl -fsS --max-time 5 "http://127.0.0.1:${APP_PORT}/healthz" 2>/dev/null || true)
if echo "$health" | grep -q '"ok"'; then
	ok "App" "antwortet (/healthz ok)"
else
	warn "App" "antwortet nicht auf http://127.0.0.1:${APP_PORT}/healthz – docker compose logs --tail 100"
fi

state=""
[ "$DOCKER_OK" = true ] && state=$(dk inspect -f '{{.State.Status}} {{if .State.Health}}{{.State.Health.Status}}{{end}} {{.RestartCount}} {{.State.StartedAt}}' "$SERVICE" 2>/dev/null || true)
if [ "$DOCKER_OK" = false ]; then
	info "Container" "nicht prüfbar (Docker nur mit sudo; App-Prüfung oben genügt)"
elif [ -n "$state" ]; then
	read -r status health_status restarts started <<<"$state"
	since=$(sq "select strftime('%d.%m.%Y %H:%M', '${started%%.*}', 'localtime')")
	if [ "$status" = running ] && [ "$health_status" = healthy ]; then
		ok "Container" "läuft, gesund, seit $since"
	else
		warn "Container" "$status/$health_status seit $since"
	fi
	[ "$restarts" -gt 0 ] && warn "Neustarts" "$restarts seit dem letzten Start – Logs prüfen"
else
	warn "Container" "„${SERVICE}“ nicht gefunden – sudo docker compose up -d"
fi

# --- Version und Updates -------------------------------------------------------------
revision=""
image_created=""
[ "$DOCKER_OK" = true ] && revision=$(dk inspect -f '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$SERVICE" 2>/dev/null || true)
[ "$DOCKER_OK" = true ] && image_created=$(dk image inspect -f '{{.Created}}' familienplaner:latest 2>/dev/null || true)
app_version=$(sed -n 's/^[[:space:]]*"version": "\(.*\)".*/\1/p' package.json 2>/dev/null | head -n 1)
info "Version" "${app_version:-unbekannt}, Code $(git log -1 --format='%h %s' 2>/dev/null), im Container ${revision:-unbekannt}"
if git fetch --quiet origin main 2>/dev/null; then
	behind=$(git rev-list --count HEAD..origin/main)
	if [ "$behind" -gt 0 ]; then
		warn "Updates" "$behind neue Commits auf main – scripts/update.sh"
	else
		ok "Updates" "Code ist aktuell"
	fi
else
	warn "Updates" "GitHub nicht erreichbar (git fetch)"
fi
if [ -n "$image_created" ]; then
	age=$(sq "select cast(julianday('now') - julianday('${image_created%%.*}') as int)")
	if [ "$age" -gt "$IMAGE_MAX_DAYS" ]; then
		warn "Image" "vor $age Tagen gebaut – Sicherheitsupdates: scripts/update.sh --rebuild"
	else
		ok "Image" "vor $age Tagen gebaut"
	fi
fi

# --- Daten -------------------------------------------------------------------------
if [ -r "$DB" ]; then
	size=$(du -ch "$DB" "$DB-wal" 2>/dev/null | tail -1 | cut -f1)
	ok "Datenbank" "$size"
	cal=$(sqlite3 -separator '|' "file:$DB?mode=ro" "select coalesce(strftime('%d.%m. %H:%M', last_sync_at/1000, 'unixepoch', 'localtime'), ''), cast((julianday('now') - julianday(last_sync_at/1000, 'unixepoch')) * 1440 as int), coalesce(last_error, '') from calendar_sync_state where id = 'google'" 2>/dev/null || true)
	if [ -n "$cal" ]; then
		IFS='|' read -r cal_at cal_min cal_err <<<"$cal"
		if [ -n "$cal_err" ]; then
			warn "Kalender" "Fehler: $cal_err"
		elif [ -n "$cal_min" ] && [ "$cal_min" -gt 30 ]; then
			warn "Kalender" "letzter Abgleich vor $cal_min Minuten ($cal_at)"
		else
			ok "Kalender" "abgeglichen $cal_at"
		fi
	else
		info "Kalender" "nicht eingerichtet"
	fi
else
	warn "Datenbank" "$DB nicht lesbar"
fi

# Fotos an Todos und Terminen (Issue #67): Anzahl laut Datenbank, Platz laut Dateisystem.
if [ -d "$ATTACHMENTS" ]; then
	count=$(sqlite3 "file:$DB?mode=ro" "select count(*) from attachment where deleted_at is null" 2>/dev/null || echo "?")
	mb=$(du -sm "$ATTACHMENTS" 2>/dev/null | cut -f1)
	if [ -z "$mb" ]; then
		warn "Anhänge" "$ATTACHMENTS nicht lesbar"
	elif [ "$mb" -ge "$ATTACHMENTS_WARN_MB" ]; then
		warn "Anhänge" "$count Fotos, $mb MB – Frist unter Einstellungen → Anhänge verkürzen?"
	else
		ok "Anhänge" "$count Fotos, $mb MB"
	fi
else
	info "Anhänge" "noch keine"
fi

# Push-Benachrichtigungen (Issue #234): angemeldete Geräte, letzter Versand.
push=$(sqlite3 -separator ' ' "file:$DB?mode=ro" "select count(*), count(p.last_error) from push_subscription p join session s on s.id = p.session_id where s.expires_at > cast(strftime('%s', 'now') as int) * 1000" 2>/dev/null || true)
read -r push_devices push_failing <<<"${push:-0 0}"
if [ "$push_devices" -eq 0 ]; then
	info "Push" "auf keinem Gerät eingeschaltet"
elif [ "$push_failing" -gt 0 ]; then
	warn "Push" "$push_devices Gerät(e), letzter Versand an $push_failing fehlgeschlagen – Internet des Pi und Logs ([push]) prüfen"
else
	ok "Push" "$push_devices Gerät(e)"
fi

if [ -f "$BACKUP_LOG" ]; then
	if [ -n "$(find "$BACKUP_LOG" -mmin -$((BACKUP_MAX_HOURS * 60)) 2>/dev/null)" ]; then
		if tail -n 30 "$BACKUP_LOG" | grep -qiE 'error|fatal|fehler'; then
			warn "Backup" "Fehler im letzten Lauf – $BACKUP_LOG lesen"
		else
			ok "Backup" "letzter Lauf $(sq "select strftime('%d.%m. %H:%M', $(date -r "$BACKUP_LOG" +%s), 'unixepoch', 'localtime')")"
		fi
	else
		warn "Backup" "seit über $BACKUP_MAX_HOURS Stunden kein Lauf ($BACKUP_LOG)"
	fi
else
	warn "Backup" "kein Log unter $BACKUP_LOG – Backup eingerichtet? (docs/setup.md, 7.2)"
fi

# --- System ------------------------------------------------------------------------
used=$(df -P . | awk 'NR==2 { gsub("%", "", $5); print $5 }')
if [ "$used" -ge 85 ]; then
	warn "Speicher" "${used} % belegt – docker system prune, alte Sicherungen in backups/"
else
	ok "Speicher" "${used} % belegt"
fi

# Automatische Sicherheitsupdates des Betriebssystems (docs/setup.md, Schritt 1). Ohne apt
# (z. B. auf dem Entwicklungs-Mac) entfällt der Punkt. "0" oder leer heißt: ausgeschaltet.
if command -v apt-config >/dev/null 2>&1; then
	apt_value() { apt-config dump --format '%v%n' "APT::Periodic::$1" 2>/dev/null | tail -n 1; }
	lists=$(apt_value Update-Package-Lists)
	upgrade=$(apt_value Unattended-Upgrade)
	if [ "$(dpkg-query -W -f '${db:Status-Status}' unattended-upgrades 2>/dev/null)" != installed ]; then
		warn "OS-Updates" "unattended-upgrades fehlt – keine automatischen Sicherheitsupdates (docs/setup.md, Schritt 1)"
	elif [ "${lists:-0}" = 0 ] || [ "${upgrade:-0}" = 0 ]; then
		warn "OS-Updates" "ausgeschaltet – sudo dpkg-reconfigure -plow unattended-upgrades („Ja“ wählen)"
	else
		ok "OS-Updates" "Sicherheitsupdates automatisch eingeschaltet"
	fi
fi

if [ -f caddy/certs/site.crt ]; then
	end=$(openssl x509 -enddate -noout -in caddy/certs/site.crt | cut -d= -f2)
	if openssl x509 -checkend $((14 * 86400)) -noout -in caddy/certs/site.crt >/dev/null; then
		ok "Zertifikat (LAN)" "gültig bis $end"
	else
		warn "Zertifikat (LAN)" "läuft bald ab ($end) – scripts/lan-cert.sh, Cron prüfen"
	fi
fi

# Ergebnis für die Statusseite der App (atomar ersetzen, damit sie nie eine halbe Datei liest).
write_status() {
	local joined
	joined=$(
		IFS=,
		echo "${ITEMS[*]}"
	)
	printf '{"checkedAt":%s,"items":[%s]}\n' "$(date +%s)" "$joined" >"$STATUS_FILE.tmp" &&
		chmod 644 "$STATUS_FILE.tmp" && mv -f "$STATUS_FILE.tmp" "$STATUS_FILE"
}
if [ -d data ] && ! write_status 2>/dev/null; then
	rm -f "$STATUS_FILE.tmp"
	warn "Statusseite" "$STATUS_FILE nicht schreibbar – sudo chown -R 1000:1000 data"
fi

if [ "$QUIET" = false ]; then
	echo
	if [ "$WARNINGS" -eq 0 ]; then echo "Alles in Ordnung."; else echo "$WARNINGS Punkt(e) brauchen Aufmerksamkeit."; fi
fi
[ "$WARNINGS" -eq 0 ]

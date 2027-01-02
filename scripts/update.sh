#!/usr/bin/env bash
# Spielt ein Update des Familienplaners auf dem Pi ein (docs/betrieb.md, Abschnitt 4).
#
#   scripts/update.sh            neuen Stand von origin/main holen, starten, prüfen
#   scripts/update.sh --rebuild  Image auch ohne neuen Code neu laden (Sicherheitsupdates
#                                des Basis-Images, baut die CI wöchentlich; monatlich)
#
# Ablauf: Arbeitsstand prüfen → fertiges Image von ghcr.io laden → bisheriges Image merken →
# Code aktualisieren → App anhalten → Datenbank sichern → starten → /healthz abwarten.
# Gesichert wird erst nach dem Laden bei angehaltener App: Die Sicherung ist genau der
# Stand vor dem Neustart, ein Zurückrollen verliert nichts aus der Ladezeit (Issue #110).
# Wird die App nicht gesund, rollt das Skript automatisch zurück: alter Code, altes Image,
# Datenbank aus der Sicherung (Migrationen der neuen Version werden so rückgängig gemacht).
#
# Als normaler Nutzer starten, NICHT mit sudo: Git, Sicherung und Prüfungen laufen als
# Nutzer (sonst gehören Dateien im Repo root). Nur die docker-Befehle laufen mit sudo –
# außer der Nutzer darf Docker ohnehin direkt (Gruppe docker, z. B. am Entwicklungs-Mac).
#
# Umgebungsvariablen: APP_PORT (sonst aus .env bzw. 3000), HEALTH_TIMEOUT (Sekunden, 120),
# KEEP_BACKUPS (Anzahl Sicherungen in backups/, 10).
set -euo pipefail

# Aus einer Kopie laufen: Das Update kann dieses Skript selbst ändern, und Bash liest
# Skripte während der Ausführung nach.
if [ -z "${FP_PROJECT_DIR:-}" ]; then
	FP_PROJECT_DIR=$(cd "$(dirname "$0")/.." && pwd)
	copy=$(mktemp)
	cp "$0" "$copy"
	FP_PROJECT_DIR=$FP_PROJECT_DIR exec bash "$copy" "$@"
fi
trap 'rm -f "$0"' EXIT
cd "$FP_PROJECT_DIR"

SERVICE=familienplaner
IMAGE=familienplaner:latest
# Von der CI veröffentlicht (.github/workflows/ci.yml), Tag = vollständiger Commit.
REMOTE=ghcr.io/pgottinger/familienplaner
PREVIOUS=familienplaner:vorher
DB=data/familienplaner.db
BACKUP_DIR=backups
HEALTH_TIMEOUT=${HEALTH_TIMEOUT:-120}
KEEP_BACKUPS=${KEEP_BACKUPS:-10}
REBUILD=false

for arg in "$@"; do
	case "$arg" in
		--rebuild) REBUILD=true ;;
		-h | --help)
			sed -n '2,20p' "$0" | sed 's/^# \{0,1\}//'
			exit 0
			;;
		*)
			echo "Unbekannte Option: $arg (siehe --help)" >&2
			exit 2
			;;
	esac
done

log() { printf '\n==> %s\n' "$*"; }
fail() {
	printf '\nFEHLER: %s\n' "$*" >&2
	exit 1
}

if [ -z "${APP_PORT:-}" ]; then
	APP_PORT=$(grep -E '^APP_PORT=' .env 2>/dev/null | cut -d= -f2- || true)
	APP_PORT=${APP_PORT:-3000}
fi
HEALTH_URL="http://127.0.0.1:${APP_PORT}/healthz"

wait_healthy() {
	local waited=0
	while [ "$waited" -lt "$HEALTH_TIMEOUT" ]; do
		if curl -fsS --max-time 3 "$HEALTH_URL" 2>/dev/null | grep -q '"ok"'; then
			return 0
		fi
		sleep 3
		waited=$((waited + 3))
	done
	return 1
}

# --- Voraussetzungen ---------------------------------------------------------------
[ "$(id -u)" -ne 0 ] || fail "Bitte ohne sudo starten: scripts/update.sh – nur die docker-Befehle laufen mit sudo."
command -v docker >/dev/null || fail "docker fehlt"

# Docker nur mit sudo, falls nötig. `sudo` verwirft Umgebungsvariablen, deshalb wird
# APP_REVISION (Label im Image, falls doch lokal gebaut wird) ausdrücklich mitgegeben.
if docker info >/dev/null 2>&1; then
	SUDO=""
else
	SUDO="sudo"
	echo "Docker-Befehle laufen mit sudo (Passwort ggf. jetzt eingeben)."
	sudo -v || fail "sudo nicht möglich"
fi
dk() { $SUDO docker "$@"; }
dkc() { $SUDO env APP_REVISION="${APP_REVISION:-unbekannt}" docker compose "$@"; }
command -v sqlite3 >/dev/null || fail "sqlite3 fehlt (sudo apt install sqlite3)"
command -v curl >/dev/null || fail "curl fehlt"
[ -f .env ] || fail ".env fehlt (siehe docs/setup.md, Schritt 4)"
if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
	git status --short --untracked-files=no
	fail "Der Arbeitsstand hat lokale Änderungen. Auf dem Pi wird nicht von Hand am Code geändert – erst klären (git diff), dann erneut starten."
fi

# --- Neuer Stand -------------------------------------------------------------------
OLD=$(git rev-parse HEAD)
log "Neuen Stand holen"
git fetch --quiet origin main
NEW=$(git rev-parse origin/main)
if [ "$OLD" = "$NEW" ] && [ "$REBUILD" = false ]; then
	echo "Schon aktuell ($(git log -1 --format='%h %s' "$OLD"))."
	echo "Für Sicherheitsupdates des Basis-Images: scripts/update.sh --rebuild"
	exit 0
fi
if ! git merge-base --is-ancestor "$OLD" "$NEW"; then
	fail "origin/main ist kein Nachfolger des aktuellen Stands – von Hand prüfen (git log)."
fi
if [ "$OLD" != "$NEW" ]; then
	echo "Neu seit $(git rev-parse --short "$OLD"):"
	git log --format='  %h %s' "$OLD..$NEW"
fi

# --- Image laden --------------------------------------------------------------------
# Die CI baut und prüft jeden Stand von main und lädt ihn nach ghcr.io hoch; geladen wird
# genau das Image zum neuen Commit, damit Code und Image zusammenpassen. Bis hierher ist
# nichts verändert: Fehlt das Image, läuft die bisherige Version unberührt weiter.
log "Image laden ($(git rev-parse --short "$NEW"))"
if ! dk pull "$REMOTE:$NEW"; then
	fail "Image nicht ladbar – die bisherige Version läuft weiter. Ist die CI auf main schon fertig und grün (GitHub → Actions)? Sonst docs/betrieb.md, Abschnitt 7 (Störungen)."
fi

# --- Bisheriges Image merken ------------------------------------------------------
if dk image inspect "$IMAGE" >/dev/null 2>&1; then
	dk tag "$IMAGE" "$PREVIOUS"
	HAVE_PREVIOUS=true
else
	HAVE_PREVIOUS=false
fi

rollback() {
	log "ZURÜCKROLLEN auf $(git rev-parse --short "$OLD")"
	APP_REVISION=$(git rev-parse --short "$OLD")
	dkc logs --tail 40 "$SERVICE" || true
	dkc stop "$SERVICE" || true
	git reset --quiet --hard "$OLD"
	if [ -n "$BACKUP" ]; then
		echo "Datenbank aus $BACKUP wiederherstellen"
		cp "$BACKUP" "$DB"
		rm -f "$DB-wal" "$DB-shm"
	fi
	if [ "$HAVE_PREVIOUS" = true ]; then
		dk tag "$PREVIOUS" "$IMAGE"
	else
		dkc build "$SERVICE"
	fi
	dkc up -d
	if wait_healthy; then
		fail "Update fehlgeschlagen, alter Stand läuft wieder. Logs oben prüfen, Fehler als Issue erfassen."
	fi
	fail "Update fehlgeschlagen UND der alte Stand startet nicht. docs/betrieb.md, Abschnitt 7 (Störungen)."
}

# --- Aktualisieren, bauen, starten ---------------------------------------------------
log "Code aktualisieren"
git merge --quiet --ff-only "$NEW"
REVISION=$(git rev-parse --short HEAD)

# Unter dem lokalen Namen weiterführen (docker-compose.yml, Zurückrollen). Der Name mit
# Commit fällt weg, sonst bliebe jedes alte Image auf der SD-Karte liegen.
dk tag "$REMOTE:$NEW" "$IMAGE"
dk rmi "$REMOTE:$NEW" >/dev/null

# --- Sicherung ---------------------------------------------------------------------
# Erst jetzt, direkt vor dem Neustart, und bei angehaltener App: Während des Ladens lief
# die alte Version weiter und nahm Änderungen an; die stecken so in der Sicherung. Die
# Auszeit wächst nur um die Sicherung selbst (wenige Sekunden) – angehalten wird der
# Container beim Neustart ohnehin.
backup_db() {
	BACKUP="$BACKUP_DIR/familienplaner-$(date +%Y%m%d-%H%M%S)-$(git rev-parse --short "$OLD").db"
	log "Datenbank sichern nach $BACKUP"
	# Sicherungen enthalten PIN-Hashes und den Google-Schlüssel: nur für den Nutzer lesbar
	# (Bedrohungsmodell TM-08). umask nur hier, nicht für das ganze Skript – sonst würden
	# auch Dateien aus `git merge` 600 und landen so im Image, wo der Nutzer node sie nicht
	# lesen kann.
	mkdir -p "$BACKUP_DIR" || return 1
	chmod 700 "$BACKUP_DIR" || return 1
	(umask 077 && sqlite3 "$DB" ".backup '$BACKUP'") || return 1
	chmod 600 "$BACKUP_DIR"/familienplaner-*.db || return 1
	# Sicherung als einzelne Datei (ohne -wal/-shm) und auf Fehler prüfen.
	sqlite3 "$BACKUP" 'pragma journal_mode = delete' >/dev/null || return 1
	[ "$(sqlite3 "$BACKUP" 'pragma integrity_check')" = "ok" ] || return 1
	rm -f "$BACKUP-wal" "$BACKUP-shm"
	# Nur die neuesten Sicherungen behalten.
	ls -1t "$BACKUP_DIR"/familienplaner-*.db 2>/dev/null | tail -n +"$((KEEP_BACKUPS + 1))" | while read -r old; do rm -f "$old"; done
}

BACKUP=""
if [ -f "$DB" ]; then
	log "App anhalten"
	if ! dkc stop "$SERVICE"; then
		git reset --quiet --hard "$OLD"
		[ "$HAVE_PREVIOUS" = true ] && dk tag "$PREVIOUS" "$IMAGE"
		fail "App ließ sich nicht anhalten – Update abgebrochen, die bisherige Version läuft weiter."
	fi
	if ! backup_db; then
		# Noch nichts gestartet: alten Code und alten Container wieder hochfahren.
		[ -n "$BACKUP" ] && rm -f "$BACKUP" "$BACKUP-wal" "$BACKUP-shm"
		git reset --quiet --hard "$OLD"
		[ "$HAVE_PREVIOUS" = true ] && dk tag "$PREVIOUS" "$IMAGE"
		dkc start "$SERVICE" || true
		fail "Sicherung fehlgeschlagen oder beschädigt – Update abgebrochen, die bisherige Version läuft wieder."
	fi
else
	echo "Noch keine Datenbank – nichts zu sichern."
fi

log "Starten"
APP_REVISION=$REVISION dkc up -d
if ! wait_healthy; then
	rollback
fi

log "Aufräumen"
dk image prune -f >/dev/null
echo
echo "Fertig: $(git log -1 --format='%h %s') läuft und ist gesund."
[ -n "$BACKUP" ] && echo "Sicherung vor dem Update: $BACKUP"
exit 0

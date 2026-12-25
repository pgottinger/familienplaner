#!/usr/bin/env bash
# Tägliches Backup des Familienplaners mit restic (docs/betrieb.md, Abschnitt 6).
#
#   scripts/backup.sh                 Datenbank, Anhänge und .env sichern, alte Stände aufräumen
#   scripts/backup.sh restic <args>   beliebiger restic-Befehl mit dieser Konfiguration,
#                                     z. B. `scripts/backup.sh restic snapshots`
#
# Als normaler Nutzer starten (kein sudo nötig). Konfiguration in `backup.env` im
# Repo-Verzeichnis (Vorlage: backup.env.example; bewusst nicht in .env, denn .env geht
# komplett in den App-Container). Alles bleibt im Repo-Verzeichnis: Passwortdatei
# `.restic-password`, Zwischenstand in `backups/restic/`, Log per Cron in `logs/backup.log`.
#
# Aufbewahrung: 14 tägliche, 8 wöchentliche, 12 monatliche Stände (gruppiert nach Rechner
# und Tag, damit auch ältere Stände aus anderen Ordnern einbezogen werden).
set -euo pipefail
# Zwischenstand mit Datenbank, .env und backup.env nur für den Nutzer (Bedrohungsmodell TM-08).
umask 077
cd "$(dirname "$0")/.."
ROOT=$(pwd)

fail() {
	echo "$(date '+%F %T') FEHLER: $*" >&2
	exit 1
}

command -v restic >/dev/null || fail "restic fehlt (sudo apt install restic)"
command -v sqlite3 >/dev/null || fail "sqlite3 fehlt (sudo apt install sqlite3)"
[ -f backup.env ] || fail "backup.env fehlt – Vorlage: cp backup.env.example backup.env (docs/setup.md, 7.2)"

# shellcheck disable=SC1091
. ./backup.env
[ -n "${RESTIC_REPOSITORY:-}" ] || fail "RESTIC_REPOSITORY in backup.env fehlt"
RESTIC_PASSWORD_FILE=${RESTIC_PASSWORD_FILE:-.restic-password}
# Relative Pfade gelten ab dem Repo-Verzeichnis (Cron startet woanders).
case "$RESTIC_PASSWORD_FILE" in /*) ;; *) RESTIC_PASSWORD_FILE="$ROOT/$RESTIC_PASSWORD_FILE" ;; esac
[ -r "$RESTIC_PASSWORD_FILE" ] || fail "Passwortdatei $RESTIC_PASSWORD_FILE fehlt"
export RESTIC_REPOSITORY RESTIC_PASSWORD_FILE

if [ "${1:-}" = "restic" ]; then
	shift
	exec restic "$@"
fi
[ $# -eq 0 ] || fail "Unbekannte Option: $1 (siehe Kopf des Skripts)"

DB=data/familienplaner.db
STAGE=backups/restic
[ -f "$DB" ] || fail "$DB fehlt"

echo "$(date '+%F %T') Backup startet"
# Immer derselbe Ordner, damit restic die Stände einer Reihe zuordnet.
rm -rf "$STAGE"
mkdir -p "$STAGE"
chmod 700 "$STAGE"
# Konsistente Kopie der laufenden Datenbank (auch während die App schreibt).
sqlite3 "$DB" ".backup '$STAGE/familienplaner.db'"
sqlite3 "$STAGE/familienplaner.db" 'pragma journal_mode = delete' >/dev/null
[ "$(sqlite3 "$STAGE/familienplaner.db" 'pragma integrity_check')" = "ok" ] || fail "Kopie der Datenbank ist beschädigt"
rm -f "$STAGE/familienplaner.db-wal" "$STAGE/familienplaner.db-shm"
cp .env "$STAGE/"
[ -f backup.env ] && cp backup.env "$STAGE/"

# Fotos an Todos und Terminen (Issue #67) direkt aus dem Volume: Die Dateien werden nur
# einmal geschrieben (temporär, dann umbenannt) und nie geändert. Eine Datei ohne Zeile
# oder eine Zeile ohne Datei im Backup räumt die App nach dem Zurückspielen selbst auf.
ATTACHMENTS=data/anhaenge
if [ -d "$ATTACHMENTS" ]; then
	[ -r "$ATTACHMENTS" ] && [ -x "$ATTACHMENTS" ] || fail "$ATTACHMENTS nicht lesbar (gehört dem Nutzer mit UID 1000?)"
	restic backup "$ROOT/$STAGE" "$ROOT/$ATTACHMENTS" --tag familienplaner
else
	restic backup "$ROOT/$STAGE" --tag familienplaner
fi
restic forget --tag familienplaner --group-by host,tags \
	--keep-daily 14 --keep-weekly 8 --keep-monthly 12 --prune
rm -rf "$STAGE"
echo "$(date '+%F %T') Backup fertig"

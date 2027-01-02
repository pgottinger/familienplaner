# Familienplaner

Web-App für die Familie (Kalender, Listen, Essensplan, Wochenaufgaben). Plan und Phasen: `docs/umsetzungsplan.md`. Aufbau des Codes: `docs/architektur.md`. Einrichtung der fertigen App auf dem Pi: `docs/setup.md`. Übersicht aller Dokumente: `docs/README.md`.

## Umgebung

- Node.js **24 LTS**. Auf dem Entwicklungs-Mac ist das Homebrew-`node` (25) defekt; vor jedem Befehl `export PATH=/opt/homebrew/opt/node@24/bin:$PATH`.
- SvelteKit 3 (Svelte 5, Runes), TypeScript, Tailwind CSS 4, Drizzle ORM 0.45 mit `better-sqlite3`, Vitest.
- Umgebungsvariablen werden in `src/env.ts` mit `defineEnvVars` deklariert und über `$app/env/private` gelesen (nicht `$env/...`).
- Läuft produktiv in Docker auf einem Raspberry Pi 5 (arm64), nur an `127.0.0.1:3000` gebunden, HTTPS über `tailscale serve`.

## Befehle

```bash
npm run dev          # Entwicklungsserver
npm run check        # svelte-check / TypeScript
npm run lint         # prettier --check + eslint
npm run format       # prettier --write
npm test             # Vitest (einmalig)
npm run test:coverage # Vitest mit Testabdeckung und Mindestwerten (wie in der CI)
npm run test:smoke   # Smoke-Test gegen den Produktions-Build (vorher npm run build)
npm run check:secrets # Geheimnisse in eingecheckten Dateien suchen (wie in der CI)
npm run db:generate  # Migration aus schema.ts erzeugen (Ordner drizzle/, wird eingecheckt)
npm run build        # Produktions-Build nach build/
```

Migrationen werden beim Start der App automatisch angewendet (`src/lib/server/db/index.ts`). Schemaänderungen immer per `npm run db:generate`, nie `db:push`.

## Qualität und Tests

Qualitätsziele, Testebenen, Regeln für Tests und die **Definition of Done** stehen in `docs/qualitaet.md` – vor jedem Feature und jeder Fehlerbehebung lesen und befolgen. Kurz: Fachlogik bekommt Unit- oder Modultests (`createTestDb()`, feste Zeitpunkte, Testnamen als deutscher Satz), Fehlerbehebungen einen Regressionstest, neue Endpunkte oder Zugriffsregeln eine Prüfung im Smoke-Test (`scripts/smoke-test.mjs`). Mindestwerte der Testabdeckung nie senken.

**Version:** Jeder PR, der die App ändert, erhöht die Version mit `npm version minor|patch --no-git-tag-version` (`major`, wenn das Update Handarbeit auf dem Pi braucht). Tag und GitHub-Release legt die CI auf `main` an; der PR-Titel wird zur Zeile im Release. Regeln: `docs/betrieb.md`, „Versionen und Releases“.

## Sicherheit

Schutzbedarf, Maßnahmen und die **Sicherheitsregeln für neue Features** stehen in `docs/sicherheit.md` – Teil der Definition of Done. Kurz: Seiten unter `(app)`, Endpunkte unter `/api` (zentrale Anmeldeprüfung), Admin-Funktionen mit `requireAdmin()` in `load` und Action, kein `{@html}`, keine fremden Quellen (CSP), neue Abhängigkeiten nur nach Prüfliste, Actions per Commit-SHA, nie Geheimnisse einchecken (`npm run check:secrets`).

## Betrieb

Updates auf dem Pi nur mit `scripts/update.sh` (lädt das Image der CI von ghcr.io, sichert, prüft, rollt zurück), Status mit `scripts/status.sh`, Backup mit `scripts/backup.sh`. Alles für den Betrieb liegt im Repo-Verzeichnis (Logs in `logs/`, Backup-Konfiguration `backup.env`, `.restic-password`; alle nicht eingecheckt), nichts im Home-Verzeichnis. Skripte laufen als Nutzer, nur `docker` mit `sudo`. Ziele, regelmäßige Aufgaben, Backup/Wiederherstellung, Störungen und die **Betriebsregeln für neue Features** stehen in `docs/betrieb.md` – Teil der Definition of Done. Kurz: neue Umgebungsvariablen in `src/env.ts`, `.env.example` und `docs/setup.md`; persistente Daten nur unter `/data` (Container ist schreibgeschützt); Migrationen additiv; Hintergrundaufgaben nur über `init` mit Sperre; Logs mit `[bereich]`-Präfix ohne persönliche Daten.

## Konventionen

- **Oberfläche auf Deutsch**, Code (Bezeichner) auf Englisch, Kommentare dürfen deutsch sein. Ausnahme: Felder mit fachlichen deutschen Namen aus dem Datenmodell (`kuerzel`, `farbe`).
- Mobile first: alles muss auf einem Handy (ca. 375 px Breite) gut bedienbar sein.
- **Bedienmuster** (Sortieren, Bearbeiten, Anlegen, Löschen, Seitenkopf) stehen in `docs/ux-richtlinien.md` – vor jeder neuen Seite oder Liste lesen und befolgen.
- **Hilfe:** Jede Seite hat ein Hilfethema in `src/lib/help/` (Fragezeichen in der Kopfzeile); Bedienhinweise gehören dorthin, nicht auf die Seite. Neue oder geänderte Seiten → Hilfe mitpflegen.
- Formulare als SvelteKit Form Actions (funktionieren ohne JavaScript), `use:enhance` für bessere UX.
- Geschützte Seiten liegen unter `src/routes/(app)/`; dessen `+layout.server.ts` leitet nicht angemeldete Nutzer auf `/login` um.
- Die angemeldete Person steht in `event.locals.person` (Typ `CurrentPerson` in `src/app.d.ts`).
- Importe über `#lib/...` und relative Importe immer **mit Dateiendung** (`#lib/server/db/index.ts`, `#lib/components/Avatar.svelte`, `./persons.ts`); `$lib` gibt es in diesem Setup nicht.
- Gemeinsame Stilklassen (`ui-card`, `ui-input`, `ui-btn-primary` …) stehen in `src/routes/layout.css`; Akzentfarbe teal, Grautöne slate, immer mit `dark:`-Varianten.
- **Live-Abgleich:** Nach jeder Änderung serverseitig `publish({ topic, listId, personId })` aus `#lib/server/events.ts` aufrufen. Seiten markieren ihre Daten im `load` mit `depends('live:<topic>')` und rufen im Komponenten-Skript `live('<topic>')` aus `#lib/live.svelte.ts` auf. Topics stehen in `src/lib/live-topics.ts`.
- Reihenfolgen werden als `position` (REAL) gespeichert; Einfügen zwischen zwei Einträgen = Mittelwert der Nachbarn.
- Keine neuen Abhängigkeiten ohne guten Grund; native Module vermeiden (Build auf arm64).
- Geheimnisse (`.env`, Schlüsseldateien) nie einchecken.
- Markdown-Dateien sind von Prettier ausgenommen und werden von Hand formatiert.
- Ändert sich der Aufbau (neues Fachmodul, neue Tabelle, neuer Endpunkt, Betrieb), `docs/architektur.md` mitpflegen.

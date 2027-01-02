# Familienplaner – Architektur

Dieses Dokument beschreibt, wie der Familienplaner **heute gebaut ist**: Bausteine, Datenfluss, Datenmodell, Querschnittsthemen und Betrieb. Es richtet sich an alle, die am Code arbeiten.

Angrenzende Dokumente:

- [Umsetzungsplan](umsetzungsplan.md) – Planung, Phasen, Technologie-Entscheidungen und künftige Module (KI-Vorschläge, E-Ink-Display).
- [Einrichtung](setup.md) – Betrieb auf dem Raspberry Pi Schritt für Schritt.
- [UX-Richtlinien](ux-richtlinien.md) – Bedienmuster der Oberfläche.
- [Qualität und Tests](qualitaet.md) – Qualitätsziele, Testkonzept, Definition of Done.
- [Sicherheitskonzept](sicherheit.md) – Schutzbedarf, Maßnahmen, Sicherheitsregeln für neue Features.
- [CLAUDE.md](../CLAUDE.md) – Befehle und Code-Konventionen.

Stand: Dezember 2026, Phasen 0–4 umgesetzt, dazu Familiengerät (Kioskmodus), Wertung und Statistik, Hilfe.

## Inhalt

1. [Überblick](#1-überblick)
2. [Systemkontext](#2-systemkontext)
3. [Bausteine](#3-bausteine)
4. [Ablauf einer Anfrage](#4-ablauf-einer-anfrage)
5. [Datenhaltung](#5-datenhaltung)
6. [Live-Abgleich](#6-live-abgleich)
7. [Google-Kalender](#7-google-kalender)
8. [Offline-Einkauf und Service Worker](#8-offline-einkauf-und-service-worker)
9. [Fachliche Bereiche](#9-fachliche-bereiche)
10. [Anmeldung, Familiengerät und Sicherheit](#10-anmeldung-familiengerät-und-sicherheit)
11. [Oberfläche](#11-oberfläche)
12. [Betrieb und Verteilung](#12-betrieb-und-verteilung)
13. [Build, Tests und CI](#13-build-tests-und-ci)
14. [Architekturentscheidungen](#14-architekturentscheidungen)
15. [Einen neuen Bereich hinzufügen](#15-einen-neuen-bereich-hinzufügen)
16. [Grenzen und bekannte Kompromisse](#16-grenzen-und-bekannte-kompromisse)

## 1. Überblick

Der Familienplaner ist **eine einzige SvelteKit-Anwendung** (Node-Adapter) in **einem Node-Prozess** mit **einer SQLite-Datei**. Es gibt keinen getrennten API-Server, keine Message-Queue und keinen Datenbankserver. Das passt zum Einsatz: eine Familie, ein Raspberry Pi, wenige gleichzeitige Nutzer.

Leitlinien, die sich durch den ganzen Code ziehen:

- **Server rendert, Formulare funktionieren ohne JavaScript.** Daten kommen aus `load`-Funktionen, Änderungen laufen über SvelteKit Form Actions; `use:enhance` verbessert nur die Bedienung.
- **Fachlogik liegt in `src/lib/server/<bereich>/`**, nicht in den Routen. Routen lesen Formulare, prüfen Rechte, rufen die Fachfunktion auf und melden die Änderung live.
- **Abgeleitetes wird berechnet, nicht gespeichert:** Zuständigkeit bei Wochenaufgaben, Punkte der Wertung, Personenzuordnung von Terminen. Geänderte Regeln wirken so auch rückwirkend, und es braucht keine Hintergrundjobs.
- **Wenige Abhängigkeiten.** Google-Anbindung, Live-Abgleich, Drag-and-drop und Diagramme sind selbst geschrieben; zur Laufzeit braucht die App nur `better-sqlite3` und `drizzle-orm`.

## 2. Systemkontext

```mermaid
flowchart LR
    subgraph clients["Geräte der Familie"]
        phone["Handys, Browser<br/>PWA mit Service Worker"]
        kiosk["Familiengerät<br/>Tablet im Kioskmodus"]
    end

    subgraph pi["Raspberry Pi 5"]
        ts["tailscale serve<br/>HTTPS :443 (Tailnet)"]
        subgraph docker["Docker"]
            caddy["Caddy (optional)<br/>HTTPS im Heimnetz"]
            app["Familienplaner<br/>SvelteKit, Node 24<br/>127.0.0.1:3000"]
            db[("SQLite<br/>/data/familienplaner.db")]
        end
    end

    google["Google Kalender<br/>Calendar API v3"]
    backup["Backup (restic)<br/>NAS"]

    phone -- "HTTPS über Tailscale" --> ts
    kiosk -- "HTTPS" --> ts
    phone -- "HTTPS im Heimnetz /<br/>WireGuard" --> caddy
    ts --> app
    caddy --> app
    app --> db
    app <-- "Service-Account (JWT)<br/>Abgleich alle 5 Min." --> google
    db -. "täglich" .-> backup
```

| Nachbarsystem | Richtung | Zweck |
| --- | --- | --- |
| Browser/PWA | eingehend, HTTPS | Seiten, Form Actions, Server-Sent Events, Offline-Abgleich |
| Tailscale (`tailscale serve`) | eingehend | TLS-Endpunkt im Tailnet, leitet auf `127.0.0.1:3000` |
| Caddy (Profil `lan`) | eingehend | gleicher Name und gleiches Zertifikat im Heimnetz (Pi-hole löst auf); optional nur bekannte Geräte (`LAN_ALLOWED_IPS`) |
| Google Calendar API | ausgehend | Termine lesen (inkrementell) und schreiben |
| restic | außerhalb der App | tägliche Sicherung der SQLite-Datei (siehe [setup.md](setup.md#72-tägliches-backup-mit-restic)) |

Die App selbst ist nie direkt aus dem Netz erreichbar; der Port ist an `127.0.0.1` gebunden.

## 3. Bausteine

### Schichten

```mermaid
flowchart TB
    subgraph browser["Browser"]
        pages["Svelte-Seiten und Komponenten<br/>src/routes/**/+page.svelte, src/lib/components"]
        clientlib["Client-Bibliothek<br/>live.svelte.ts, connection.svelte.ts,<br/>shopping/ (IndexedDB, Outbox), sortable"]
        sw["Service Worker<br/>src/service-worker"]
    end

    subgraph server["Node-Prozess"]
        hooks["hooks.server.ts<br/>Sitzung, Familiengerät, Zugriff"]
        routes["Routen<br/>+page.server.ts (load, actions)<br/>api/*/+server.ts"]
        domain["Fachmodule src/lib/server/<br/>auth · todos · shopping · calendar ·<br/>meals · chores · score · stats"]
        events["events.ts<br/>Ereignis-Bus"]
        dbmod["db/index.ts + schema.ts<br/>Drizzle, Migrationen"]
    end

    shared["Gemeinsame reine Logik (Client + Server)<br/>src/lib/calendar, chores, meals, school, savings, score, shopping/ops.ts, theme.ts, url.ts"]

    pages --> clientlib
    pages -- "HTTP: Seiten, __data.json, Form Actions" --> hooks
    clientlib -- "SSE /api/events, POST /api/einkauf/sync" --> hooks
    sw -- "fetch, Background Sync" --> hooks
    hooks --> routes --> domain --> dbmod
    routes --> events
    domain --> events
    events -- "SSE" --> clientlib
    pages -.-> shared
    domain -.-> shared
```

Abhängigkeiten zeigen nur nach unten: Routen kennen Fachmodule, Fachmodule kennen die Datenbank, aber nie umgekehrt. Fachmodule bekommen die Datenbank als Parameter (`db: Db`), damit Tests eine In-Memory-Datenbank übergeben können (`createTestDb()` aus `src/lib/server/db/test-db.ts`).

### Verzeichnisse

| Pfad | Inhalt |
| --- | --- |
| `src/hooks.server.ts` | Start des Kalender-Abgleichs und des Aufräumens der Anhänge (`init`), Demo oder echte Daten (Issue #222), Sitzung und Familiengerät prüfen, zentrale Zugriffsregeln, Darstellung ins HTML, `cache-control` |
| `src/env.ts` | Umgebungsvariablen (`DATABASE_URL`, `MIGRATIONS_DIR`, `ORIGIN`, `APP_REVISION`); Einstellungen wie der Google Kalender stehen in der Datenbank (`app_setting`) |
| `src/app.d.ts` | `App.Locals` (`person`, `sessionId`, `device`, `actor`, `demo`) und `CurrentPerson` |
| `src/routes/(app)/` | alle geschützten Seiten; das Layout leitet ohne Anmeldung auf `/login` um |
| `src/routes/api/` | `events` (Server-Sent Events), `einkauf/sync` (Offline-Abgleich), `sitzung` (Touch der Sitzung am Familiengerät, #94), `finanzen/export` (Excel-Export, nur Eltern), `anhaenge/[id]` (Foto eines Anhangs, Issue #67) |
| `src/routes/login`, `logout`, `einrichtung`, `geraet`, `healthz` | Anmeldung, Ersteinrichtung, Einstellungen des Familiengeräts und Abmelden mit Admin-PIN (`geraet/abmelden`), Healthcheck |
| `src/routes/demo` | Demo-Modus starten, neu aufsetzen, beenden; Seite „Die Demo ist beendet“ |
| `src/lib/demo.ts` | Demo-Modus: gesperrte Seiten, Kennzeichen der Antworten, PINs der Beispielfamilie |
| `src/lib/server/` | Fachlogik und Datenbank, nur auf dem Server |
| `src/lib/components/` | gemeinsame Svelte-Komponenten (Listenzeilen, Formulare, Kalenderansichten, Kiosk); nur Darstellung und Verdrahtung, Berechnungen liegen in den reinen Modulen darunter (Issue #72) |
| `src/lib/help/` | Hilfethemen je Seite (`topics.ts`, `Help<Bereich>.svelte`) |
| `src/lib/dates.ts` | Datums- und Zeitzonen-Hilfen für Client und Server (Issue #108): `TIME_ZONE`, `todayInBerlin`, `berlinDay`, `berlinDateTime`, `addDays`, `daysBetween`, `weekdayMon`, `mondayOf`, `isValidDate`; alle Bereiche nutzen nur diese |
| `src/lib/calendar`, `chores`, `meals`, `score` | reine Funktionen für Client und Server (Raster, Zeiträume, Zutaten-Parser, Punkte); dazu ausgelagerte Logik der Seiten (Issue #72): Kalender-Links (`calendar/links.ts`), Grid-Vorlagen und Listentage (`calendar/grid.ts`), Termin-Farben (`calendar/colors.ts`), Tage am Familiengerät (`calendar/upcoming.ts`), Aufgaben-Formular und -Links (`chores/form.ts`, `chores/links.ts`), Zutaten-Auswahl beim Einkaufen (`meals/shopping-picks.ts`), Wochenüberschriften im Essensplan (`meals/format.ts`), Texte der Familienwertung (`score/format.ts`) |
| `src/lib/reorder.ts` | Reihenfolge ohne Ziehen (Pfeil-Knöpfe ohne JavaScript) und Nachbarn `beforeId`/`afterId` für `SortableList` und die Wochenaufgaben |
| `src/lib/savings` | reine Funktionen des Kindersparplans (Issue #157): Kontoauszug mit berechneten Sparraten und Zinsen, Prognose (`ledger.ts`), Texte, Prozente und Zinsrhythmus (`format.ts`), Diagramm-Geometrie (`chart.ts`), Zustand einer Version, Vorschau und Links (`plan.ts`) |
| `src/lib/school` | reine Funktionen der Schule (Issue #66): Schultag aus Plan, Ferien, Feiertagen und Änderung (`day.ts`), Umschaltung heute/morgen um 15 Uhr (`focus.ts`), Uhrzeiten (`time.ts`), Fachfarben (`colors.ts`), Kürzel (`subjects.ts`), Noten prüfen und je Fach gruppieren (`grades.ts`) |
| `src/lib/finance` | reine, deterministische Geldrechnung der Finanzen: Cent-Beträge und Rundung (`money.ts`), Monate (`months.ts`), Kaskade, Blöcke, Konten-Netto, Flüsse, Versionen (`plan.ts`), Filter, Suche und Kaskadenbalken der Planansicht (`plan-list.ts`), Kanten des Geldflusses (`flow-graph.ts`) und ihre Anordnung in Pixeln (`flow-layout.ts`), Liquiditätsverlauf (`liquidity.ts`), Laufzeit vermögenswirksamer Leistungen (`vl.ts`), Geometrie der Diagramme (`charts.ts`), Eingaben auf der Seite „Monatsstände“ (`balance-edits.ts`), Verträge aus mehreren Versionen für den Export (`contracts.ts`), Jahresbeträge für die Einkommensteuer (`tax.ts`), erfundene Beispieldaten (`fixture.ts`) |
| `src/lib/shopping/` | Offline-Einkauf im Browser und Service Worker: Operationen, IndexedDB, Outbox |
| `src/service-worker/` | Caching und Background Sync |
| `static/` | Manifest, Icons, Monatsbilder, `offline.html` |
| `drizzle/` | SQL-Migrationen und Snapshots (eingecheckt) |
| `caddy/`, `scripts/lan-cert.sh` | optionaler Heimnetz-Zugang |
| `scripts/smoke-test.mjs`, `scripts/ci-summary.mjs`, `scripts/check-secrets.mjs` | Smoke-Test gegen den Build, Qualitätsbericht der CI, Geheimnissuche |
| `scripts/update.sh`, `scripts/status.sh`, `scripts/backup.sh` | Update auf dem Pi mit Zurückrollen, Betriebsstatus, tägliches Backup (restic) |

### Fachmodule (`src/lib/server/`)

| Modul | Verantwortung | Wichtige Dateien |
| --- | --- | --- |
| `auth` | PIN-Hash, Anmeldung mit Sperre, Sitzungen, Personen (für Anzeige und Auswahl überall `PersonRef` aus `listPersonRefs`), Familiengeräte, Gerät abmelden mit Admin-PIN, `requirePerson` für Actions | `pin.ts`, `login.ts`, `session.ts`, `persons.ts`, `devices.ts`, `device-logout.ts`, `guards.ts` |
| `finance` | Familienfinanzen (Issue #114): Konten, Kategorien, Versionen und Posten des Plans, Freigabe mit PIN, Protokoll, Excel-Export (eigener XLSX-Schreiber) | `accounts.ts`, `main-accounts.ts`, `categories.ts`, `plans.ts`, `parse.ts`, `view.ts`, `unlock.ts`, `audit.ts`, `export.ts`, `xlsx/` |
| `todos` | Todo-Listen, Einträge, Zuständige, Anzeige der Fälligkeiten | `lists.ts`, `items.ts`, `dates.ts`, `stats.ts` |
| `shopping` | Einkaufslisten, Artikelkatalog, Stammartikel, Kaufhistorie, Offline-Abgleich, Ausgaben | `lists.ts`, `items.ts`, `articles.ts`, `sync.ts`, `spending.ts`, `stats.ts`, `text.ts` |
| `attachments` | Fotos an Todos und Terminen (Issue #67): Dateityp an den ersten Bytes, Grenzen, Ablage unter `/data/anhaenge`, Löschfristen (berechnet), Löschen mit Rückgängig, täglicher Aufräumjob; `service.ts` liest den Ordner aus `DATABASE_URL` und startet den Job | `attachments.ts`, `files.ts`, `retention.ts`, `cleanup.ts`, `settings.ts`, `service.ts` |
| `calendar` | Zugangsdaten (Einstellungen), Google-Client, Abgleich in den Cache, Personenzuordnung, Termine schreiben | `settings.ts`, `google.ts`, `sync.ts`, `store.ts`, `assign.ts`, `write.ts`, `edit.ts`, `index.ts` |
| `push` | Push-Benachrichtigungen (Issue #234): Anmeldungen der Geräte, Einstellungen je Person, Texte, Verschlüsselung und Ausweis (Web Push mit `node:crypto`), Versand und tägliche Erinnerung | `store.ts`, `messages.ts`, `warnings.ts`, `crypto.ts`, `service.ts`, `index.ts` |
| `meals` | Rezepte, Tags, Bewertungen, Essensplan, Zutaten auf die Einkaufsliste | `recipes.ts`, `plan.ts`, `shopping.ts`, `stats.ts` |
| `chores` | Wochenaufgaben, berechnete Zuständigkeit, Übernehmen und Abhaken | `index.ts`, `stats.ts` |
| `school` | Schule (Issue #66): Stundenpläne der Kinder mit Zeitraster, Fächern, Wochenraster und Betreuung, Kopie zum Halbjahr, Änderungen für einen Tag mit Rückgängig, Noten; Übersicht für Startseite und Familiengerät; Formular-Parser mit Grenzen | `index.ts`, `plans.ts`, `changes.ts`, `grades.ts`, `parse.ts` |
| `savings` | Kindersparplan (Issue #157): Sparkonten der Kinder, Sparplan in Versionen ab Monat, Buchungen der Eltern (Einzahlung, Entnahme, Sparrate aussetzen) mit Prüfungen und Rückgängig; Formular-Parser mit Grenzen | `index.ts` |
| `score` | Protokoll erledigter Dinge, Punkte, Wochenwertung | `log.ts`, `index.ts` |
| `stats` | gemeinsame Hilfen für Statistik-Zeiträume | `common.ts` |
| `status` | Statusseite (Issue #125): Prüfungen wie `scripts/status.sh` im Container, Stand vom Pi aus `host-status.json` | `index.ts` |
| `demo` | Demo-Modus (Issue #222): Beispieldaten relativ zu heute, Kalender-Ersatz im Speicher, Lebenszyklus der Demo; die Beispieldaten nutzen auch die Screenshots der Website | `seed.ts`, `events.ts`, `season.ts`, `calendar.ts`, `service.ts`, `index.ts` |
| `about.ts` | Version der App aus `package.json` und Commit des Images für „Über die App“ | – |
| `events.ts` | Ereignis-Bus für den Live-Abgleich, einer für die echten Daten und einer für die Demo | – |
| `db` | Verbindung, Pragmas, Migrationen beim Start, Schema, In-Memory-Datenbank für Tests | `index.ts`, `context.ts`, `schema.ts`, `test-db.ts` |

Jedes Modul exportiert seine öffentliche Schnittstelle über `index.ts`; Routen importieren in der Regel von dort. Ausnahmen gibt es noch: Statistik- und Formularmodule (`*/stats.ts`, `calendar/event-form.ts`, `calendar/settings.ts`) und einige Routen mit direktem Schema-Zugriff, vor allem die Personenverwaltung (siehe [Code Review 12/2026](code-review-2026-12.md)).

## 4. Ablauf einer Anfrage

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser
    participant H as hooks.server.ts
    participant R as Route (load / action)
    participant F as Fachmodul
    participant D as SQLite
    participant E as events.ts

    B->>H: POST /todos/<id>?/add (Cookie session)
    H->>D: Sitzung prüfen (sha256(Token)), ggf. verlängern
    H->>H: Zugriffsregeln (401 / 403 / 409)
    H->>R: resolve(event)
    R->>R: Formular lesen und prüfen (fail(400) bei Fehlern)
    R->>F: addItem(db, …)
    F->>D: INSERT (synchron, better-sqlite3)
    R->>E: publish({ topic: 'todos', listId, personId })
    R-->>B: ActionResult
    Note over B: use:enhance lädt die Seite neu (invalidateAll)
    E-->>B: SSE an alle anderen offenen Geräte
```

**`hooks.server.ts`** ist die einzige Stelle mit zentraler Zugriffsprüfung:

0. Cookie `demo` → Demo-Modus, siehe [Abschnitt 10](#demo-modus-issue-222); alles Folgende gilt für die echten Daten.
1. Cookie `device` → `validateDeviceToken` (vor der Sitzung, weil persönliche Sitzungen am Gerät daran gebunden sind, #94).
2. Cookie `session` → `validateSessionToken`; gültig ⇒ `locals.person`, gleitende Verlängerung (am Familiengerät kurz, siehe Abschnitt 10).
3. Ohne Personen-Sitzung, mit gültigem Cookie `device` → Familiengerät (siehe [Abschnitt 10](#10-anmeldung-familiengerät-und-sicherheit)).
4. Ohne Person: `/api/*` und schreibende Anfragen unter `(app)` → **401**. Seitenaufrufe leitet das Layout-`load` auf `/login?redirectTo=…` um.
5. Die Darstellung (`system`/`light`/`dark`) wird per `transformPageChunk` ins HTML geschrieben (kein Aufblitzen beim Laden).
6. Jede Antwort bekommt Sicherheits-Header (`nosniff`, `X-Frame-Options`, `Referrer-Policy` …); die Content Security Policy setzt SvelteKit (`csp` in `vite.config.ts`). HTML mit persönlichen Daten bekommt `cache-control: private, no-store`.

**Routen** folgen einem festen Muster (Beispiel `src/routes/(app)/todos/[id]/+page.server.ts`):

- `load` ruft `depends('live:<topic>')` und liefert schlanke, fertig aufbereitete Daten.
- Jede Action holt die handelnde Person (`requirePerson(locals)` aus `server/auth/guards.ts`, in den `shared.server.ts` der Bereiche weitergereicht), prüft Eingaben über die Parser des Fachmoduls (`parseItemFields`, `parseChoreForm`, `parseEventForm` …), gibt bei Fehlern `fail(400, { values, errors })` zurück, ruft die Fachfunktion und danach `publish(...)`.
- Was mehrere Seiten eines Bereichs brauchen, liegt in `shared.server.ts` des Bereichs (`.server`, damit es nie im Browser landet).

## 5. Datenhaltung

### Datenbank

- **SQLite** über `better-sqlite3` (synchron) und **Drizzle ORM**. Eine Verbindung pro Prozess, angelegt in `src/lib/server/db/index.ts`.
- Pragmas: `journal_mode = WAL` (weniger Schreiblast auf der SD-Karte, Lesen blockiert Schreiben nicht), `foreign_keys = ON`, `busy_timeout = 5000`.
- **Migrationen** erzeugt `npm run db:generate` aus `schema.ts` in `drizzle/`; sie werden **beim Start** angewendet (`migrate(...)`). `db:push` wird nie verwendet (das npm-Skript dafür gibt es deshalb nicht).
- Mehrschrittige Änderungen laufen in `db.transaction(...)`; weil `better-sqlite3` synchron ist, gibt es innerhalb eines Requests keine verschränkten Schreibvorgänge.

### Konventionen im Schema

| Konvention | Umsetzung |
| --- | --- |
| IDs | `text`, `crypto.randomUUID()`; Ausnahmen: `calendar_event.id` (Google-ID), `meal_plan_entry.date`, `session.id` (Token-Hash) |
| Zeitpunkte | `integer` mit `mode: 'timestamp_ms'` |
| Kalendertage | `text` `"YYYY-MM-DD"`, immer **Europe/Berlin**; Hilfen in `src/lib/dates.ts` |
| Feste Werte | `text(…, { enum: KONSTANTE })` mit der Konstante aus dem reinen Modul (z. B. `ASSIGN_MODES`, `RATINGS`, `ACTIVITY_KINDS`, `CHANGE_KINDS`): nur Typen, keine Migration; gelesene Werte brauchen keinen Cast, falsche Werte fallen beim Schreiben im Typprüfer auf |
| Reihenfolgen | `position REAL`; Einfügen zwischen zwei Einträgen = Mittelwert der Nachbarn |
| Normalisierte Namen | `name_key` (klein, getrimmt) mit eindeutigem Index für Artikel und Tags; Rezepte haben `title_key` nur zum Sortieren und Suchen (gleiche Titel sind erlaubt) |
| Historie | Namen werden **kopiert** (`purchase.name`, `activity.title`, `meal_plan_entry.text`), damit Verläufe nach dem Löschen lesbar bleiben; Fremdschlüssel dort mit `on delete set null` |
| Personenbezug | `…_by`-Spalten mit `on delete set null`; Zuordnungstabellen mit `on delete cascade` |

### Datenmodell

```mermaid
erDiagram
    person ||--o{ session : "hat"
    session ||--o| push_subscription : "Push"
    person ||--o| push_setting : "Benachrichtigungen"
    person ||--o{ device : "legt an"
    todo_list ||--o{ todo_item : "enthält"
    todo_item ||--o{ todo_item_assignee : ""
    todo_item ||--o{ attachment : "Fotos"
    person |o--o{ attachment : "lädt hoch"
    person ||--o{ todo_item_assignee : "zuständig"
    shopping_list ||--o{ shopping_item : "enthält"
    article ||--o{ shopping_item : "Katalog"
    shopping_list |o--o{ article : "Geschäft"
    article |o--o{ purchase : ""
    shopping_list |o--o{ purchase : ""
    recipe ||--o{ recipe_ingredient : ""
    article |o--o{ recipe_ingredient : ""
    recipe ||--o{ recipe_tag : ""
    tag ||--o{ recipe_tag : ""
    recipe ||--o{ recipe_rating : ""
    person ||--o{ recipe_rating : ""
    recipe |o--o{ meal_plan_entry : ""
    chore ||--o{ chore_person : ""
    person ||--o{ chore_person : ""
    chore ||--o{ chore_occurrence : ""
    person |o--o{ activity : ""
    person |o--o{ fin_audit : "handelt"
    person |o--o{ fin_account : "Inhaber"
    fin_plan ||--o{ fin_plan_item : "enthält"
    fin_category ||--o{ fin_plan_item : "Block"
    fin_plan_item ||--o{ fin_plan_leg : "Buchungen"
    fin_account ||--o{ fin_plan_leg : "Spalte"
    fin_plan ||--o{ fin_plan_main_account : "Hauptkonten"
    fin_account ||--o{ fin_plan_main_account : "Hauptkonto"
    fin_account ||--o{ fin_balance : "Monatsstände"
    fin_account ||--o{ fin_savings_plan : "Sparplan"
    fin_account ||--o{ fin_savings_deposit : "Einmalzahlungen"
    fin_account |o--o{ fin_loan : "Rate von"
    fin_loan |o--o{ fin_plan_item : "Verweis (E-20)"
    fin_loan ||--o{ fin_loan_period : "Abschnitte"
    fin_loan ||--o{ fin_loan_special : "Sondertilgungen"
    fin_loan ||--o{ fin_loan_actual : "Restschuld laut Bank"
    fin_subsidy_model ||--o{ fin_subsidy_rule : "Fassungen"
    fin_account ||--o| fin_pension : "Vorsorgevertrag"
    fin_subsidy_model ||--o{ fin_pension : "Fördermodell"
    person |o--o{ fin_pension : "zulageberechtigt"
    fin_pension ||--o{ fin_pension_child : "Kinder"
    person |o--o{ fin_pension_child : "Kind"
    fin_pension ||--o{ fin_pension_year : "Beitragsjahre"
    person ||--o| fin_retirement_person : "Rentenbeginn"
    person ||--o{ fin_retirement_income : "Renten"
    fin_account ||--o| fin_retirement_account : "zählt für die Rente"
    person ||--o{ school_plan : "Stundenplan"
    school_plan ||--o{ school_period : "Zeitraster"
    school_plan ||--o{ school_subject : "Fächer"
    school_plan ||--o{ school_lesson : "Wochenraster"
    school_subject ||--o{ school_lesson : ""
    school_plan ||--o{ school_block : "Betreuung/AG"
    person ||--o{ school_day_change : "Änderung je Tag"
    person ||--o{ school_grade : "Noten"
    person ||--o| kid_savings_account : "Sparkonto"
    kid_savings_account ||--o{ kid_savings_rule : "Sparplan"
    kid_savings_account ||--o{ kid_savings_entry : "Buchungen"
```

Ohne Beziehungen im Bild: `calendar_event` und `calendar_sync_state` (Cache des Google-Kalenders), `shopping_sync_op` (Protokoll verarbeiteter Offline-Operationen).

| Tabelle | Zweck | Bemerkung |
| --- | --- | --- |
| `person` | Familienmitglied, Login, Farbe, Kürzel, Darstellung, Rolle | `pin_hash` (scrypt), Fehlversuche und Sperre, optional `google_email`; `role` Eltern/Kind, `is_admin` (setzt Eltern voraus) |
| `session` | Sitzung einer Person | `id` = SHA-256 des Tokens, 30 Tage gleitend; am Familiengerät mit `device_id` (cascade) und `max_expires_at`: 15 min gleitend, höchstens 1 h (#94) |
| `device` | Familiengerät (Kioskmodus) | `token_hash`, eigene Darstellung |
| `push_subscription` | Push-Anmeldung eines Geräts (Issue #234) | Schlüssel = Sitzung (`cascade`: Abmelden beendet auch Push), Adresse beim Push-Dienst (eindeutig), Schlüssel des Geräts, `origin` der App, letzter Erfolg und Fehler |
| `push_setting` | Benachrichtigungen je Person | Schalter, Uhrzeit, Tag der letzten Erinnerung; ohne Zeile gelten die Standards |
| `app_setting` | Einstellungen der App (Schlüssel → Wert) | Google Kalender: `google.calendarId`, `google.serviceAccountKey` (Geheimnis, verlässt den Server nie); Push: `push.vapidKey` (Geheimnis, nur der öffentliche Teil geht an den Browser), `push.reportedWarnings` (gemeldete Betriebswarnungen); Anhänge: `attachments.retentionDays` (Löschfrist, Standard 30) |
| `todo_list`, `todo_item`, `todo_item_assignee` | Todos | Fälligkeit als Tag, `done_at`/`done_by` |
| `attachment` | Foto an einem Todo **oder** Termin (Issue #67) | `todo_item_id` (`cascade`) oder `event_id` (Google-ID ohne Fremdschlüssel, weil ein Voll-Abgleich den Cache neu schreibt); `mime` (aus den Bytes), `size`, `keep` („Behalten“), `event_end_date` (letzter bekannter Tag des Termins), `missing_since` (Termin fehlt im Cache), `deleted_at` (gelöscht, wartet auf Rückgängig). Datei `/data/anhaenge/<id>.<jpg\|png\|webp>`; das Löschdatum wird berechnet |
| `shopping_list`, `shopping_item` | Einkaufslisten | `source`: manuell, stammartikel, essensplan; `checked_at`/`checked_by` |
| `article` | Artikelkatalog und Stammartikel | `recurring`, `interval_days`, `last_bought_at`, `list_id` = Geschäft |
| `purchase` | Kaufhistorie | eine Zeile je gekauftem Eintrag, sobald ein abgehakter Eintrag die Liste verlässt (Einkauf abschließen, Eintrag oder Liste löschen) |
| `shopping_sync_op` | Idempotenz des Offline-Abgleichs | merkt Op-ID → Ergebnis, 60 Tage |
| `calendar_event`, `calendar_sync_state` | Cache des Google-Kalenders | Rohwerte plus abgeleitete Berliner Tage und Uhrzeiten |
| `recipe`, `recipe_ingredient`, `tag`, `recipe_tag`, `recipe_rating` | Rezepte | Zutaten mit Zahl und normierter Einheit, verknüpft mit `article` |
| `meal_plan_entry` | Essensplan | ein Eintrag pro Tag (Primärschlüssel `date`), Rezept oder Freitext |
| `chore`, `chore_person`, `chore_occurrence` | Wochenaufgaben | Vorkommen entstehen erst beim Übernehmen oder Abhaken; `chore.points` = Punkte je Erledigung (Standard 10) |
| `fin_audit` | Protokoll des Finanzbereichs (Issue #114) | wer, wann, Aktion, Objekt – **ohne Beträge**; Name der Person als Kopie. Rollen, Konten, Kategorien, Versionen, Posten, Export, Freigabe; Anzeige unter Finanzen → Protokoll |
| `fin_account` | Konto = Spalte des Plans (US-3) | Art, Bank, Inhaber (set null = gemeinsam), Vollmacht als freier Text (`power_of_attorney`, Migration 0035), `position` = Spaltenreihenfolge, `is_main` = Hauptkonto (Gehaltskonto; mehrere möglich, mindestens eins, sobald es Konten gibt; der Unique-Index fiel mit Migration 0020), Liquiditätsverlauf mit Gehaltstag, Startstand (von Hand oder mit `start_from_balance` aus dem letzten Monatsstand; Migration 0021 schaltet es für bestehende Konten mit Liquiditätsverlauf ein, neue Konten haben es an) und Puffer, bei Depots Freistellungsauftrag, Teilfreistellung und Kirchensteuer (Migration 0026), bei vermögenswirksamen Leistungen (Art `vl`) Monat der ersten Rate `vl_start_month` (null = Beginn des Sparplans) und `vl_available_from` (null = sieben Jahre nach der ersten Rate; Migration 0030), `archived_at`; keine IBAN (E-8). Trägt Monatsstände und Sparplan (Stufe 2) |
| `fin_category` | Block des Plans mit Kaskadenstufe (`income`, `running`, `saving`, `other`) | Startliste per Migration 0018 |
| `fin_plan` | Version des Plans | gilt ab `valid_from` (`YYYY-MM`, eindeutig) bis zum Vormonat der nächsten; Hauptkonten ihrer Kaskade in `fin_plan_main_account` (Migration 0020; `main_account_id` aus 0019 ist veraltet und wird nur noch als erstes Hauptkonto mitgeschrieben, damit ein Zurückrollen weiter rechnet – in einem späteren Release entfernen); `lock_mode` `auto` (gesperrt, sobald eine neuere gilt), `locked` (von Hand), `unlocked` (abgelöst, aber entsperrt; „Wieder sperren“ setzt zurück). Gesperrte Versionen sind unveränderlich, und keine Änderung darf eine andere gesperrte Version entsperren (E-4) |
| `fin_plan_main_account` | Hauptkonten einer Version (E-21, mehrere Gehaltskonten) | Schlüssel Version + Konto; `cascade` beim Löschen der Version, `restrict` beim Konto. Beim Anlegen der Version vorbelegt (aktive Hauptkonten der Vorlage, sonst die aktuellen) |
| `fin_plan_item`, `fin_plan_leg` | Posten (Zeile) und Buchungen je Konto (Zellen) | Betrag je Monat oder Jahr, Buchungstag (1–30, 31 = letzter, 32 = vorletzter Tag im Monat, `src/lib/finance/booking-day.ts`), Gültigkeit mit „Ende unsicher“, Fälligkeitsmaske, Anbieter und Vertrags- oder Mitgliedsnummer (`provider`, `contract_number`, Migration 0035; gesammelt im Export auf dem Blatt „Verträge und Vollmachten“, Zusammenführung der Versionen in `src/lib/finance/contracts.ts`), Haken für die Einkommensteuer (`tax_relevant`, Migration 0037; Übersicht zum Drucken unter `/finanzen/plan/steuer`, auch in gesperrten Versionen änderbar, `src/lib/server/finance/tax.ts`); Legs mit Vorzeichen, Summe 0 bei Umbuchungen. Monatsanteile werden berechnet, nie gespeichert. Ab Stufe 3 optional Verweis auf einen Kredit (`loan_id`, `set null`) mit `loan_part` = `payment` (Rate) oder `special` (Sondertilgung); eine Kopie der Version übernimmt ihn |
| `fin_balance` | Monatsstand eines Kontos (Stufe 2, US-9) | Schlüssel Konto + Monat (`YYYY-MM`), höchstens ein Stand je Monat; Stichtag `date` (`YYYY-MM-DD` im Monat, nicht in der Zukunft, Migration 0036, Issue #224; null = Monatsletzter, `balances.ts` liefert immer einen Tag); Stand darf negativ sein, optional „davon eingezahlt“ (E-11), Kommentar (≤ 500), `updated_by`/`updated_at` (Bearbeiter, Konfliktprüfung). Fehlender Monat = keine Zeile (Lücke, nie 0). Fremdschlüssel `restrict`: Ein Konto mit Ständen lässt sich nur archivieren (E1) |
| `fin_savings_plan` | Abschnitt eines Sparplans (US-11) | ab `from_month` bis zum nächsten Abschnitt desselben Kontos (eindeutig je Konto), Startstand (null = Soll läuft weiter), Rate mit Monatsmaske, Rendite p. a. in Tausendstel Prozent, optional Ziel und Zielmonat; höchstens 20 je Konto. Das Soll wird berechnet, nie gespeichert. `cascade` mit dem Konto |
| `fin_savings_deposit` | Einmalzahlung in ein Depot (Migration 0033, wiederkehrend 0034) | Monat `YYYY-MM`, `every_months` 0 = einmalig oder 3/6/12 mit optionalem `to_month` (die Monate rechnet `src/lib/finance/deposits.ts`), Betrag über 0, Kommentar; mehrere je Monat möglich, höchstens 100 je Konto, anlegen nur bei der Art Depot. Geht über `loadInflows()` wie eine Zulage in Soll, Prognose, Entnahmeplan und Rente ein. `cascade` mit dem Konto |
| `fin_loan` | Kredit (Stufe 3, US-12, E-23c: kein Konto, keine Spalte) | Name, Bank, zahlendes Konto (nur Info, `set null`), Darlehensbetrag in Cent, Auszahlung (Datum), erste Rate (`YYYY-MM`), Sollzins in Tausendstel Prozent, Rate in Cent, Zinsbindung bis, Sondertilgungsrecht in Basispunkten je Kalenderjahr, Konvention (`monthly_30_360`, E-12), Beschreibung; höchstens 20. Tilgungsplan wird berechnet, nie gespeichert |
| `fin_loan_period` | Abschnitt (Anschlussfinanzierung, US-15) | ab `from_month` (nach der ersten Rate, eindeutig je Kredit) neuer Sollzins und neue Rate; höchstens 20; `cascade` |
| `fin_loan_special` | Sondertilgung (US-14) | `kind` monatlich/jährlich (`month` 1–12)/einmalig, ab `from_month`, optional bis `to_month`, Betrag, Kommentar; höchstens 100 je Kredit; `cascade` |
| `fin_loan_actual` | Restschuld laut Bank (US-15) | Datum (eindeutig je Kredit), Restschuld, Kommentar; höchstens 100 je Kredit; `cascade` |
| `fin_subsidy_model` | Fördermodell (Stufe 4, US-16) | Name, `key` der Vorlage (`avd`, `riester_old`, `fruehstart`) oder `custom`, Beschreibung; höchstens 20. Löschen nur ohne Vertrag (`restrict`) |
| `fin_subsidy_rule` | Fassung eines Fördermodells ab Beitragsjahr (US-16) | `from_year` (eindeutig je Modell, gilt bis zum Vorjahr der nächsten), `params` als JSON (Stufen der Grundzulage, Kinderzulage, Mindesteigenbeitrag, Einmalbonus, förderfähiger Höchstbetrag, staatliche Einzahlung je Monat; beim Lesen streng geprüft, `parseSubsidyParams`), Quelle (Pflicht), Prüfdatum, Notiz; höchstens 20 je Modell; `cascade` |
| `fin_pension` | Vorsorgevertrag eines Kontos der Art Altersvorsorge (US-17, US-18) | Schlüssel = Konto (`cascade`), Fördermodell (`restrict`), zulageberechtigte Person (`set null`) mit Geburtsdatum `YYYY-MM-DD` (nur hier, nicht an `person`), erstes Beitragsjahr |
| `fin_pension_child` | Kind mit Kinderzulage | Person (`set null`, Name als Kopie), Geburtsjahr, optional letztes Jahr; höchstens 10; `cascade` |
| `fin_pension_year` | Angaben je Beitragsjahr (US-17, E-13, E-14) | Schlüssel Konto + Jahr; Eigenbeitrag von Hand (leer = aus dem Plan), Mindesteigenbeitrag laut Anbieter, erhaltene Zulage mit Datum, Steuervorteil laut Bescheid (nur Dokumentation), Kommentar. Erwartete Zulage wird berechnet, nie gespeichert. Konto mit Beitragsjahren lässt sich nur archivieren |
| `fin_retirement` | Einstellungen der Rentenrechnung (Issue #153), höchstens eine Zeile (`id` = `main`) | Verzehr ja/nein und bis Alter, getrennt für Depots/Sparkonten und Altersvorsorge (Migration 0029), Notgroschen, Wohnen (`owned`, `loan`, `rent`) mit Instandhaltung und Miete, Annahmen im Jahr in Tausendstel Prozent (Inflation, Rentenanpassung, Rendite bis/in der Rente; das mittlere Szenario), dazu dieselben vier als `cautious_*` und `optimistic_*` (Migration 0031; null = Vorschlag aus dem mittleren), gemeinsame Steuererklärung und Schalter für den Reformentwurf (Migration 0032); die pauschalen Abzüge (`deduct_*`) sind seit Stufe 3 ungenutzt |
| `fin_retirement_person` | Elternteil in der Rechnung | Schlüssel = Person (`cascade`); Geburtsdatum (nur im Finanzbereich, nicht an `person`), Rentenalter in Monaten, Krankenversicherung (`statutory`, `voluntary`, `private` mit Beitrag, Zuschuss, Steigerung), Nettogehalt für die Übergangszeit |
| `fin_retirement_income` | Rente oder andere Einnahme | Person (`cascade`), `kind` (`statutory` höchstens eine je Person, `company`, `private`, `other`), Betrag, erreichte Anwartschaft, Tag der Mitteilung, Preisstand (`today`/`start`), Auszahlung (`monthly`/`once`), Beginn, Steigerung, Besteuerung (`cohort`, `yield`, `full`, `free`; null = üblich für die Art); höchstens 30 |
| `fin_retirement_rule` | Eigene oder geprüfte Fassung der Regelwerte (Stufe 3) | Schlüssel = Jahr; Werte als JSON (`readRules` prüft beim Speichern und Lesen), Quelle je Gruppe, Notiz, Prüfdatum; ohne Zeile gilt die mitgelieferte Fassung |
| `fin_retirement_item` | Zuordnung eines Plan-Postens zum Bedarf | Schlüssel = Name in Kleinbuchstaben (übersteht neue Versionen des Plans), `mode` (`auto`, `keep`, `amount`, `drop`). Ohne Zeile: „noch nicht zugeordnet“ |
| `fin_retirement_extra` | Zusätzlicher Bedarf | Name, Betrag, `position`; höchstens 50 |
| `fin_retirement_account` | Ausnahme, welche Konten zählen | Schlüssel = Konto (`cascade`); ohne Zeile zählen Depots, Spar- und Vorsorgekonten, die keinem Kind gehören |
| `school_plan` | Stundenplan eines Kindes (Issue #66) | gilt ab `valid_from` (eindeutig je Person) bis zum Vortag des nächsten Plans derselben Person, kein `valid_to`; nur für Personen mit Rolle Kind; höchstens 10 je Kind; `cascade` mit der Person |
| `school_period` | Zeitraster: Stunde `number` mit `start`/`end` (`HH:MM`, Wandzeit Berlin) | eindeutig je Plan und Nummer, fortlaufend ab 1; höchstens 12 |
| `school_subject` | Fach eines Plans | Name (eindeutig je Plan, ohne Groß-/Kleinschreibung), Kürzel, `farbe` = Schlüssel der festen Palette (nie CSS-Text), `bring` (Mitnehmen, durch Komma getrennt); je Plan, damit die Kopie unabhängig ist; höchstens 30 |
| `school_lesson` | Eintrag im Wochenraster | `weekday` 1–5, `period`, Fach (`cascade`); eindeutig je Plan, Tag und Stunde. Das Fach muss zum selben Plan gehören |
| `school_block` | Betreuung (`care`) oder AG (`club`) mit eigener Uhrzeit | zählt für „aus um“; höchstens 20 je Plan |
| `school_day_change` | Änderung für einen Tag (US-7) | an der **Person**, nicht am Plan (übersteht Planwechsel); eindeutig je Person und Tag; `kind` `cancel` (Stunden in `periods`), `end_early` (`end_time`), `off` (`reason`), `info`; dazu `bring`, `note`, `created_by` (am Familiengerät null) |
| `school_grade` | Note eines Kindes | Datum, Fach als **Name (Kopie)**, Note normiert (`1`–`6`, Tendenz `+`/`-` oder `2,5`), Notiz; ohne Gewichtung und Schnitt; höchstens 1000 je Kind |
| `kid_savings_account` | Sparkonto eines Kindes (Issue #157) | eines je Person (`unique`), `cascade` mit der Person; angelegt nur für die Rolle Kind (mit der ersten Version des Sparplans) |
| `kid_savings_rule` | Version des Sparplans ab `from_month` (`YYYY-MM`) | Sparrate `rate_cents`, Zinssatz `interest_bp` (Basispunkte, 3 % = 300, höchstens 20 %), `interval` `monthly`/`quarterly`/`yearly`; eindeutig je Konto und Monat; höchstens 120 je Konto |
| `kid_savings_entry` | Buchung der Eltern | `kind` `deposit`/`withdrawal` (Betrag positiv in Cent, höchstens 10.000 €) oder `skip` (Sparrate im Monat von `date` aussetzen, Betrag 0); `note` sieht das Kind; `created_by`; höchstens 5.000 je Konto. Sparraten und Zinsen werden **nicht** gespeichert |
| `activity` | Protokoll erledigter Dinge | Grundlage für Wertung und Statistik, Punkte werden berechnet; nur bei Aufgaben steht deren Punktwert beim Abhaken in `points` |

Die Felder sind in `src/lib/server/db/schema.ts` ausführlich kommentiert; das Schema ist die maßgebliche Quelle.

## 6. Live-Abgleich

Änderungen erscheinen ohne Neuladen auf allen offenen Geräten – per **Server-Sent Events**, nicht WebSockets.

```mermaid
sequenceDiagram
    participant A as Gerät A
    participant S as Server
    participant Bus as events.ts (EventEmitter)
    participant B as Gerät B

    B->>S: GET /api/events?topic=shopping (EventSource)
    S->>Bus: subscribe()
    A->>S: Form Action „abhaken“
    S->>Bus: publish({ topic: 'shopping', listId, personId })
    Bus-->>S: Ereignis
    S-->>B: SSE-Nachricht mit topic shopping
    Note over B: 150 ms entprellen, dann invalidate('live:shopping')
    B->>S: GET …/__data.json (nur betroffene load-Funktionen)
```

- **Server:** `publish()` aus `src/lib/server/events.ts` nach jeder erfolgreichen Änderung. Der Bus ist ein `EventEmitter` im Prozess – das genügt, weil die App als einzelner Prozess läuft.
- **Endpunkt** `src/routes/api/events/+server.ts`: Filter nach `topic`, `retry: 3000`, Kommentarzeile alle 25 s gegen Proxy-Timeouts, `x-accel-buffering: no`. Caddy reicht mit `flush_interval -1` sofort durch.
- **Client:** `live('<topic>')` aus `src/lib/live.svelte.ts` im Komponenten-Skript; im `load` `depends('live:<topic>')`. Mehrere Ereignisse in 150 ms ergeben ein Neuladen. Beim Zurückkehren in die App (`visibilitychange`) wird ohnehin neu geladen, weil Ereignisse verpasst sein können.
- **Topics** (`src/lib/live-topics.ts`): `todos`, `shopping`, `calendar`, `meals`, `chores`, `finance`, `school`, `savings`, `persons`. `persons` meldet `src/lib/server/auth/persons.ts` nach Anlegen, Ändern und Löschen einer Person (#107); `live()` hört es auf jeder Seite mit und lädt dann mit `invalidateAll()` alles neu (auch die Kopfzeile), weil Namen, Kürzel und Farben fast überall stehen – ein `depends` ist dafür nicht nötig. `finance` steht zusätzlich in `PARENT_ONLY_TOPICS`: `/api/events` liefert es nur an Eltern (nie an Kinder oder Familiengeräte), das Ereignis enthält nur das Topic.

## 7. Google-Kalender

Google bleibt die Quelle der Termine; die App hält einen **Cache in SQLite** und liest nur daraus.

```mermaid
flowchart LR
    subgraph app["Familienplaner"]
        sched["Scheduler<br/>alle 5 Min. + beim Start"]
        stale["syncIfStale<br/>beim Öffnen von Start und Kalender"]
        sync["sync.ts<br/>inkrementell mit syncToken,<br/>täglich voll"]
        cache[("calendar_event<br/>calendar_sync_state")]
        store["store.ts + assign.ts<br/>Lesen, Personen zuordnen"]
        write["index.ts / write.ts / edit.ts<br/>anlegen, ändern, löschen"]
    end
    google["Google Calendar API"]

    sched --> sync
    stale --> sync
    sync <--> google
    sync --> cache
    cache --> store
    write -- "insert / patch / delete" --> google
    write -- "danach sofort abgleichen<br/>+ publish('calendar')" --> sync
```

- **Zugang:** Service-Account; Kalender-ID und Schlüssel tragen Admins unter Einstellungen → Google Kalender ein (`settings.ts` prüft die JSON-Datei und speichert nur `client_email`, `private_key`, `token_uri` in `app_setting`; die Seite sieht nur die E-Mail). `index.ts` liest die Zugangsdaten einmal und verwirft sie samt Client beim Speichern, ein Neustart ist nicht nötig. Die Steuerung steckt in `createCalendarService({ db, createClient, now })` (Zustand gekapselt, testbar mit `createTestDb()` und gefälschtem Client); `index.ts` exportiert eine Instanz, die die echte Datenbank erst beim ersten Zugriff lädt. `google.ts` signiert das JWT selbst mit `node:crypto` und spricht REST per `fetch` (kein `googleapis`-Paket). Ohne Zugangsdaten ist der Kalender „nicht eingerichtet“ – der Timer läuft, tut aber nichts. „Entfernen“ löscht Zugangsdaten, Cache und Abgleich-Stand.
- **Abgleich** (`sync.ts`, Begründung im Dateikopf): inkrementell mit `syncToken`; einmal täglich Voll-Abgleich ab heute − 92 Tage ohne `timeMax`, gespeichert wird bis heute + 550 Tage. `410 Gone` ⇒ Token verwerfen, voll abgleichen. Ohne Änderungen wird nichts geschrieben. Fehler landen deutsch in `calendar_sync_state.last_error`, der Abgleich wirft nie.
- **Nebenläufigkeit:** Eine Promise-Sperre (`running`) sorgt dafür, dass nie zwei Abgleiche gleichzeitig laufen. Der Scheduler-Timer hängt an `globalThis`, damit HMR im Dev-Server keinen zweiten startet.
- **Seitenaufrufe** warten höchstens kurz auf einen fälligen Abgleich (`syncIfStale(maxAge, timeout)`, z. B. 1,5 s auf der Startseite).
- **Personenzuordnung** (`assign.ts`) wird **beim Lesen** berechnet: zuerst ein Titel-Präfix (`PG+CG: …`, `[Anna, Ben] …`), sonst Gäste-E-Mails, die zu `person.google_email` passen; sonst „Familie“. Geänderte Kürzel wirken dadurch sofort.
- **Feiertage und Schulferien** kommen nicht aus Google, sondern aus dem Code (`src/lib/calendar/`), und gelten für Baden-Württemberg. Feiertage berechnet `holidays.ts` für jedes Jahr (Osterformel). Schulferien lassen sich nicht berechnen: `school-holidays.ts` ist eine feste Tabelle nach den Angaben von Kultusministerium und KMK (Quellen im Dateikopf), ohne Abruf fremder Server zur Laufzeit. Sie reicht so weit, wie die Termine veröffentlicht sind, und wird einmal im Jahr ergänzt ([Betrieb, Abschnitt 3](betrieb.md#3-regelmäßige-aufgaben)). Bewegliche Ferientage legt jede Schule selbst fest; sie fehlen. Plan, Monat und Liste markieren Ferien mit einem gelben Streifen bzw. Hinweis (Issue #64).
- **Schreiben:** Anlegen setzt die Personen als Präfix in den Titel. Ändern liest den Termin frisch aus Google und schickt ein `PATCH` (Gäste, Erinnerungen, Farbe bleiben erhalten); Serien wahlweise als Instanz oder ganze Serie. Nach jeder Änderung wird abgeglichen und `calendar` live gemeldet.

## 8. Offline-Einkauf und Service Worker

Einkaufslisten funktionieren im Funkloch: Abhaken, Hinzufügen, Vorschläge übernehmen und Einkauf abschließen werden auf dem Gerät gesammelt und später abgeglichen.

```mermaid
flowchart LR
    subgraph device["Gerät"]
        page["Einkaufsliste<br/>einkauf/[id]/+page.svelte"]
        state["offline.svelte.ts<br/>Netzstatus, Auslöser"]
        idb[("IndexedDB familienplaner-offline<br/>outbox · snapshots · meta")]
        core["sync-core.ts<br/>flushOutbox()"]
        sw["Service Worker<br/>Seiten-Cache, Background Sync"]
    end
    api["POST /api/einkauf/sync"]
    srv["server/shopping/sync.ts<br/>applySyncOps"]
    db[("SQLite<br/>shopping_item, shopping_sync_op")]

    page -- "Operation (UUID)" --> state --> idb
    page -- "zeigt Stand + wartende Ops" --> idb
    state --> core
    sw -- "sync: einkauf-sync" --> core
    core -- "bis 100 Ops je Stapel" --> api --> srv --> db
    srv -- "publish('shopping')" --> page
```

**Operationen** (`src/lib/shopping/ops.ts`, gemeinsam für Browser, Service Worker und Server): `check` (Zielzustand, nicht „umschalten“), `add` (Eintrags-ID vom Gerät), `suggest` (Stammartikel übernehmen), `finish` (Einkauf abschließen: die Eintrags-IDs, die auf dem Gerät im Wagen lagen, optional Betrag in Cent und – nur am Familiengerät – die gewählte Person; Issue #62). Jede Operation trägt eine UUID und den Zeitpunkt auf dem Gerät. Mit JavaScript läuft auch online jedes Abschließen über die Warteschlange; die Form Action `finish` bleibt für Browser ohne JavaScript oder ohne IndexedDB.

**Abgleich auf dem Server** (`src/lib/server/shopping/sync.ts`):

- **Idempotent:** `shopping_sync_op` merkt sich verarbeitete Op-IDs (60 Tage); doppelt gesendete Operationen liefern das gespeicherte Ergebnis. Deshalb dürfen Seite und Service Worker gleichzeitig senden.
- **Reihenfolge und Isolation:** Operationen laufen in der gesendeten Reihenfolge, jede in eigener Transaktion; ein Fehler bricht den Rest nicht ab. Höchstens 500 je Anfrage.
- **Konfliktregeln:** Abhaken gewinnt mit dem frühesten Zeitpunkt; Zurücknehmen nur, wenn der Haken nicht erst danach gesetzt wurde (sonst `stale`). Hinzufügen eines Artikels, der schon offen auf der Liste steht, nimmt den vorhandenen Eintrag (`duplicate`) und merkt die Zuordnung Geräte-ID → Server-ID.
- **Einkauf abschließen:** zählt nur die Einträge aus der Operation, die auf dem Server noch abgehakt sind. Was andere inzwischen zusätzlich abgehakt haben, bleibt im Wagen; was ein anderes Gerät zurückgenommen hat, bleibt offen auf der Liste. Ist nichts mehr davon da (schon anderswo abgeschlossen), wird nichts protokolliert (`empty`) – keine doppelten Punkte, kein doppelter Betrag. Protokoll und Punkte (`activity`) bekommen den Zeitpunkt vom Gerät (höchstens „jetzt“), die Kaufhistorie (`purchase`) wie online die Abhakzeit je Eintrag.
- **Person beim Abschließen:** mit Personen-Anmeldung immer die angemeldete Person (die Person in der Operation wird ignoriert). Am Familiengerät liest die Seite die Auswahl „Wer bist du?“ aus dem Cookie `fp_actor`, löscht es und legt die Person in die Operation – offline wäre das Cookie nach 15 s abgelaufen. Der Server übernimmt sie nur, wenn es die Person gibt, sonst zählt der Einkauf für niemanden. Am Gerät kann ohnehin jede Person ausgewählt werden; die Operation gibt also keine zusätzlichen Rechte.
- **Ergebnisse:** endgültig sind `ok`, `duplicate`, `stale`, `gone`, `list_gone`, `empty` und `invalid` (nur unbrauchbare Eingaben aus `parseSyncOp`); die Liste zeigt verworfene Operationen als kurze Meldung.
- **Unerwartete Fehler** (z. B. `SQLITE_BUSY`, Programmfehler; Issue #105): Die Transaktion rollt zurück, nichts wird gespeichert – auch nicht in `shopping_sync_op` –, der Server schreibt `[einkauf] Abgleich: Operation … fehlgeschlagen` ins Log und meldet `error`. Spätere Operationen desselben Stapels auf dieselben Einträge (bei `finish` alle Einträge aus dem Wagen) meldet er als `blocked`, ohne sie anzufassen – sonst käme z. B. ein erneut gesendetes Abhaken nach dem schon übernommenen Zurücknehmen an. Der Rest des Stapels läuft weiter.
- **Protokollversion:** Das Gerät sendet `{ ops, version: 2 }`. Ältere Geräte (Seite oder Service Worker aus dem Cache) kennen `error`/`blocked` nicht und löschen alles Gesendete; ihnen antwortet der Server bei solchen Ergebnissen mit **503** – dann behalten sie den ganzen Stapel und senden ihn später erneut (schon Übernommenes ist dank Op-Protokoll harmlos). Umgekehrt (neues Gerät, alter Server) meldet der Server Fehler noch als `invalid`; das ist das bisherige Verhalten.

**Abgleich auf dem Gerät** (`src/lib/shopping/sync-core.ts`): sendet die Warteschlange in Stapeln zu 100 in Reihenfolge. Endgültige Ergebnisse entfernen die Operation aus der Outbox (auch Operationen ohne Ergebnis, d. h. ohne brauchbare ID). `error` und `blocked` bleiben an ihrer Stelle in der Outbox – damit bleibt die Reihenfolge auch beim nächsten Versuch erhalten – und der Lauf endet mit Status `retry` (Server erreichbar, die Auslöser unten versuchen es erneut; der Service Worker wirft, damit Background Sync später wiederholt). Die Liste zeigt solange nur „n Änderungen werden übertragen“ wie bei langsamer Verbindung, keine Fehlermeldung. Bei `error` zählt das Gerät Fehlversuche (`retry: { attempts, firstErrorAt }` am Outbox-Eintrag, wird nicht mitgesendet); `blocked` zählt nicht. **Giftoperationen:** Erst nach mindestens 10 Fehlversuchen **und** einer Stunde seit dem ersten gibt das Gerät auf und meldet „… konnte nicht übernommen werden: Fehler auf dem Server“. Beides, weil zügiges Abhaken viele Versuche in Sekunden auslöst, vorübergehende Fehler (gesperrte Datenbank, Update mit Rücksprung) aber nach Minuten vorbei sind; ohne Grenze blieben Bearbeiten, Sortieren und Löschen dauerhaft gesperrt, weil sie eine leere Warteschlange voraussetzen.

**Ohne IndexedDB:** Scheitert das Speichern in der Outbox (Speicher voll, privater Modus, Safari hat aufgeräumt), schickt die Einkaufsliste genau diese Aktion stattdessen an die Form Action (`enqueueOrPost` in `einkauf/[id]/+page.svelte`; am Familiengerät mit der gewählten Person als Cookie). Danach laufen alle Aktionen direkt über die Form Actions (`storageUnavailable`). Ist auch der Server nicht erreichbar, erscheint „Die Änderung konnte nicht gespeichert werden“.

**Auslöser** für den Abgleich (`offline.svelte.ts`): nach jeder neuen Operation, bei `online`, bei Rückkehr in die App, beim Laden, alle 30 s solange etwas wartet, und per Background Sync, wo der Browser es kann.

**Service Worker** (`src/service-worker/index.ts`, Strategie im Dateikopf; welche Anfrage wie behandelt wird, was in den Seiten-Cache darf und wann Background Sync wiederholt, steht als reine Funktionen getestet in `src/lib/shopping/sw-rules.ts`):

| Anfrage | Strategie |
| --- | --- |
| Build-Dateien und `static/` | beim Installieren vorab gecacht, danach cache-first; Cache je Build-Version |
| Startseite `/`, `/einkauf`, `/einkauf/<id>` (HTML und `__data.json`) | network-first, nach 4 s oder ohne Netz der letzte Stand aus dem Seiten-Cache |
| andere Seiten offline | `offline.html` („offline nicht verfügbar“), Daten-Requests mit 503 |
| POST, `/api/*`, fremde Origins | unverändert durch |
| Push-Nachricht | immer sichtbar anzeigen, Antippen öffnet die Seite (Issue #234) |

Die Startseite lässt beim Öffnen alle Einkaufslisten vorab speichern. `connection.svelte.ts` fragt `/healthz` und graut Bereiche aus, die nur online gehen. Beim Abmelden werden IndexedDB und Seiten-Cache gelöscht.

## 9. Fachliche Bereiche

### Todos

Listen sind sortierbar; Einträge innerhalb einer Liste sind nach Fälligkeit sortiert. Zuständige über `todo_item_assignee`. „Meine Todos“ (`myTodos`) und die Startseite filtern über alle Listen; am Familiengerät zeigt die Übersicht stattdessen „Alle Todos“ (`allTodos`). Abhaken schreibt einen `activity`-Eintrag (für Wertung und Statistik), Zurücknehmen löscht ihn.

### Push-Benachrichtigungen (Issue #234)

Jede Person schaltet sie unter „Mein Konto“ je Gerät ein. Der Browser meldet sich bei seinem Push-Dienst (Apple, Google, Mozilla, Microsoft) an und schickt Adresse und Schlüssel an `/api/push` (`POST`, `DELETE`); die Anmeldung gehört zur Sitzung. Der Pi braucht nur ausgehendes Internet, das Handy empfängt auch ohne Tailscale.

- **Neu zugewiesen:** Die Actions zum Anlegen und Ändern rufen `notifyAssigned` auf. Der Dienst sammelt eine Minute lang (im Speicher, ein Neustart verwirft das), prüft dann, ob die Todos noch offen und zugewiesen sind, und schickt eine Nachricht je Person. Wer selbst zuweist, bekommt nichts.
- **Heute fällig:** ein Zeitgeber über `init` prüft jede Minute in Berliner Zeit, wessen Uhrzeit erreicht ist (bis drei Stunden später nachholen). `last_reminder_date` wird **vor** dem Senden gesetzt; erreicht die Nachricht kein Gerät, folgt nach zehn Minuten ein neuer Versuch.
- **Betriebswarnungen** (Issue #61, `warnings.ts`): Alle 30 Minuten wertet die App dieselben Punkte aus wie die Statusseite (`collectStatus`, samt `host-status.json` vom Pi) und meldet Admins neue Warnungen. Eine Warnung zählt erst bei der zweiten Prüfung nacheinander, gesendet wird zwischen 8 und 21 Uhr, nach einer Woche noch einmal. Was gemeldet ist, steht in `app_setting` (`push.reportedWarnings`) und gilt erst, wenn mindestens ein Gerät erreicht wurde. „Updates“ und „Push“ lösen nichts aus.
- **Versand** (`service.ts`, Datenbank, Uhr und `fetch` übergeben): verschlüsselt für genau ein Gerät, Zeitlimit 10 s, keine Weiterleitungen. 404 und 410 melden das Gerät ab, andere Fehler stehen in `last_error` und auf der Statusseite.
- **Kopien der Datenbank** senden nichts: Die Anmeldung merkt sich `ORIGIN`, gesendet wird nur, wenn sie passt. Ohne `ORIGIN` gibt es keine Benachrichtigungen.
- **Im Browser** (`src/lib/push/`): `restorePush` meldet das Gerät beim Öffnen der App still neu an, wenn die Demo mit dem Speicher auch die Push-Anmeldung gelöscht hat. Der Service Worker zeigt jede Nachricht an und öffnet beim Antippen die Seite. Das kleine Symbol in der Android-Statusleiste ist `static/icons/badge-96.png` (weiß auf transparent, Vorlage `badge.svg`).
- Nicht am Familiengerät und nicht in der Demo.

### Anhänge (Fotos an Todos und Terminen, Issue #67)

- **Ablage:** Dateien unter `/data/anhaenge/<id>.<jpg|png|webp>` (Ordner neben der Datenbank, `attachmentsDirFor(DATABASE_URL)`; lokal `anhaenge/` im Projekt, nicht eingecheckt), Zeilen in `attachment`. Nicht in Google Drive: kein zusätzliches Recht für das Dienstkonto, private Schreiben bleiben im eigenen Backup.
- **Hochladen** (Form Action `attachUpload` auf der Todo-Seite bzw. dem Kalender, gemeinsam in `src/routes/(app)/attachment-actions.server.ts`): Mit JavaScript verkleinert der Browser das Foto per Canvas auf 2000 px lange Kante, JPEG 0,8 (`src/lib/attachments/shrink.ts`; entfernt EXIF samt GPS) und lädt es per XHR mit Fortschritt hoch; ohne JavaScript geht die Originaldatei als `multipart/form-data`. Der Server erkennt den Typ an den ersten Bytes (nur JPEG, PNG, WebP), höchstens 5 MB je Datei, 10 je Ziel und 2 GB insgesamt (`BODY_SIZE_LIMIT=6M` im Dockerfile). Er schreibt erst eine temporäre Datei, benennt sie um und legt dann – nach erneuter Prüfung der Grenzen in einer Transaktion – die Zeile an.
- **Beim Anlegen** (`PhotoPicker.svelte`): Ohne JavaScript gehen die Dateien als Feld `file` mit dem Formular (`add` der Todo-Liste bzw. „Neuer Termin“, beide `multipart/form-data`); der Server hängt sie mit `attachFormFiles` an das neue Ziel. Mit JavaScript bleiben sie im Browser, das Formular meldet nur `photoCount`; nach dem Anlegen lädt der Browser sie einzeln an `attachUpload` des neuen Ziels hoch (`src/lib/attachments/upload.ts`, wie bei bestehenden Anhängen) – so gilt `BODY_SIZE_LIMIT` je Foto statt für alle zusammen. Die Todo-Action gibt dafür die neue `id` zurück; der Kalender leitet mit `termin=<id>` weiter, wobei `findCachedEventId` den Termin nach dem Abgleich im Cache sucht (bei Serien die erste Instanz). Fehler nach der Weiterleitung zeigt das Termin-Fenster aus `page.state.attachmentErrors`; ohne JavaScript zeigt „Neuer Termin“ sie mit „Zum Termin“ statt erneut anzulegen.
- **Ausliefern:** `GET /api/anhaenge/<id>` nur angemeldet (zentrale Prüfung für `/api`), mit gespeichertem Typ, `nosniff`, eigener CSP (`default-src 'none'; sandbox`) und `cache-control: private, no-store` wie alle persönlichen Daten.
- **Anzeige:** `Attachments.svelte` – Karte „Anhänge“ auf der Todo-Seite, Zeile mit Büroklammer im Termin-Fenster. Vollbild über `?anhang=<id>` (ohne JavaScript) bzw. shallow routing (`page.state.attachment`).
- **Löschen** markiert nur (`deleted_at`) und zeigt „Rückgängig“. Wird ein Todo gelöscht, löst die Liste vorher seine Fotos (`detachTodoAttachments`); „Rückgängig“ hängt sie an das neu angelegte Todo (`reattachTodoAttachments`). „Erledigte löschen“ und das Löschen einer Liste nehmen die Zeilen per `cascade` mit.
- **Löschfristen** (`retention.ts`, berechnet): Todo erledigt + Frist, Termin-Ende + Frist (Standard 30 Tage, `app_setting`), Termin fehlt im Cache + 7 Tage, „Behalten“ nie. Der **Aufräumjob** (`cleanup.ts`, über `init`, mit Sperre, 5 Minuten nach dem Start und dann täglich) merkt sich das Ende verschobener Termine, markiert fehlende (nur bei frischem Abgleich und nur im Zeitfenster des Abgleichs), entfernt Abgelaufenes, Gelöschtes nach einer Stunde, verwaiste Dateien und Zeilen ohne Datei. Live gemeldet wird unter `todos` bzw. `calendar`.
- **Rechte:** Jede angemeldete Person darf hochladen, löschen und „Behalten“ umschalten; am Familiengerät ohne „Wer bist du?“ (Issue #65, gespeichert ohne Person).

### Einkauf

- Jede Eingabe wird über den **Artikelkatalog** (`article`, eindeutig über `name_key`) geführt; „2 l Milch“ wird in Menge und Name zerlegt (`shopping/text.ts`).
- **Stammartikel** sind Artikel mit `recurring` und `interval_days`; fällig, wenn `last_bought_at + interval_days` erreicht ist. Sie erscheinen als Vorschlag auf der Liste ihres Stammgeschäfts.
- **Einkauf abschließen** entfernt die abgehakten Einträge, schreibt je Eintrag eine `purchase`-Zeile, setzt `last_bought_at` und protokolliert einen Einkauf in `activity` (optional mit Betrag in Cent). Geht auch offline (Operation `finish`, [Abschnitt 8](#8-offline-einkauf-und-service-worker)).

### Essensplan und Rezepte

- Zutaten werden zeilenweise eingegeben und von `src/lib/meals/ingredients.ts` in Menge, normierte Einheit, Name und Zusatz zerlegt; jede Zutat ist mit einem Katalogartikel verknüpft.
- Ein Eintrag pro Tag (`meal_plan_entry`, Primärschlüssel `date`). Verschieben fügt ein und rückt nachfolgende Tage weiter (siehe UX-Richtlinien).
- Zufallsauswahl lässt kürzlich gekochte und mit „nicht wieder“ bewertete Rezepte aus.
- **Bewertungen** je Person in `recipe_rating` (eine Zeile je Rezept und Person). Die Rezeptseite und „Wie war gestern …?“ (`yesterdayToRate`) zeigen, wer wie bewertet hat. Am Familiengerät gibt es keine eigene Bewertung: Das Formular schickt `toggle`, der Server setzt die Stufe für die bei „Wer bist du?“ gewählte Person bzw. nimmt sie zurück, wenn sie diese schon hat (`toggleRating`); „Wie war gestern“ bleibt dort, bis alle bewertet haben (Issue #68).
- „Zutaten einkaufen“ (`server/meals/shopping.ts`) summiert die Zutaten eines Zeitraums (g/kg, ml/l werden umgerechnet) und schlägt je Zutat das Geschäft vor: Geschäft des Artikels, sonst Liste des letzten Kaufs, sonst zuletzt benutzte Liste.

### Wochenaufgaben

- Eine Aufgabe fällt einmal pro Zeitraum an (`frequency_unit` × `frequency_count` ab `start_date`). Zeiträume und Rotation sind **reine Funktionen** in `src/lib/chores/periods.ts`.
- **Zuständigkeit wird aus dem Datum berechnet** (offen, fest oder reihum mit Anker und Wechselintervall) – kein Job, keine vorab erzeugten Zeilen.
- **Person löschen** (#107, `src/lib/server/chores/remove-person.ts`, in der Transaktion von `deletePerson`): Die Einteilung bleibt. Bei Reihum rückt der Anker auf den Beginn des laufenden Wechsel-Zeitraums und die Stelle auf die Person, die gerade dran ist; war es die gelöschte, die nächste in der Reihenfolge (nach der letzten die erste). Bleibt eine Person, wird die Aufgabe „fest“, bleibt keine, „offen“ (auch bei „fest“).
- `chore_occurrence` entsteht erst, wenn jemand ein einzelnes Mal übernimmt oder abhakt; das übersteuert die berechnete Zuständigkeit nur für dieses Mal.
- Auf der Startseite (auch am Familiengerät) stehen die Aufgaben nach Wiederholung sortiert (`sortByFrequency`: täglich, wöchentlich, alle 2 Wochen, monatlich); innerhalb gleicher Wiederholung gilt die eigene Reihenfolge (`chore.position`).

### Schule (Issue #66)

- **Stundenplan je Kind** mit Zeitraster, Fächern, Wochenraster Mo–Fr und Betreuung/AGs. Zum Halbjahr legt man den Plan als **Kopie** an (eine Transaktion, neue IDs); der alte gilt dann bis zum Vortag. Es gibt keine A/B-Wochen.
- **Abgeleitetes wird berechnet** (`src/lib/school/day.ts`), nichts je Tag gespeichert: Reihenfolge der Prüfungen Wochenende → kein Plan → schulfrei laut Änderung → gesetzlicher Feiertag (`holidays.ts`) → Schulferien BW (`school-holidays.ts`) → Unterricht. Ausgefallene Stunden bleiben in der Liste und sind markiert. „aus um“ ist das spätere Ende von Unterricht und Betreuung; **Mitnehmen** fasst die Angaben der stattfindenden Fächer und den Zusatz der Änderung ohne Dopplungen zusammen.
- **Heute oder morgen:** bis 15:00 Uhr Berliner Zeit heute, danach der nächste Werktag (`focus.ts`). Die Startseite (auch am Familiengerät) lädt mit `overview` je Kind die nächsten drei Werktage samt Datum; `SchoolCard.svelte` wählt im Browser mit `schoolCard` (`src/lib/school/card.ts`) den Tag und prüft ihn jede Minute neu, ohne Anfrage. So stimmt die Karte nach 15 Uhr und offline aus dem Seiten-Cache bis zu drei Schultage lang. Ein angemeldetes Kind sieht nur die eigene Zeile mit seinen Fächern, sonst steht je Kind eine Zeile da; die Startseite hängt an `live:school`.
- **Noten** gibt es je Kind; die Seite fasst sie je Fach zusammen (`gradesBySubject`, Issue #230), Kürzel und Farbe aus dem gültigen, sonst dem jüngsten Plan mit dem Fach, sonst grau. Das Fach ist eine Kopie des Namens. Zur Auswahl stehen die Fächer des am Tag gültigen Plans (sonst des zuletzt angelegten) als Chips (`gradeSubjectChoices`); beim Bearbeiten bleibt das Fach der Note grau wählbar, auch wenn es im Plan fehlt. Ein frei eingegebenes Fach wird an die Schreibweise eines bekannten angeglichen (`gradeSubjects`).
- **Rechte:** Stundenpläne und Noten gibt es nur für Personen mit Rolle Kind; bearbeiten dürfen alle Angemeldeten. Löschen von Änderungen und Noten mit Rückgängig (die Werte kommen vom Browser zurück und werden erneut geprüft).
- **Seiten** unter `src/routes/(app)/schule/` (Menüpunkt „Schule“, Symbol Buch): `/schule` zeigt die Woche Mo–Fr eines Kindes (die mit dem gemeinten Tag oder die, in der `?tag=` liegt; keine Tagesansicht) (`?kind=`, zuletzt gewähltes Kind im Cookie `fp_schule_kind`), Chips nur für Kinder mit Plan. Bearbeiten unter `/schule/plaene` (alle Kinder mit Plänen), `/schule/neu`, `/schule/plan/[planId]` (gilt ab, Wochenraster je Wochentag `?tag=1…5`) mit `zeitraster`, `faecher[/subjectId]` und `betreuung[/blockId]`; Noten unter `/schule/noten[/id]`. Änderungen für einen Tag unter `/schule/aenderung/neu` (`?kind=&tag=`; gibt es für den Tag schon eine, öffnet sie sich) und `/schule/aenderung/[id]`; gelöscht wird über die Action `deleteChange` von `/schule` mit Kind und Tag in der Query, dort steht „Rückgängig“ (`restoreChange`). Gemeinsames in `schule/shared.server.ts` (`requirePerson`, `chooseChild`, `dayHref`, `notify` mit Topic `school`).
- **Familiengerät:** darf im Bereich Schule alles – Stundenplan ansehen, Änderungen für einen Tag, Pläne bearbeiten, Noten ansehen und erfassen –, ohne „Wer bist du?“ (`created_by` dann null). Es gibt keine Sperre im Hook (Entscheidung 25.12.2026, ersetzt E-5).

### Kindersparplan (Issue #157)

- **Virtuelles Sparkonto je Kind bei den Eltern.** Gespeichert sind nur der Sparplan (Versionen ab Monat: Sparrate, Zinssatz, Zinsrhythmus) und die Buchungen der Eltern. Sparraten (am 1. jedes Monats, außer ausgesetzt) und Zinsen rechnet `src/lib/savings/ledger.ts` bei jedem Aufruf vom ersten Monat an (`simulate`); rückwirkende Änderungen ergeben so immer einen stimmigen Kontoauszug.
- **Zinsen:** je Monat Kontostand am Monatsende × Zinssatz ÷ 12, kaufmännisch auf Cent gerundet (nur bei positivem Stand), gesammelt und am letzten Tag des Zinszeitraums gutgeschrieben; danach mitverzinst. Die Gutschrift kennt ihre Monate (`months`) – daraus rechnet „Wie entstehen Zinsen?“ auf der Seite vor.
- **Prognose** (`forecast`): bis 23 Monate Verlauf und 24 Monate voraus mit dem Sparplan (auch künftigen Versionen), ohne weitere Ein- und Auszahlungen; „Was wäre, wenn …?“ (`?rate=` in Cent) rechnet ab dem nächsten Monat mit einer anderen Rate, ohne etwas zu speichern.
- **Prüfungen** (`src/lib/server/savings/index.ts`): Ein- und Auszahlungen höchstens bis heute und nicht vor dem Beginn des Sparplans; eine Entnahme darf den Stand an keinem Tag bis heute unter 0 bringen; je Monat ein Aussetzen, höchstens ein Jahr voraus. Rückgängig legt die Buchung mit denselben Prüfungen wieder an.
- **Rechte** (Entscheidung im Issue): Alle Angemeldeten und das Familiengerät sehen alle Konten. Ändern dürfen nur Eltern, nie am Familiengerät (auch nicht nach „Wer bist du?“): `requireEditor` (= `requireParent`) steht in jedem `load` der Eltern-Seiten und in jeder Action; `savings-guard.spec.ts` führt alle Exporte als Kind, Gerät und ohne Anmeldung aus. Der Hook hat keine eigene Regel, weil die Kontoseite für alle lesbar ist; das Topic `savings` geht an alle.
- **Seiten** unter `src/routes/(app)/sparen/` (Menüpunkt „Sparen“, Symbol Sparschwein, für alle): `/sparen` (`?kind=`, zuletzt gewähltes Konto im Cookie `fp_sparen_kind`, `?rate=`, `?alle`) mit den Actions `deleteEntry`/`restoreEntry`; `/sparen/buchung?kind=` und `/sparen/sparplan?kind=` (Actions `save`, `deleteRule`, `deleteAccount`) nur für Eltern. Ohne gültiges `?kind=` leiten die Eltern-Seiten auf `/sparen` um.

### Wertung und Statistik

- `activity` ist ein **Ereignisprotokoll**: eine Zeile je Erledigung (Aufgabe, Todo, Einkauf, erste Bewertung eines Gerichts), beim Zurücknehmen wieder gelöscht. Titel und Listennamen sind Kopien.
- **Zurücknehmen fremder Erledigungen** (TM-06, Issue #98): Wieder öffnen bzw. eine Übernahme abgeben dürfen nur die Person selbst und Eltern; ohne eingetragene Person jeder. Regel und Meldungen in `src/lib/score/undo.ts` (gemeinsam für Server und Browser); `setOccurrenceDone`, `setOccurrenceTaken` und `setDone` prüfen sie in der Transaktion und liefern `'ok' | 'not-found' | 'forbidden'`. Zeitpunkte vom Gerät (Offline-Abgleich) begrenzt `clampClientTime` auf höchstens 14 Tage zurück.
- **Punkte werden beim Lesen berechnet** (`src/lib/score/points.ts`: Aufgabe 10, übernommen +5, Todo 3, Einkauf 10, Bewertung 1). Regeländerungen gelten so auch für vergangene Wochen. Woche = Montag bis Sonntag, Europe/Berlin.
- **Ausnahme Wochenaufgaben** (Issue #81): Jede Aufgabe hat eigene Punkte (`chore.points`, 1–50, Standard 10, im Aufgabenformular einstellbar). Beim Abhaken wird der Wert wie der Titel nach `activity.points` kopiert; `pointsOf` rechnet damit plus festem Übernahme-Bonus. So verschiebt eine spätere Änderung an der Aufgabe keine abgeschlossenen Wochen und Pokale. Ältere Zeilen ohne Wert zählen mit `POINTS.chore`.
- Die Statistikseiten (`/statistik/*`) werten `activity`, `purchase` und `meal_plan_entry` mit SQL-Aggregaten aus; Diagramme sind eigene Svelte-Komponenten (`BucketChart`, `StatsColumns`).

## 10. Anmeldung, Familiengerät und Sicherheit

### Personen-Anmeldung

```mermaid
sequenceDiagram
    participant B as Browser
    participant L as /login (Action)
    participant D as SQLite

    B->>L: Person + PIN
    L->>D: Transaktion: Person laden, Sperre und globales Limit prüfen,<br/>failed_attempts + 1 vorab verbuchen (ab 5 → 15 Min. gesperrt)
    L->>L: verifyPin (scrypt, timingSafeEqual)
    alt PIN falsch
        L-->>B: Fehler (gesperrt: 429)
    else PIN richtig
        L->>D: Zähler zurücksetzen, session(id = sha256(token))
        L-->>B: Set-Cookie session=token (httpOnly, secure, sameSite=lax), Umleitung
    end
```

- **PIN:** 4–8 Ziffern, gespeichert als `scrypt$N$r$p$salt$hash` (N = 2^14).
- **Sitzung:** 30 Tage, wird verlängert, wenn weniger als 15 Tage übrig sind. Gespeichert ist nur der SHA-256 des Tokens.
- **Persönliche Anmeldung am Familiengerät (#94):** Schickt der Browser beim Login ein gültiges Geräte-Cookie mit, wird die Sitzung an das Gerät gebunden (`session.device_id`): 15 Minuten ohne Aktivität, höchstens 1 Stunde (`max_expires_at`, auch Ablauf des Cookies), keine Verlängerung darüber hinaus. Eine normale Sitzung (z. B. von vor dem Update), die zusammen mit einem gültigen Geräte-Cookie kommt, wird dabei ebenso gebunden. Eine gebundene Sitzung gilt nur mit dem Cookie genau dieses Geräts, sonst wird sie beendet. Der Hook prüft deshalb das Geräte-Cookie vor der Sitzung. Als Aktivität zählen nur Änderungen (Nicht-GET), echte Seitenaufrufe unter `(app)` und der „Touch“ `POST /api/sitzung` (`isSessionActivity` in `session.ts`); Datenabrufe (`__data.json`, auch nach Live-Ereignissen) und andere GET-Anfragen wie `/api/events` oder `/healthz` verlängern nicht. Entfernt ein Admin das Gerät, enden diese Sitzungen mit. Danach greift wieder das Geräte-Cookie (Kioskmodus). Im Browser zeigt `DeviceSessionNotice.svelte` den Hinweis unter der Kopfzeile, schickt bei Bedienung (Tippen, Tasten) höchstens einmal pro Minute den Touch und meldet selbst ab, bevor der Server die Sitzung beendet (15 Minuten ab dem letzten Touch, mit einer Minute Puffer für das Schreiben auf dem Server); Konstanten in `src/lib/device-session.ts`. `/logout` beendet nur die Sitzung und entfernt das Gerät nie; ein „Abmelden“ nach abgelaufener Sitzung führt zurück in den Kioskmodus.
- **Personenverwaltung** (`src/lib/server/auth/persons.ts`, #107): Keine Route schreibt direkt in `person`. `createFirstPerson` (Einrichtung), `createPerson`, `updatePerson`, `deletePerson` (Einstellungen → Personen, mit den Admin-Regeln und Live-Meldung `persons`; beim Löschen bleibt die Einteilung der Wochenaufgaben, siehe Wochenaufgaben), `resetPin` (hebt die Sperre auf, beendet die Sitzungen der Person), `changePin` (eigene PIN nur mit alter PIN über `checkPersonPin`, beendet die anderen Sitzungen), `setPersonTheme`, `findPerson`/`listPersons` (ohne PIN-Hash). Kritische Admin-Aktionen bestätigt `confirmAdminPin` mit der PIN der handelnden Person (TM-03, #95; Feld `adminPin`, Baustein `AdminPinField.svelte`): Person anlegen, Rechte ändern (`updatePersonRights`, eigene Action `?/rights`), PIN einer anderen Person zurücksetzen, Person löschen, Familiengerät einrichten, „Alle abmelden“ (`signOutEverywhere` in `devices.ts`: alle Familiengeräte entfernen, alle Sitzungen außer der eigenen beenden).
- **Ersteinrichtung:** `/einrichtung` legt die erste Person als Admin mit Rolle Eltern an, solange es keine gibt. Alles unter `/einstellungen` (Personen, Geräte, Google Kalender, Status) ist nur für Admins (`einstellungen/+layout.server.ts`, dazu `requireAdmin()` aus `admin.ts` in jedem `load` und jeder Action); Darstellung und PIN ändert jede Person unter `/konto`.

### Rollen Eltern/Kind (Issue #114)

- **Datenmodell:** `person.role` (`parent` | `child`, Standard `child`; Typ und Beschriftungen in `src/lib/roles.ts`), `CurrentPerson.role`. Admin ist ein eigenes Recht und setzt Eltern voraus. Migration `0017_rollen` hat alle Admins zu Eltern gemacht.
- **Regeln** in `src/lib/server/auth/persons.ts`: `updatePerson`, `createPerson` und `deletePerson` prüfen (`personRightsError`, `deletePersonError`), speichern und protokollieren in **einer** Transaktion. Admin nur mit Eltern, mindestens ein Admin und eine Person mit Rolle Eltern bleiben, die eigenen Rechte ändert nur ein anderer Admin. Rolle ändern nur Admins (Einstellungen → Personen, Baustein `RoleFields.svelte`). Ein Wechsel wirkt sofort, weil `validateSessionToken` die Person bei jeder Anfrage frisch liest. Wechsel von Rolle und Admin-Recht und das Löschen eines Elternteils stehen in `fin_audit` (`src/lib/server/finance/audit.ts`, ohne Beträge; Anzeige folgt mit Stufe 1).
- **Zugriff nur für Eltern** (`src/lib/server/auth/roles.ts`): `parentAccess(locals)` → `ok` / `unauthenticated` / `forbidden` (Kind, Familiengerät, Auswahl „Wer bist du?“, persönliche Anmeldung am Gerät mit `deviceSessionEndsAt`), `requireParent(locals)` wirft 401 bzw. 403 „Nur für Eltern“, `isFinanceRoute(routeId)` erkennt die Routen. Drei Schichten: Hook (weist alles außer Seitenaufrufen vor der Route ab; Endpunkte nur unter `/api/finanzen`), `finanzen/+layout.server.ts`, jedes `load`/jede Action (`finance-guard.spec.ts` führt alle Exporte als Kind, Gerät, Elternteil mit Gerätesitzung und ohne Anmeldung aus, Datenbank und `publish` gesperrt). Details in [sicherheit.md](sicherheit.md#rechte). Die Fehlerseite (`+error.svelte`) zeigt für diesen Fall „Nur für Eltern“ ohne Inhalt.
- **Finanzbereich (Stufe 1, Plan):** Routen unter `(app)/finanzen/` rufen `requireFinance(event)` aus `finanzen/shared.server.ts`: Rolle (`requireParent`) und Freigabe mit PIN (`session.finance_unlocked_at`, 30 Minuten ohne Nutzung, `src/lib/server/finance/unlock.ts`). Verlängert wird nur bei echter Nutzung (Änderung, Seitenaufruf, `POST /api/finanzen/aktiv` aus `FinanceActivity.svelte` im Layout des Bereichs), nicht durch `__data.json`; der Browser wechselt nach Ablauf selbst zur PIN-Abfrage. Seiten: Übersicht, Plan (`?version=&ansicht=liste|tabelle|verlauf|geldfluss`, Filter `?konto=`, `?suche=`, `?sortieren`, in der Tabelle `?alle` und `?auf`; die alten Ansichten `kaskade` und `konten` leiten auf die Liste um; Teilansichten `PlanSummary`, `PlanList`, `PlanTable`, `PlanLiquidity` und `PlanFlow` (Geldfluss, Issue #216, mit den Bausteinen `Flow*.svelte`; breit absolut gesetzt nach `flow-layout.ts`, schmal im Textfluss) neben der Route; Posten, die vor dem Beginn der Version enden, lassen sich dort mit der Action `extendItem` „übernehmen“ – `extendItem` in `plans.ts` setzt das Ende auf das der Version bzw. bei offenem Ende auf ihren zwölften Monat, Issue #154; `skipItem` „nicht übernehmen“ entfernt ihn nur aus dieser Version, mit „Rückgängig“ wie `deleteItem`; „Nachfolger“ öffnet `posten/neu?nachfolger=<id>` mit den Werten des Postens (`successorValues`, gültig ab Beginn der Version, Beträge leer mit den bisherigen als Platzhalter, `fillSuccessorDefaults`; die Action `reorderItem` verschiebt einen Posten per Ziehen innerhalb seiner Kategorie – `reorderItem` in `plans.ts` lehnt Nachbarn aus anderen Kategorien ab und rechnet die Position über alle Posten der Version, damit die übrigen ihre Reihenfolge behalten), Posten neu/bearbeiten, Versionen (Liste mit Vergleich, neu, bearbeiten/sperren/löschen), Konten (sortierbar = Spalten), Kategorien, Export, Protokoll, Freigabe. Gerechnet wird beim Laden: `view.ts` lädt je Tabelle einmal und rechnet mit `src/lib/finance/` (Kaskade, Blöcke, „Gesamt“, Flüsse, Liquidität). Konventionen: Beträge ganze Cent, Monate `YYYY-MM`, Jahresbeträge ÷ 12 kaufmännisch gerundet, Summen aus gerundeten Anteilen (T-6). Bei einer jährlichen Umbuchung bestimmt der gerundete Abgang die Summe; die Ziele bekommen ihren abgerundeten Anteil und die fehlenden Cent nach dem größten Rest (Hamilton-Verfahren, bei Gleichstand das frühere Ziel). **Liquiditätszyklus:** Liegt der Gehaltstag nach dem 15., beginnt der Zyklus im Vormonat (28.11.–27.12. für Dezember), sonst im Monat (5.12.–4.1.); Buchungstage, die es im Monat nicht gibt, fallen auf den Monatsletzten, und ein Posten zählt nach dem Monat seines Buchungstags. **Was für alle Versionen gilt:** Kaskadenstufe der Kategorie, Gehaltstag, Startstand und Puffer am Konto – ändert man sie, rechnen auch alte Versionen neu. Die Hauptkonten der Kaskade stehen dagegen an der Version (`fin_plan_main_account`, `main-accounts.ts`; beim Anlegen die aktiven Hauptkonten der Vorlage, bleibt keins, die aktuellen). Markieren bzw. Abwählen am Konto (auch Archivieren eines Hauptkontos, das dabei das Kennzeichen verliert) nimmt das Konto in alle **nicht gesperrten** Versionen auf bzw. gibt es ab (je ein Protokolleintrag); bliebe einer Version keins, bekommt sie die aktuellen; gesperrte behalten ihre Menge. Das letzte Hauptkonto lässt sich weder abwählen noch archivieren; ein neues Hauptkonto schaltet den Liquiditätsverlauf ein. **Mehrere Hauptkonten:** `cascade()` rechnet gemeinsam über alle Hauptkonten der Version (es zählen nur ihre Buchungen; Umbuchungen nur zwischen Hauptkonten heben sich auf und fehlen in den gemeinsamen Posten) und liefert in `accounts` den Anteil je Hauptkonto. Dort zählt eine Umbuchung zwischen Hauptkonten beim Quellkonto als Abgang und beim Zielkonto als Eingang, **beide in der Stufe der Kategorie des Postens** (nicht der Eingang automatisch als Einnahme). So gilt in jeder Stufe: Summe der Spalten = gemeinsam, Rest je Spalte = Netto des Kontos, gemeinsamer Rest = Summe der Netto der Hauptkonten; Blöcke und Tabelle bleiben stimmig. Die **Blocksumme** (`blocks()` bekommt die Hauptkonten der Version) lässt Umbuchungen von einem Hauptkonto auf Hauptkonten weg und zählt bei gemischten nur den Anteil an die anderen Konten (Entscheidung des Nutzers 19.12.2026); die Zellen je Konto bleiben vollständig. Wer einen Haushaltsbeitrag beim Empfänger als Einnahme sehen will, legt die Umbuchung in eine Kategorie der Stufe „Einnahmen“. Mit einem Hauptkonto sieht und rechnet alles wie vorher; mit mehreren zeigen Kaskade („Je Hauptkonto“), Tabelle und Export eine Spalte „Hauptkonten“ (Summe über die Hauptkonten), die Übersicht (Seite und Export-Blatt) „frei“ je Hauptkonto und der Versionsvergleich „frei“ je Hauptkonto. Das Formular „Version bearbeiten“ schickt die geladenen Hauptkonten mit; haben sie sich inzwischen geändert (am Konto markiert oder abgewählt), lehnt `updateVersion` ab, statt sie still zurückzusetzen. Beim Start ergänzt `repairVersionMains` (`src/lib/server/db/index.ts`) Versionen ohne Eintrag in `fin_plan_main_account` aus der veralteten Spalte `main_account_id` (nach Zurückrollen und erneutem Update). Der Export (`/api/finanzen/export`) baut die `.xlsx` im Speicher (`xlsx/zip.ts` mit `node:zlib`, `xlsx/xlsx.ts`).
- **Finanzbereich (Stufe 2, Sparkonten):** Seiten Konten (Listen je Kontoart, `groupAccounts` in `accounts.ts`, mit letztem Stand und Abweichung zum Soll, Sortieren über `?sortieren`, Knopf „Stände eintragen“), Kontoseite `konten/[id]` (Stand gegen Soll, Diagramm `SavingsChart.svelte` ohne Bibliothek, Monatsliste mit Lücken; Löschen eines Stands mit Rückgängig), Monat `konten/[id]/stand/[monat]` (anlegen, ändern, löschen), `konten/staende?monat=` (alle aktiven Konten eines Monats, gruppiert wie die Kontenliste (`splitAccounts`), ein Speichern, Standard immer der laufende Monat (Berliner Zeit), künftige gesperrt, `entryMonth`; ein Stichtag für alle neuen und geänderten Beträge, vorbelegt mit heute bzw. dem Monatsletzten, `lastEntryDate`; unveränderte Beträge behalten ihren Tag (`EntryDate`), auf der Seite des Monats ist er einzeln änderbar; Soll (`targetOn`: Zins nach Tagen anteilig), Fortschreibung, bisherige Rendite, Diagramm und Liquiditätsverlauf rechnen mit dem Stichtag; eigene Eingaben stehen im Browser vor den Werten vom Server, damit eine Live-Meldung nichts Getipptes ersetzt, und `loaded` kommt aus derselben Quelle wie die Eingabe), Sparplan `konten/[id]/sparplan` mit Abschnitten (`…/neu`, `…/[abschnitt]`, Löschen mit Rückgängig). Fachmodul: `balances.ts` (Monatsabschluss in **einer** Transaktion; leere Felder ändern nichts, unveränderte Zeilen bleiben unberührt; Kommentar oder eigene Einzahlung ohne Stand und ein geleertes Feld mit bisherigem Stand werden abgewiesen; Konfliktprüfung über `updated_at` beim Laden – veraltet → nichts gespeichert, alle betroffenen Konten werden zurückgemeldet und die Seite verwirft dort die eigene Eingabe; Löschen nur mit `loaded`), `savings-plans.ts`, `savings-view.ts` (Sicht je Konto, Übersicht: Vermögen = Summe der letzten Stände aktiver Konten, fehlende Stände = aktive Konten ohne Stand im Vormonat mit früherem Stand oder schon laufendem Sparplan), `undo.ts` (Rückgängig-Speicher für Stände und Abschnitte; Schlüssel gilt nur für die Person, die gelöscht hat, und nur auf der Seite des Kontos; der Bearbeiter wird leer, wenn es die Person nicht mehr gibt). Reine Logik `src/lib/finance/savings.ts`: **Soll-Kurve** (T-2) – Rate am Monatsanfang, danach Monatszins = Rendite ÷ 12 auf Cent gerundet und mit dem gerundeten Wert weiter; ein neuer Abschnitt setzt am Soll des Vormonats an (ohne Sprung), außer er hat einen Startstand; das Soll bleibt innerhalb ±10 Mrd. € (sichere Ganzzahlen); Abweichung in Cent und Zehntelprozent; Monatsliste mit Lücken; Ziel als Zielmonat, Zielbetrag oder beides, ein Zielbetrag ohne Zielmonat als Prognose bis 50 Jahre voraus. **Prognose im Diagramm** (`forecastEnd`, `AccountSavings.forecast`): nach dem Ende der Monatsliste das Soll bis zum Zielmonat, sonst bis der Zielbetrag erreicht ist (mindestens ein Jahr), sonst bzw. bei vergangenem Ziel zehn Jahre voraus; nicht bei archivierten Konten. Mit Sparplan erscheint das Diagramm auch ohne Stand. **Zulagen im Soll** (`loadInflows` → `loadSubsidyInflows` in `pension-view.ts`): Bei Konten mit Altersvorsorge-Vertrag geht die Zulage jedes Beitragsjahres (erhalten, sonst erwartet) im April des Folgejahres als weitere Einzahlung in die Soll-Kurve (`targetCurve(…, extras)`), auch rückwirkend und in Ziel, Prognose, Monatsliste, „Stände eintragen“ und Export. Der Eigenbeitrag eines Beitragsjahres ist von Hand, sonst die Eingänge laut Plan, ohne solche die Raten des Sparplans (`plannedRates`, `ownSource: 'savings'`). **Steuern bei Depots** (Migration 0026, Spalten `tax_allowance_cents`, `partial_exemption_bp`, `church_tax_bp` an `fin_account`): Die Kontoseite rechnet standardmäßig (abschaltbar mit `?ohne-steuern`) Soll, Ziel und Prognose fürs Diagramm nach Steuern (`targetCurve(…, tax)`, `yearlyTax`, `capitalGainsTax`): Jahresertrag ohne Teilfreistellung minus Freistellungsauftrag, darauf Abgeltungsteuer mit Soli und ggf. Kirchensteuer (§ 32d EStG), abgezogen im Dezember; kein Verlustvortrag. Nur Art Depot (`taxSettingsOf`); Stand, Abweichung, Monatsliste, Übersicht und Export bleiben ohne Steuern. **Fortschreibungen vom Stand** (`projectCurve`, `historicReturn`; `AccountSavings.projection`/`historic`): vom neuesten Stand bis zum Ende der Prognose mit den Raten und Zulagen des Sparplans, einmal mit der angenommenen Rendite der Abschnitte, einmal mit der bisherigen Rendite (geldgewichtet aus erstem und letztem Stand und den Einzahlungen dazwischen per Bisektion, auf 0,1 % gerundet, nur bei mindestens drei Monaten Abstand und innerhalb ± 50 %). Das Diagramm zeigt beim Antippen die Werte eines Monats (Fadenkreuz, ohne JavaScript entfällt es; die Zahlen stehen in Legende und Monatsliste). **Entnahmeplan bei Depots** (Issue #156, reine Logik `src/lib/finance/withdrawal.ts`, Sicht `accountWithdrawal` in `savings-view.ts`, Diagramm `WithdrawalChart.svelte`, Geometrie `withdrawalChart` in `charts.ts`): nur aktive Depots mit Sparplan. Beginn = Ende der Sparphase: letzter Abschnitt ohne Rate nach einem mit Rate, sonst Monat nach dem Zielmonat, sonst nach Erreichen des Zielbetrags (Soll ohne Steuern); ohne Ende ein Hinweis. Liegt es in der Vergangenheit, beginnt die Entnahme heute. **Gerechnet wird wie in der Rente:** dieselben Funktionen (`withdrawal`, `remainingCapital` aus `retirement.ts`), heutige Kaufkraft, Entnahme am Monatsanfang, die mit der Inflation steigt, „kein Verzehr“ = nur der Ertrag über der Inflation, zum Vergleich ohne Inflationsausgleich. Inflation und Rendite in der Entnahme kommen aus den Einstellungen der Rente (`withdrawalAssumptions`, ohne Einstellungen deren Vorbelegung); die Sparphase rechnet ohne Steuern. Ein Test in `retirement.spec.ts` hält fest, dass Depot und Rente bei gleichem Beginn und gleicher Dauer denselben Betrag nennen; zählt das Depot in der Rente mit, zeigt die Kontoseite auch deren Betrag. Grundlage per Link `?entnahme=` (`startCapital`): `stand` (Standard) = Fortschreibung vom neuesten Stand mit den Renditen der Abschnitte, `bisher` = mit der bisherigen Rendite, `soll` = Soll laut Sparplan; ohne Stand bzw. bisherige Rendite fällt die Seite auf die erste verfügbare zurück. Einstand: Einzahlungen laut Sparplan, ab Stand höchstens der Stand plus die Einzahlungen danach. Netto: Steuer bei jeder Entnahme auf ihren Gewinnanteil (Durchschnittsmethode gegen den Einstand), nach Teilfreistellung und Freistellungsauftrag je Kalenderjahr (`capitalGainsTax`), gerechnet in Euro des Jahres; die Steuer mindert die Auszahlung, nicht das Kapital; angezeigt Durchschnitt über die Laufzeit und erstes Jahr. Der Schalter „mit/ohne Steuern“ des Diagramms (Standard mit, `?ohne-steuern`) wirkt nicht auf den Entnahmeplan. Neue Abschnitte übernehmen die Ratenmonate des vorigen („wie bisher“, Maske im Formular), statt einen Rhythmus ab dem neuen Monat zu verschieben. **Startstand des Liquiditätsverlaufs** aus dem Monatsstand (`liquidity.ts`, `pickStartBalance`/`startFromBalance`): der letzte Stand, dessen Monatsletzter nicht nach dem Zyklusende liegt; liegt der Stichtag im Zyklus, wird der Startstand so gerechnet, dass der Verlauf an diesem Tag genau den Stand hat, ist er das Zyklusende, zählen auch Posten ohne Buchungstag (Endstand = Stand); liegt er davor, ist der Stand selbst der Startstand – ist er älter als der Vortag des Zyklusbeginns, zeigt der Verlauf „älter als der Zyklus“; ohne Stand gilt der Startstand von Hand. Der Export hat zusätzlich die Blätter „Kontostände“ (Monat × Konto), „Stände“ (mit Soll, Abweichung, Kommentar, Bearbeiter) und „Sparpläne“; Prozentwerte im Format `0.00%`, Zeitpunkte („Geändert am“, Protokoll) als Excel-Datum mit Uhrzeit, „Ab“ und „Ziel bis“ als Datum.
- **Finanzbereich (Stufe 3, Kredite):** Reiter „Kredite“ (`FinanzTabs.svelte`). Seiten `kredite` (Restschuld gesamt, je Kredit eine Karte mit Fortschritt, Restschuld, geltender Rate, Zinsbindung und „schuldenfrei“), `kredite/neu`, `kredite/[id]` (Kennzahlen mit und ohne Sondertilgung, Hinweise bei Abweichung zwischen Plan-Posten und Kredit, Tilgungsplan je Jahr als `<details>` mit Monatstabelle, laufendes Jahr offen, Monat der letzten gezahlten Rate markiert, Umschalter `?ohne`; ab `lg` zweispaltig), `[id]/bearbeiten` (Löschen mit Rückfrage samt Folgen), `[id]/sondertilgungen`, `[id]/bank`, `[id]/abschnitte` je mit `…/neu` und `…/[sid|aid|pid]`; gemeinsame Helfer in `kredite/loans.server.ts` (Löschen auf der Bearbeiten-Seite mit `loaded` und Weiterleitung `?geloescht=<Schlüssel>` auf die Liste, dort „Rückgängig“: `deletePart`, `deletedToast`, `restoreAction`). Formulare `LoanForm.svelte` (Rate **oder** anfängliche Tilgung, Umschalter per CSS `:has`, ohne JavaScript), `SpecialForm.svelte`, `PeriodForm.svelte`, `ActualForm.svelte`; im Posten-Formular (`ItemForm.svelte`) Auswahl „Kredit … als Rate/Sondertilgung“, nur wenn es Kredite gibt. Fachmodul: `loans.ts` (CRUD mit Obergrenzen, Konfliktprüfung über `updated_at`, Kredit löschen leert die Verweise der Posten in allen Versionen – auch gesperrten, als ausdrückliche Ausnahme zu E-4 –, Löschen von Teilen mit Rückgängig über `undo.ts`), `loan-view.ts` (Sicht je Kredit aus Stammdaten, Abschnitten, Sondertilgungen und Bankständen; `loanItemsAt` liest die Posten der geltenden Version mit Verweis; Übersicht). Reine Logik `src/lib/finance/loan.ts`: **Konvention `monthly_30_360`** (E-12) – Monatszins = Restschuld × Sollzins ÷ 12, kaufmännisch auf Cent gerundet; Tilgung = Rate − Zins; Sondertilgung nach der Rate, höchstens bis zur Restschuld; letzte Rate = Rest + Zins; deckt die Rate die Zinsen nicht, bricht die Rechnung ab (keine tilgungsfreien Zeiten), ebenso nach 600 Monaten. Rate aus anfänglicher Tilgung = Betrag × (Zins + Tilgung) ÷ 12. Kennzahlen: aktuelle Restschuld nach der Rate des Vormonats, Restschuld am Ende der Zinsbindung, schuldenfrei, Zinsen gesamt, Ersparnis und Monate früher gegenüber dem Plan ohne Sondertilgung; Restschuld an einem Datum zählt die Rate des Monats erst am Monatsletzten (Entscheidung des Nutzers: fester Ratentermin Monatsletzter, kein Feld für den Abbuchungstag). Das Sondertilgungsrecht gilt je Kalenderjahr, nicht je Kreditjahr (Entscheidung des Nutzers). Abgleich mit dem Plan (`comparePlan`): Posten der geltenden Version mit Verweis gegen die Rate des laufenden Monats bzw. die im laufenden Monat fälligen regelmäßigen Sondertilgungen (jährliche nur in ihrem Monat, einmalige nicht; im Plan zählen die Fälligkeitsmonate des Postens). Hat ein Jahresposten keinen Fälligkeitsmonat, wird auf beiden Seiten der Monatsschnitt (jährlich ÷ 12) verglichen (`averaged`). Referenzwerte T-130 bis T-142 aus einer Python-Nachrechnung in `loan.spec.ts`. Die Übersicht zeigt eine Karte „Kredite“, der Plan in der Tabelle einen Link zum Kredit. Export: Blätter „Kredite“ (Eckdaten und Kennzahlen mit/ohne Sondertilgung), „Kreditdetails“ (Sondertilgungen, Abschnitte, Restschuld laut Bank mit Abweichung) und „Tilgung <Name>“ je Kredit (alle Monate, Summenzeile); alle Zahlen aus `loan.ts`, keine zweite Rechnung; Zinssätze im Format `0.000%`.
- **Vermögenswirksame Leistungen (Issue #175):** Kontoart `vl` mit sechs Jahren Sparphase und einem Jahr Ruhezeit. Gespeichert sind nur die eigenen Abschnitte und die zwei Monate am Konto; `planSections` (`savings-view.ts`) leitet daraus die gerechneten Abschnitte ab (`vlSections`: Rate 0 ab der Ruhezeit, ohne eigenes Ziel der Monat vor der Auszahlung als Zielmonat). Alles, was mit Raten rechnet (Soll, Prognose, Monatsstände, Rente, Export), nimmt diese Abschnitte, nicht `listSections` direkt. Ein Konto = ein Vertrag; Steuern und Arbeitnehmer-Sparzulage rechnet die App nicht.
- **Finanzbereich (Stufe 4, Altersvorsorge):** Seiten `foerdermodelle` (Liste, Vorlagen übernehmen, eigenes Modell), `foerdermodelle/[id]` (Fassungen als Chips über `?fassung=`, Parameter lesbar aus `describeParams`, Quelle mit Link; Löschen der Fassung mit Rückgängig, des Modells nur ohne Vertrag), `…/fassung/neu` (Kopie der neuesten Fassung, ein Jahr später) und `…/fassung/[rid]`, beide mit `RuleForm.svelte` (Stufen als Zeilen mit immer einer leeren, Auswahl der Kinder- und Mindestregel; ohne JavaScript bedienbar). Je Konto der Art Altersvorsorge `konten/[id]/vorsorge` (Bild 8: Vertrag, Beitragsjahr mit Aufschlüsselung, weitere Jahre aufklappbar; ohne Vertrag Weiterleitung zum Einrichten), `…/vorsorge/vertrag` (Modell, Person, Geburtsdatum, Kinder) und `…/vorsorge/[jahr]` (vom ersten Beitragsjahr bis ein Jahr nach dem laufenden). Die Kontoseite zeigt eine Zeile „Altersvorsorge“, die Übersicht offene Gutschriften unter „Zu erledigen“, die Kontenliste einen Eintrag „Fördermodelle“. Fachmodul: `pension.ts` (CRUD mit Obergrenzen, Konfliktprüfung, Vorlagen idempotent – vorhandene Werte bleiben, T-185 –, Löschen von Fassung und Beitragsjahr mit Rückgängig über `undo.ts`), `pension-parse.ts` (Formulare), `pension-view.ts` (Sicht je Vertrag: Eigenbeitrag von Hand oder aus dem Plan über `plannedInflow` – Summe der Eingänge auf das Konto je Monat nach der dann geltenden Version –, Fassung je Jahr, Zulage, Differenz; Übersicht). Reine Logik `src/lib/finance/subsidy.ts`: Stufen nacheinander (50 % bis 360 €, 25 % bis 1.800 €), jede Stufe und jede Kinderzulage kaufmännisch auf Cent gerundet; Kinderzulage je Kind für sich, der Eigenbeitrag wird nicht aufgeteilt (T-156); Mindesteigenbeitrag fest oder aus dem Vorjahreseinkommen laut Anbieter (E-13: die App rechnet kein Einkommen), darunter keine oder eine anteilige Zulage; Einmalbonus nur im ersten Beitragsjahr des Vertrags; staatliche Einzahlung je Monat im Altersfenster (Frühstart-Rente). Hinweise statt Fehler (Eigenbeitrag über dem förderfähigen Betrag, Mindesteigenbeitrag verfehlt, „mit … mehr wäre die volle Zulage möglich“). Vorlagen mit Quelle und Prüfdatum (`SUBSIDY_TEMPLATES`). Steuern rechnet die App nicht (E-14). Export: Blätter „Fördermodelle“ (je Fassung jeder Parameter, Quelle, Prüfdatum), „Vorsorgeverträge“ und „Zulagen“ (je Vertrag und Jahr, Zahlen aus `pension-view.ts`).
- **Rente (Issue #153):** Reiter „Rente“. Seiten `rente` (Saldo, `?preise=jahr`, Zeitplan), `rente/einstellungen`, `rente/bedarf` (Zuordnung je Posten in `<details>`), `rente/einnahmen` mit `neu` und `[id]`. Rechnung rein in `src/lib/finance/retirement.ts`: Rentenbeginn und Regelaltersgrenze, Abschlag/Zuschlag, Zuordnung und Vorschläge, Entnahme (steigt mit der Inflation), Zeitabschnitte; Ergebnis immer in Cent je Monat und heutiger Kaufkraft, dazwischen Gleitkomma (Schätzung über Jahrzehnte). `src/lib/server/finance/retirement-view.ts` holt Plan, Kredite, Stände, Sparpläne und Zulagen dazu und schreibt die Konten mit `projectCurve`/`targetCurve` bis zum Rentenbeginn der letzten Person fort (Rendite aus dem Sparplan, ohne Sparplan aus den Einstellungen), mit einer Entnahme je Konto (`draws`, zum Vergleich auch ohne Inflationsausgleich); Seiten und Export nutzen dieselbe Sicht. `retirement.ts` speichert, `retirement-parse.ts` prüft Formulare. Gespeichert werden nur Eingaben, nie Ergebnisse. **Szenarien:** `loadRetirementScenarios` liest die Daten einmal und rechnet vorsichtig, mittel und optimistisch; der Abstand der Rendite zum mittleren Szenario verschiebt auch die Rendite aus Sparplänen von Depots und Altersvorsorge, nicht die Zinsen auf Sparkonten. **Ausprobieren** (`?alter=66&sparen=200`, nur feste Auswahl aus `parseWhatIf`) ändert Rentenalter und Sparrate nur in der Rechnung. **Vermögensverlauf** (`wealth`): je Januar, Rentenbeginn und Ende der Entnahme, Geometrie in `charts.ts`. **Abzüge** (Stufe 3, Seite `rente/abzuege`): `src/lib/finance/deductions.ts` rechnet je Monat Kranken- und Pflegeversicherung nach Versicherungsart, Einkommensteuer (Tarif aus Grenzen und Sätzen, Splitting, Besteuerungs- und Ertragsanteil) und Abgeltungsteuer auf den Gewinnanteil der Entnahme; Freibeträge und Grenzen steigen mit der Inflation, nur der Rentenfreibetrag bleibt in Euro fest. In der Übergangszeit zählt die Steuer, die zum geschätzten Einkommen der arbeitenden Person hinzukommt. **Regelwerte** (`rente/regelwerte`, `[jahr]`): mitgelieferte Fassungen je Jahr mit Quelle in `src/lib/finance/retirement-rules.ts`; eine Zeile in `fin_retirement_rule` ersetzt die Fassung ihres Jahres, Löschen stellt die mitgelieferte wieder her (`src/lib/server/finance/retirement-rules.ts`). Neue Jahre kommen als weiterer Eintrag in `BUILT_IN_RULES`. Der Entwurf der Rentenreform (`REFORM_DRAFT`) rechnet nur mit, wenn er eingeschaltet ist. Grenzen: keine Kirchensteuer, kein Altersentlastungsbetrag, keine Beiträge auf einmalige Auszahlungen, keine Steuern in der Ansparphase. **Früher in Rente** (Seite `rente/frueher`, `src/lib/server/finance/early-retirement.ts`): dieselbe Rechnung je Rentenalter 63 bis 68, auf Wunsch nur für eine Person. „Früher aufhören, Rente erst später“ lässt Beiträge und Sparraten mit der Arbeit enden, summiert die Fehlbeträge bis zur Rente (`GapView`) und zieht sie samt entgangener Rendite vom frei verfügbaren Vermögen ab (`coverGap`), zuerst von Sparkonten, ohne Notgroschen und Altersvorsorge. Auswahl nur in der Adresse, nichts wird gespeichert.
- **Menü:** `NavItem.parentOnly` neben `adminOnly`; `visibleNavItems(person, deviceBound)` filtert, am Familiengerät (`null`) erscheinen weder Einstellungen noch Finanzen, bei persönlicher Anmeldung am Gerät keine Finanzen.

### Familiengerät (Kioskmodus)

Ein Tablet in der Küche ist **ohne Person** angemeldet, über das Cookie `device` (400 Tage, Token-Hash in `device`). Admins richten es unter Einstellungen → Geräte ein.

- Seitenaufrufe sehen eine Platzhalter-Person (nichts ist „meins“); die Startseite zeigt die Kiosk-Ansicht (`KioskHome`, `KioskShell`).
- Bei Änderungen, bei denen die Person zählt (Liste `ACTOR_ACTIONS` in `src/lib/kiosk.ts`: Todo abhaken, Aufgabe erledigt/übernehmen, Einkauf abschließen, Bewerten), fragt die Oberfläche „Wer bist du?“ und setzt das kurzlebige Cookie `fp_actor` (15 s). Der Hook übernimmt diese Person **nur für genau diese schreibende Anfrage** und löscht das Cookie sofort. Alle anderen Änderungen laufen ohne Nachfrage und speichern über `actingPersonId(locals)` keine Person (Issue #65).
- Die gewählte Person hat am Gerät nie Admin- oder Elternrechte (`actorPerson` setzt `isAdmin: false`, `role: 'child'`; TM-04/#96). Finanzen sind am Gerät immer gesperrt (403, auch mit Auswahl).
- **Gerät abmelden** (TM-11, #103): Das Gerätemenü verlinkt `/geraet/abmelden` (außerhalb von `(app)`, nur mit `locals.device`, sonst Weiterleitung bzw. 403). Auswahl einer Admin-Person per Link (`?person=`), PIN-Formular; `logoutDeviceWithAdminPin` (`auth/device-logout.ts`) prüft zuerst das Admin-Recht, dann die PIN mit `checkPersonPin` (gleiche Sperre), und löscht das Gerät. Danach Cookies `device`, `fp_actor` und `session` löschen, `Clear-Site-Data: "storage"`, weiter zu `/login`. Mit JavaScript überträgt die Seite vorher wartende Einkaufsänderungen (`flushBeforeLogout`).
- Schreiben ohne Auswahl ⇒ **409** nur bei den Actions aus `ACTOR_ACTIONS` (Schlüssel: Route-ID; der Hook prüft `event.route.id` und den Action-Namen, nicht den Pfad, #97); der Rest und der Offline-Einkaufsabgleich speichern ohne Person – außer „Einkauf abschließen“, das die gewählte Person in der Operation mitbringt (Abschnitt 8). Einstellungen, `/konto` sowie Stundenpläne bearbeiten und Noten (Issue #66) sind am Gerät gesperrt (**403**). Ein vorhandenes `session`-Cookie hat Vorrang vor `device`.

### Demo-Modus (Issue #222)

Eltern zeigen die App mit einer erfundenen Familie. Die Demo ist eine eigene SQLite-Datenbank **im Arbeitsspeicher** desselben Prozesses; alle Browser mit offener Demo teilen sie sich.

```mermaid
flowchart LR
    b1["Browser<br/>Cookie session"] --> h["hooks.server.ts<br/>runInContext"]
    b2["Browser<br/>Cookies session + demo"] --> h
    h -- "ohne Cookie demo" --> real["echter Kontext<br/>SQLite-Datei, Google,<br/>Bus, /data/anhaenge"]
    h -- "Demo läuft" --> demo["Demo-Kontext<br/>SQLite im Speicher, Kalender-Ersatz,<br/>eigener Bus, Ordner unter /tmp"]
    h -- "Demo beendet" --> none["kein Kontext<br/>Seite „Die Demo ist beendet“"]
```

- **Welche Datenbank?** Routen importieren weiter dieselbe `db`. Sie ist ein Stellvertreter (`db/context.ts`), der über `AsyncLocalStorage` die Datenbank der laufenden Anfrage nimmt; der Hook legt sie einmal am Anfang fest. Ohne Kontext wirft jeder Zugriff – im Zweifel ein Fehler, nie echte Daten. Hintergrundaufgaben nennen `realDb` ausdrücklich.
- **Am selben Kontext hängen** Ereignis-Bus, Kalenderdienst und Ordner der Fotos. Zustand im Speicher je Datenbank („Rückgängig“, PIN-Limit) nimmt `actualDb(db)` als Schlüssel.
- **Sitzung:** Das Cookie `demo` gehört zu einer Sitzung von Anna in der Demo-Datenbank. Die Cookies `session` und `device` bleiben unbeachtet und unverändert; „Beenden“ löscht nur `demo`. Beim Start wird die Freigabe der echten Finanzen gesperrt.
- **Ende:** wenn der letzte Browser beendet, nach 4 Stunden ohne Nutzung (Live-Verbindung und `/healthz` zählen nicht) oder mit dem Neustart. Ein übrig gebliebenes Cookie führt auf `/demo` („Die Demo ist beendet“); erst der Knopf dort führt zu den echten Daten.
- **Kalender:** derselbe Dienst (`createCalendarService`) mit einem Google-Ersatz im Speicher (`demo/calendar.ts`), auch für Serien. Keine Anfrage verlässt den Server.
- **Browser:** Beim Umschalten löscht `Clear-Site-Data: "storage"` die Offline-Daten. Vorher überträgt der Startknopf wartende Einkaufsänderungen; geht das nicht, startet die Demo nicht. Antworten der Demo tragen `x-familienplaner-demo`, der Service Worker speichert sie nicht. Andere Tabs laden über einen `BroadcastChannel` neu.
- **Nicht verfügbar:** Status, Google-Zugang und Familiengeräte (`demoRoute` in `src/lib/demo.ts`, `requireRealData` in jedem `load`), An- und Abmelden, PIN ändern.

### Sicherheitsmaßnahmen im Überblick

| Bedrohung | Maßnahme |
| --- | --- |
| Zugriff aus dem Internet | App lauscht nur auf `127.0.0.1`; Zugang nur über Tailnet (ACLs) oder Heimnetz |
| Mitlesen | durchgehend HTTPS (Tailscale-Zertifikat, auch für Caddy) |
| PIN-Raten | Sperre nach 5 Fehlversuchen für 15 Minuten, vor dem scrypt-Vergleich atomar verbucht (auch bei parallelen Anfragen, #93); zusätzlich höchstens 20 PIN-Prüfungen je Minute für alle Personen (unterhalb von ~60 Personen nur Zusatzsicherung) |
| Gestohlene Datenbank | nur Hashes von PINs, Sitzungs- und Geräte-Tokens |
| CSRF | SvelteKit-Origin-Prüfung für Formulare (`ORIGIN`), Cookies `sameSite=lax` |
| Offene Weiterleitung | `safeRedirectTarget` für `redirectTo` |
| Daten im Browser-Cache | `cache-control: private, no-store` für HTML; beim Abmelden Offline-Daten löschen |
| Container | läuft als Nutzer `node`, Dateisystem schreibgeschützt (außer `/data`, `/tmp`), keine Capabilities; keine Geheimnisse als Datei im Container (Google-Schlüssel in der Datenbank) |
| Geheimnisse | `.env` nicht im Repository; Google-Schlüssel nur in der Datenbank (`app_setting`); Geheimnissuche in der CI |
| Eingeschleuster Code (XSS) | Svelte maskiert Ausgaben, kein `{@html}`, Links aus Daten nur http(s) (`isWebUrl` in `src/lib/url.ts`), Content Security Policy und Sicherheits-Header |

Das vollständige Konzept mit Bedrohungen, Betrieb, Lieferkette und Regeln für neue Features: [Sicherheitskonzept](sicherheit.md).

## 11. Oberfläche

- **Svelte 5 mit Runes**, Tailwind CSS 4; gemeinsame Klassen (`ui-card`, `ui-input`, `ui-list`, `ui-chip` …) in `src/routes/layout.css`, immer mit `dark:`-Varianten.
- **Layout:** `src/routes/(app)/+layout.svelte` mit Menü-Schublade (Handy, `NavDrawer.svelte`, natives Popover), Seitenleiste (Tablet, Desktop) oder Kiosk-Leiste; Menüeinträge in `src/lib/components/nav.ts`. `adminOnly`-Einträge (Einstellungen) sehen nur Admins, nie das Familiengerät. Schublade und Seitenleiste teilen sich `NavList.svelte`. Die Seitenleiste lässt sich einklappen; das Cookie `fp_seitenleiste` (`src/lib/sidebar.ts`, je Gerät) liest der Server, damit sie gleich richtig breit ist. Die Hüllen setzen `--sidebar` bzw. `--bottom-bar`, daran richtet sich der `Toast` aus. Das Benutzermenü führt zu „Mein Konto“ (`/konto`) und Abmelden. Der Inhalt ist höchstens 1600 px breit, nur die Finanzen nutzen die ganze Breite (Issue #184).
- **Gemeinsame Bausteine:** `Sortable` (`src/lib/sortable.svelte.ts`) mit `DragHandle` für Ziehen per Maus, Finger und Tastatur; `Toast` für Rückmeldungen mit „Rückgängig“; `PageHeader`, `BackLink`, `Avatar`.
- **Hilfe:** `HELP_TOPICS` in `src/lib/help/topics.ts` ordnet jeder Route-ID ein Thema zu; `help.spec.ts` schlägt fehl, wenn eine Seite keins hat.
- **Darstellung:** `theme.ts` (`system`/`light`/`dark`) je Person bzw. Gerät, serverseitig ins HTML geschrieben.
- Bedienregeln: [UX-Richtlinien](ux-richtlinien.md).

## 12. Betrieb und Verteilung

```mermaid
flowchart TB
    subgraph host["Raspberry Pi 5 (Raspberry Pi OS, arm64)"]
        tsd["tailscaled<br/>tailscale serve --bg 3000"]
        subgraph compose["docker compose"]
            c1["familienplaner<br/>node build, Nutzer node<br/>127.0.0.1:3000"]
            c2["caddy (Profil lan)<br/>LAN-IP:443"]
        end
        vol1[("./data → /data")]
        cron["cron: restic-Backup 03:30"]
    end
    tsd --> c1
    c2 --> c1
    c1 --- vol1
    cron --> vol1
```

- **Image** (`Dockerfile`): mehrstufig auf `node:24-slim` (glibc, damit die vorgebauten `better-sqlite3`-Binaries passen). `npm ci --ignore-scripts`, Build, nur Produktions-Abhängigkeiten im Laufzeit-Image. Migrationen liegen in `/app/drizzle`.
- **Konfiguration** über `.env`: `ORIGIN` (öffentliche Adresse, wichtig für die CSRF-Prüfung), optional `APP_PORT`, `COMPOSE_PROFILES=lan` und `LAN_IP`; `DATABASE_URL` setzt das Dockerfile. Der Google Kalender wird in der App eingerichtet (`app_setting`), nicht in `.env`.
- **Healthcheck:** `/healthz` führt `select 1` aus; Docker prüft alle 30 s.
- **Updates:** `scripts/update.sh` (lädt das Image zum Commit von ghcr.io, Sicherung bei angehaltener App, Healthcheck, automatisches Zurückrollen); Migrationen laufen beim Start. Status: `scripts/status.sh`; dasselbe für Admins in der App unter Einstellungen → Status (`src/lib/server/status/`), die Punkte vom Pi liest sie aus `data/host-status.json`, das `status.sh` bei jedem Lauf schreibt. Logs sind auf 3 × 10 MB begrenzt (SD-Karte). Betrieb im Alltag: [Betriebskonzept](betrieb.md).
- **Backup:** konsistente Kopie per `sqlite3 .backup`, dann restic auf das NAS – Details in [setup.md](setup.md#7-backups-und-sd-karten-schutz).

## 13. Build, Tests und CI

- **Build:** `vite build` mit `@sveltejs/adapter-node` nach `build/`; der Service Worker wird von SvelteKit mitgebaut und hat ein eigenes `tsconfig`.
- **Typen und Stil:** `npm run check` (svelte-check und Service Worker), `npm run lint` (Prettier und ESLint).
- **Tests:** Vitest mit Spec-Dateien neben dem Code; Fachmodule laufen gegen eine In-Memory-SQLite mit allen Migrationen (`createTestDb()`), Google wird über austauschbare Funktionen ersetzt. Dazu ein Smoke-Test gegen den Produktions-Build (`scripts/smoke-test.mjs`). Testebenen, Regeln und Abdeckungsziele: [Qualität und Tests](qualitaet.md).
- **CI** (`.github/workflows/ci.yml`) für Pull Requests und `main`: Job „Lint, Typen, Tests, Build“ (mit Testabdeckung, Smoke-Test und Qualitätsbericht in der Zusammenfassung des Laufs) und Job „Docker-Image“ (arm64 und amd64 über QEMU, ohne Push). Auf `main` und wöchentlich lädt der Job „Image veröffentlichen“ das Image nach `ghcr.io/pgottinger/familienplaner` hoch (Tags: Commit und `latest`). Das Repository nutzt das SHA-256-Objektformat, deshalb holt die CI den Code von Hand statt mit `actions/checkout`. Auf `main` legt der Job „Release“ bei einer neuen Version in `package.json` Tag und GitHub-Release an ([Versionen und Releases](betrieb.md#versionen-und-releases)).
- **Abhängigkeiten:** Dependabot (`.github/dependabot.yml`) wöchentlich für npm und GitHub Actions.

## 14. Architekturentscheidungen

| Entscheidung | Begründung | Folge |
| --- | --- | --- |
| Monolith: eine SvelteKit-App, ein Prozess | eine Familie, ein Pi; einfachster Betrieb | Ereignis-Bus im Speicher genügt; mehrere Instanzen bräuchten einen externen Bus |
| SQLite statt Datenbankserver | eine Datei, Backup = Datei kopieren | synchrone Zugriffe, kein Netzwerk-Overhead; WAL für die SD-Karte |
| Form Actions statt JSON-API | funktioniert ohne JavaScript, wenig Code | nur wenige API-Endpunkte (z. B. SSE, Offline-Abgleich, Push-Anmeldung) |
| Server-Sent Events statt WebSockets | nur Server → Client nötig, läuft über normale HTTP-Proxys | Änderungen laufen weiter über Form Actions |
| Live-Meldung lädt Daten neu statt Diffs zu senden | eine Quelle der Wahrheit (`load`), keine Client-Zustandslogik | etwas mehr Datenverkehr, für eine Familie unerheblich |
| Google-Kalender als Quelle, SQLite als Cache | Familie nutzt Google Kalender weiter am Handy | Seiten schnell und unabhängig von Google; Zuordnung beim Lesen |
| Google-Anbindung ohne `googleapis` | kleines Image, wenig Abhängigkeiten | JWT und REST selbst gepflegt (`google.ts`) |
| Web Push direkt, ohne Paket und ohne eigenen Dienst (Issue #234) | `node:crypto` genügt; ein Paket brächte mehrere weitere Abhängigkeiten mit | Verschlüsselung (RFC 8291) und VAPID selbst gepflegt, gegen das Beispiel der RFC getestet |
| Offline nur für den Einkauf | dort fehlt Empfang tatsächlich; begrenzt die Komplexität | andere Bereiche zeigen offline den letzten Stand bzw. „nicht verfügbar“ |
| Idempotente Offline-Operationen mit Geräte-UUIDs | doppeltes Senden ist harmlos | Protokolltabelle `shopping_sync_op` mit Aufräumen |
| Abgeleitetes berechnen (Zuständigkeit, Punkte, Personen) | keine Jobs, Regeländerungen wirken sofort | Berechnung bei jedem Lesen, bei den Datenmengen billig |
| Namen in Historientabellen kopieren | Verläufe überleben Löschungen | etwas Redundanz |
| `position REAL` für Reihenfolgen | Einfügen ohne Umnummerieren | bei sehr vielen Einfügungen an derselben Stelle theoretisch Genauigkeitsgrenze |
| Demo als zweite Datenbank im selben Prozess statt eigenem Container (Issue #222) | ein Klick in der App, nichts zu betreiben oder zu sichern | jede Anfrage braucht einen Kontext; Zustand im Speicher muss an der Datenbank hängen |
| Personen-PIN statt OAuth | auch Kinder ohne Google-Konto; Netz ist ohnehin abgeschottet | Sperre gegen Raten nötig |
| Zugang nur über Tailscale bzw. Heimnetz | keine öffentliche Angriffsfläche | Geräte brauchen Tailscale oder WireGuard |

Weitere, planerische Entscheidungen stehen im [Umsetzungsplan](umsetzungsplan.md#entscheidungen).

## 15. Einen neuen Bereich hinzufügen

1. **Schema** in `src/lib/server/db/schema.ts` ergänzen (Spalten mit festen Werten als `text(…, { enum })`), `npm run db:generate`, Migration einchecken.
2. **Fachmodul** `src/lib/server/<bereich>/` mit `index.ts`; Funktionen nehmen `db: Db`, Eingaben werden dort geprüft. Tests mit `createTestDb()` (`server/db/test-db.ts`). Kalendertage, „heute“ und Zeitzone nur über `src/lib/dates.ts`, keine eigenen Datumshilfen.
3. **Tests** nach [Qualität und Tests](qualitaet.md#5-regeln-für-tests); die Definition of Done dort gilt für jeden neuen Bereich.
4. **Live-Topic** in `LIVE_TOPICS` (`src/lib/live-topics.ts`) eintragen; Typ und SSE-Endpunkt übernehmen es von dort.
5. **Routen** unter `src/routes/(app)/<bereich>/`: `load` mit `depends('live:<topic>')`, Actions mit `requirePerson(locals)` (`server/auth/guards.ts`) und `publish(...)`; Komponente ruft `live('<topic>')`. Eine Standardliste heißt `ensureDefaultList(db)` und liefert `{ lists, created }` wie in Todos und Einkauf.
6. **Oberfläche** nach den [UX-Richtlinien](ux-richtlinien.md) mit den gemeinsamen Bausteinen; Menüeintrag in `nav.ts`.
7. **Hilfe**: Thema in `src/lib/help/topics.ts` und Text in `Help<Bereich>.svelte`.
8. Wenn Erledigungen zählen sollen: in `activity` protokollieren (`server/score/log.ts`) und Punkte in `score/points.ts`.
9. **Beispieldaten** in `src/lib/server/demo/seed.ts` ergänzen, relativ zu heute, und in `seed.spec.ts` prüfen. Zustand im Speicher, Dateien und externe Dienste brauchen eine eigene Fassung für die Demo ([Abschnitt 10](#demo-modus-issue-222)).
10. Am Familiengerät prüfen: Zählt bei einer Action die Person, mit Route-ID in `ACTOR_ACTIONS` (`src/lib/kiosk.ts`) eintragen; sonst `actingPersonId(locals)` statt `locals.person.id` speichern.

## 16. Grenzen und bekannte Kompromisse

- **Ein Prozess:** Ereignis-Bus, Kalender-Scheduler und Abgleich-Sperre leben im Speicher. Mehrere Instanzen würden sich gegenseitig keine Live-Ereignisse melden und doppelt abgleichen.
- **Demo-Modus:** eine gemeinsame Demo für alle, nur im Arbeitsspeicher; ein Update beendet sie.
- **Zeitzone fest Europe/Berlin** für Kalendertage, Wochen und Statistiken.
- **Kalender-Horizont:** Termine älter als 92 Tage oder weiter als 550 Tage in der Zukunft sind nicht im Cache.
- **Serientermine:** Nur die in der App einstellbaren Wiederholungen lassen sich als Serie bearbeiten; andere Regeln aus Google bleiben unangetastet (Hinweis in der Oberfläche).
- **Offline** gilt nur für Einkaufslisten (abhaken, hinzufügen, Vorschläge, Einkauf abschließen); Umbenennen, Sortieren und Löschen brauchen Verbindung.
- **Keine End-to-End-Tests im Browser** im Repository; Oberflächen werden per Skript gegen eine Datenbankkopie geprüft (siehe [Qualität und Tests](qualitaet.md#11-bekannte-lücken-und-nächste-schritte)).
- **Geplant, aber noch nicht gebaut:** KI-Essensvorschläge (Phase 6, Claude API, #77) und E-Ink-Wanddisplay (zurückgestellt, #78) – siehe [Umsetzungsplan](umsetzungsplan.md#umsetzungsphasen).

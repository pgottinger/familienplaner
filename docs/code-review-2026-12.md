# Code Review – Stand Dezember 2026

Durchsicht des gesamten Codes (Issue #55): Server, Client, Datenbankschema und Migrationen, Tests, CI, Docker und Skripte sowie die Übereinstimmung mit der Dokumentation. Grundlage ist `main` vom 17.12.2026 (nach PR #104). Jeder Befund ist am Code geprüft; Zeilenangaben beziehen sich auf diesen Stand, bei direkt behobenen Befunden auf den Stand **vor** der Korrektur.

Nicht wiederholt sind die Sicherheitsbefunde aus dem [Bedrohungsmodell](bedrohungsmodell.md) (TM-01 bis TM-11, Issues #93–#103) und die bekannten Testlücken aus [Qualität und Tests](qualitaet.md#11-bekannte-lücken-und-nächste-schritte) (#69–#72); wo ein Befund dazu passt, steht der Verweis dabei.

## Inhalt

1. [Zusammenfassung](#1-zusammenfassung)
2. [Kritisch](#2-kritisch)
3. [Wichtig](#3-wichtig)
4. [Verbesserungen](#4-verbesserungen)
5. [Direkt behoben](#5-direkt-behoben)
6. [Was gut ist](#6-was-gut-ist)
7. [Geprüft, ohne Befund](#7-geprüft-ohne-befund)

## 1. Zusammenfassung

Der Code ist in gutem Zustand: Typprüfung, Lint und 516 Tests laufen fehlerfrei, die Fachlogik ist sauber von den Routen getrennt und durchgängig deutsch kommentiert, Zugriffsregeln sind zentral. Gefunden wurden vor allem Stellen, an denen Regeln **nicht ganz durchgezogen** sind (eine Action am Familiengerät, ein Validierungsweg, Imports an den Fachmodulen vorbei), **Fehlerpfade des Offline-Einkaufs**, die Daten verwerfen können, eine **ungetestete Steuerdatei des Kalenders** und **mehrfach vorhandene Hilfsfunktionen** (Datum, Personen, Routen).

| Priorität | Befunde | davon direkt behoben | Issues |
| --- | --- | --- | --- |
| Kritisch | 1 | 1 | – (Smoke-Test-Fall in #69) |
| Wichtig | 5 | 2 | #105, #107, #109 |
| Verbesserung | 8 | 4 | #108, #110 |

Neue Issues: [#105](https://github.com/pgottinger/familienplaner/issues/105) Offline-Datenverlust bei Fehlern · [#107](https://github.com/pgottinger/familienplaner/issues/107) Personenverwaltung ins Fachmodul · [#108](https://github.com/pgottinger/familienplaner/issues/108) Hilfen zentralisieren, Enums typisieren · [#109](https://github.com/pgottinger/familienplaner/issues/109) Tests für `calendar/index.ts` · [#110](https://github.com/pgottinger/familienplaner/issues/110) `update.sh` sichert erst nach dem Build.

## 2. Kritisch

### K-1 Familiengerät: „Vorschlag übernehmen“ endet mit Fehler 500 – behoben

- **Wo:** `src/routes/(app)/einkauf/[id]/+page.server.ts:102` (vorher): `addSuggestion(db, list.id, …, me.id)`.
- **Was:** Am Familiengerät ohne „Wer bist du?“ ist `locals.person` ein Platzhalter mit der **Geräte-ID** (`devicePlaceholder`, `src/lib/server/auth/devices.ts:123`). Die Action `suggest` steht nicht in `ACTOR_ACTIONS` und ist dort ohne Auswahl erlaubt; sie schrieb die Geräte-ID in `shopping_item.added_by` (Fremdschlüssel auf `person`, `foreign_keys = ON`) → `FOREIGN KEY constraint failed`, die Seite zeigt einen Fehler. Alle anderen Actions nutzen dafür `actingPersonId(locals)`. Betroffen ist der Weg über die Form Action: ohne JavaScript oder wenn IndexedDB nicht nutzbar ist (mit JavaScript läuft „Vorschlag übernehmen“ über die Offline-Warteschlange, die ohne Person speichert).
- **Behoben:** `actingPersonId(locals)`; Regressionstest in `src/lib/server/shopping/shopping.spec.ts` („übernimmt einen Vorschlag am Familiengerät ohne Person …“) belegt den Fremdschlüsselfehler und den richtigen Aufruf. Ein Test auf Routenebene gehört in den Smoke-Test für das Familiengerät – umgesetzt in #69: Gruppe „Familiengerät“ ruft `suggest` und die übrigen ohne Auswahl erlaubten Actions am Gerät auf und erwartet Erfolg statt 500.
- **Geprüft:** Alle übrigen Actions, die am Gerät ohne Auswahl laufen, speichern über `actingPersonId` oder gar keine Person.

## 3. Wichtig

### W-1 Offline-Einkauf: Operationen gehen bei Fehlern verloren → #105

- `src/lib/server/shopping/sync.ts:253-257`: Wirft eine Operation unerwartet (z. B. `SQLITE_BUSY`, Programmfehler), meldet der Server `invalid`, ohne sie zu speichern. `src/lib/shopping/sync-core.ts:72-74` löscht danach alle gesendeten Operationen aus der Outbox, `src/lib/shopping/ops.ts:87` zeigt „ungültige Eingabe“. Ein vorübergehender Fehler führt so zu stillem Datenverlust – gegen Qualitätsziel 1.
- `src/routes/(app)/einkauf/[id]/+page.svelte:155, 182, 200, 242, 390`: Scheitert `enqueue()` (IndexedDB voll oder weg), ist der Submit schon abgebrochen; der `catch` setzt nur `storageUnavailable`. Die erste Aktion danach fehlt.
- **Vorschlag:** eigener Status `error` (erneut senden statt löschen), im `catch` über die Form Action nachholen; Tests in `sync.spec.ts` und (mit #71) für `sync-core.ts`.

### W-2 Personenverwaltung steckt in den Routen – behoben

- Personen werden direkt in Routen geschrieben: `einstellungen/personen/neu/+page.server.ts:25`, `einstellungen/personen/[id]/+page.server.ts:60, 74, 92`, `konto/+page.server.ts:21, 42`, `einrichtung/+page.server.ts:36`. Das widerspricht der Architektur (Fachlogik in `src/lib/server/<bereich>/`), die Regeln („mindestens ein Admin“, `[id]/+page.server.ts:51` und `:89`) sind nur über den Smoke-Test abgesichert.
- **Löschen einer Person verschiebt die Rotation:** `chore_person` fällt per Kaskade weg, `rotationIndex` rechnet mit der kleineren Zahl weiter (`src/lib/server/chores/index.ts:152-156`) – bei allen Reihum-Aufgaben ist ab sofort jemand anderes dran; eine Reihum-Aufgabe kann mit einer Person übrig bleiben.
- Nach Ändern oder Löschen einer Person gibt es kein `publish(...)`; andere Geräte zeigen alte Namen und Farben bis zum Neuladen.
- **Behoben in #107:** Alle Schreibzugriffe auf `person` liegen in `src/lib/server/auth/persons.ts` (`createFirstPerson`, `createPerson`, `updatePerson`, `deletePerson`, `resetPin`, `changePin`, `setPersonTheme`) mit Modultests in `persons.spec.ts`; die Admin-Regeln stehen nur noch dort. Nach Anlegen, Ändern und Löschen wird das Topic `persons` gemeldet, `live()` lädt dann jede offene Seite neu. Beim Löschen bleibt die Einteilung der Wochenaufgaben (`src/lib/server/chores/remove-person.ts`, in derselben Transaktion): Wer dran ist, bleibt dran; war es die gelöschte Person, die nächste in der Reihenfolge; Reihum mit einer übrigen Person wird „fest“, ohne Person „offen“ (Tests in `remove-person.spec.ts`).

### W-3 `calendar/index.ts` ohne Tests → #109 – behoben

- 0 % Abdeckung für 365 Zeilen mit Abgleich-Sperre, Zeitlimit, Speichern/Entfernen der Zugangsdaten und Serien-Logik beim Bearbeiten und Löschen. Ursache: `await import('../db/index.ts')` (Zeilen 55, 135, 157, 210, 276, 323) öffnet die echte Datenbank, Zustand liegt auf Modulebene (Zeilen 44–47).
- Der Mindestwert für `src/lib/server/**` fällt nicht auf, weil Vitest Glob-Mindestwerte über alle Dateien zusammen rechnet (`vite.config.ts:60`); ein zusätzlicher Mindestwert je Datei würde solche Lücken zeigen.
- **Behoben in #109:** `createCalendarService({ db, createClient, now })` kapselt Zugangsdaten, Client und Promise-Sperre; `index.ts` exportiert eine Instanz mit der echten Datenbank (weiterhin erst beim ersten Zugriff geladen), die Routen sind unverändert. `calendar/index.spec.ts` prüft mit `createTestDb()` und einem gefälschten Google-Client parallele Abgleiche, Zeitlimit, `syncIfStale` (auch Fehlversuche), Speichern und Entfernen der Zugangsdaten, Serie oder Instanz, nicht unterstützte Wiederholungen, 404/410 beim Löschen und Fehlertexte – 97 % Zeilen. Mindestwerte je Datei (`perFile`) sind noch nicht eingeschaltet, weil weitere Dateien einzeln darunter liegen; als Lücke in [`qualitaet.md` Abschnitt 11](qualitaet.md#11-bekannte-lücken-und-nächste-schritte) vermerkt.

### W-4 Doku weicht vom Code ab – behoben

| Stelle | Abweichung | Korrektur |
| --- | --- | --- |
| `docs/architektur.md` §12 (Konfiguration) | nannte „Google-Variablen“ in `.env` – seit #57 steht der Kalender in der Datenbank | Text an `.env.example` angepasst |
| `docs/architektur.md` §10 (Container) | „Geheimnisse nur lesend gemountet“ – es gibt keinen `secrets/`-Mount mehr (`docker-compose.yml`) | „keine Geheimnisse als Datei im Container“ |
| `docs/architektur.md` §5 (Schema) | „eindeutiger Index für … Rezepttitel“ – `recipe.title_key` hat keinen Index (`schema.ts:358-376`), gleiche Titel sind erlaubt | richtiggestellt |
| `docs/architektur.md` §16 | Offline ohne „Einkauf abschließen“ (seit #62 offline möglich) | ergänzt |
| `docs/architektur.md` §3 | „Routen importieren nur über `index.ts`“ – sieben Routen nutzen `db/schema.ts` direkt, dazu `*/stats.ts`, `event-form.ts`, `settings.ts` | als Regel mit Ausnahmen beschrieben, Abbau in #107/#108 |
| `.env.example` | Verweis auf „docs/setup.md, Schritt 6a“ für den Heimnetz-Zugang – der Abschnitt heißt 5a | korrigiert |

### W-5 „Rückgängig“ im Essensplan umgeht die Längenprüfung – behoben

- `src/routes/(app)/essen/+page.server.ts:106-114` (vorher): Die Action `restore` übernahm den Freitext ungeprüft, während `setText` auf 60 Zeichen begrenzt (`parsePlanText`, `src/lib/server/meals/validate.ts:84`). Über ein selbst gebautes Formular ließ sich beliebig langer Text eintragen.
- **Behoben:** `restore` nutzt `parsePlanText`; Test für die Grenzen in `meals.spec.ts`.

## 4. Verbesserungen

### V-1 Datums- und Zeitzonen-Hilfen mehrfach → #108 – behoben

`addDays` gibt es viermal (`src/lib/chores/periods.ts:31`, `src/lib/calendar/month-view.ts:31`, `src/lib/server/calendar/time.ts:72`, `src/lib/calendar/event-defaults.ts:29`), den Berliner Kalendertag fünfmal (`server/todos/dates.ts:21`, `server/stats/common.ts:36`, `server/shopping/dates.ts:12`, `chores/done.ts:43`, `server/calendar/time.ts`), `TIME_ZONE` zweimal. Module holen sie quer aus fachfremden Bereichen (`server/meals/plan.ts:12` aus der Monatsansicht des Kalenders, `server/score/index.ts:10` aus der Einkaufsstatistik, rund 20 Routen `todayInBerlin` aus dem Todo-Modul). Vorschlag: ein Modul `src/lib/dates.ts`.

- **Behoben in #108:** `src/lib/dates.ts` (rein, Client und Server) mit `TIME_ZONE`, `todayInBerlin`, `berlinDay`, `berlinDateTime`, `addDays`, `daysBetween`, `weekdayMon`, `mondayOf`, `isValidDate`; Tests in `dates.spec.ts` (aus `todos/dates.spec.ts`, `periods.spec.ts`, `calendar/time.spec.ts`, `school/time.spec.ts`, `shopping/stats.spec.ts`, `month-view.spec.ts`). Entfernt wurden auch die später hinzugekommenen Doppel in der Schule (`isDate`, `berlinParts` in `school/time.ts`), den Finanzen (`dateOfDate`, `berlinDate`) und `weekStart` der Statistik. `server/todos/dates.ts` enthält nur noch die Anzeige der Fälligkeiten, `server/shopping/dates.ts` nur `daysSince`; `server/calendar/time.ts` rechnet weiter Wandzeiten beliebiger Zeitzonen um (Google).

### V-2 Personen-Referenzen mehrfach → #108 – behoben

`PersonRef` in `server/todos/items.ts:22` und `server/calendar/assign.ts:13`, `PersonInfo` in `server/score/index.ts:50`; Abfragen `listPersonRefs`, `loadPersonRefs`, `listActorChoices` und dreimal `listPersons(db).map(({ id, name, kuerzel, farbe }) => …)` in Routen.

- **Behoben in #108:** Typ `PersonRef` und Abfrage `listPersonRefs(db)` (Reihenfolge wie in den Einstellungen) nur noch in `server/auth/persons.ts`. Ersetzt sind `listActorChoices`, `listPersonInfo` der Wertung, die Personenabfragen der Statistiken (Einkauf, Todos, Aufgaben, Essen) und die `listPersons(db).map(…)` in Startseite, Kalender und Anmeldung; `SchoolChild` und `listDeviceAdmins` nutzen den Typ. Der Kalender braucht statt der Farbe die Google-E-Mail: `CalendarPerson` (abgeleitet von `PersonRef`) mit `loadCalendarPersons`.

### V-3 Routen-Hilfen mehrfach → #108 – behoben

`requirePerson` viermal mit verschiedenen Fehlertexten (`todos/`, `aufgaben/`, `essen/`, `einkauf/shared.server.ts`); `ensureDefaultList` mit gleichem Namen, aber anderem Rückgabewert in Todos (`boolean`) und Einkauf (`{ lists, created }`); `createTestDb()` liegt im Modul `auth`, wird aber überall genutzt.

- **Behoben in #108:** `requirePerson` nur noch in `server/auth/guards.ts` (einheitlich 401 „Bitte zuerst anmelden.“); die `shared.server.ts` von Todos, Aufgaben, Essen, Einkauf und Schule reichen sie weiter, `attachment-actions.server.ts` nutzt sie direkt. `ensureDefaultList` liefert auch in Todos `{ lists, created }`. `createTestDb()` liegt in `server/db/test-db.ts`. Relative Importe haben überall eine Dateiendung (auch `server/todos/`, Tests in `chores/` und zwei Routen der Personenverwaltung); CLAUDE.md nennt die Regel.

### V-4 Enum-Spalten untypisiert → #108 – behoben

`assign_mode`, `rotation_unit`, `status`, `kind`, `rating` sind im Schema `string` und werden beim Lesen gecastet (`chores/index.ts:137, 167, 432`, `shopping/sync.ts:236`, `score/index.ts:118, 191`, `meals/stats.ts:156`). `text(…, { enum: [...] })` in Drizzle typisiert ohne Migration.

- **Behoben in #108:** Typisiert sind `chore.assign_mode`, `frequency_unit`, `rotation_unit`, `shopping_sync_op.status`, `activity.kind`, `recipe_rating.rating` und aus den neuen Bereichen `school_block.kind`, `school_day_change.kind`, `fin_plan_item.kind`, `fin_loan_special.kind` – mit den Konstanten der reinen Module (`ASSIGN_MODES`, `PERIOD_UNITS`, `ACTIVITY_KINDS`, `RATINGS`, `BLOCK_KINDS`, `CHANGE_KINDS`, `ITEM_KINDS`, `SPECIAL_KINDS`). `npm run db:generate` erzeugt keine Migration. Die Casts beim Lesen sind entfernt; die vorsichtigen Prüfungen beim Lesen (`kind in counts`, Rückfall auf „expense“/„once“) bleiben. Formularwerte werden weiter nach der Prüfung gecastet. Nicht typisiert sind Spalten, die beim Lesen ohnehin über eine Funktion laufen (`person.role` → `toRole`, `theme` → `toTheme`, `fin_account.kind`, `fin_plan.lock_mode`), und `source`-Spalten ohne Cast.

### V-5 Live-Topics doppelt gepflegt – behoben

`src/routes/api/events/+server.ts:5` führte die Topics als eigene Liste neben dem Typ in `src/lib/live-topics.ts`. Jetzt gibt es `LIVE_TOPICS` als einzige Quelle, der Typ wird daraus abgeleitet (Architektur §15 angepasst).

### V-6 Server-Modul ohne `.server` im Namen – behoben

`src/routes/(app)/todos/shared.ts` importiert die Datenbank, hieß aber als einzige Bereichshilfe nicht `shared.server.ts`. Umbenannt, damit SvelteKit einen versehentlichen Import im Browser verhindert.

### V-7 Toter Code und Stolperfallen – behoben

- `snapshotDelete` in `src/lib/shopping/offline-db.ts:133` wurde nirgends benutzt → entfernt.
- Das npm-Skript `db:push` (`package.json`) widersprach der Regel „nie `db:push`“ (CLAUDE.md, Architektur §5) → entfernt.
- Doppelter Doku-Kommentar an `addItem` in `src/lib/server/todos/items.ts:113-114` → zusammengeführt.

### V-8 `update.sh` sichert vor dem Build → #110

`scripts/update.sh:120-135` sichert die Datenbank, bevor mehrere Minuten gebaut wird (Zeile 172); die App nimmt währenddessen Änderungen an, die ein Zurückrollen (`rollback`, Zeile 151) verwirft. Sicherung direkt vor dem Neustart verkleinert das Fenster. In `docs/betrieb.md` Abschnitt 4 ist das jetzt erwähnt.

- **Behoben in #110:** `update.sh` baut zuerst, hält dann die App an und sichert direkt vor dem Neustart; Zurückrollen mit falschem `docker`/`sudo` geprüft (Änderungen aus der Build-Zeit bleiben erhalten). Reihenfolge und verbleibendes Verlustfenster in `docs/betrieb.md` Abschnitt 4.

## 5. Direkt behoben

Alle in diesem PR, ohne Verhaltensänderung außer K-1 und W-5:

- K-1: `suggest` speichert am Familiengerät ohne Auswahl keine Geräte-ID mehr (`actingPersonId`), Regressionstest
- W-4: Abweichungen in `docs/architektur.md` und `.env.example`
- W-5: `restore` im Essensplan prüft den Freitext wie `setText`, Test für `parsePlanText`
- V-5: `LIVE_TOPICS` als einzige Quelle der Live-Topics
- V-6: `todos/shared.ts` → `todos/shared.server.ts`
- V-7: `snapshotDelete` und `db:push` entfernt, Doku-Kommentar zusammengeführt
- `docs/qualitaet.md` Abschnitt 11 um #105 und #109 ergänzt, `docs/betrieb.md` um das Verlustfenster beim Zurückrollen

## 6. Was gut ist

- **Klare Schichten:** Fachmodule bekommen `db: Db` als Parameter und sind dadurch mit `createTestDb()` gut testbar; die Abdeckung von `src/lib/server` liegt außer bei `calendar/index.ts` fast überall über 90 %.
- **Zentrale Zugriffsregeln** in `hooks.server.ts` (401/403/409) zusätzlich zu `requireAdmin` in jeder Admin-Action; Sicherheits-Header und CSP.
- **Robuste Nebenläufigkeit:** Zielzustand statt Umschalten beim Abhaken, Transaktionen für Mehrschritt-Änderungen, idempotenter Offline-Abgleich mit Op-Protokoll, Promise-Sperre für den Kalender-Abgleich.
- **Durchdachter Kalender-Abgleich** mit dokumentierter Begründung (Sync-Token, täglicher Voll-Abgleich, Horizont), Schlüssel nie im Log oder Browser.
- **Betrieb:** `update.sh` mit Rückfall, Sicherungen mit `integrity_check`, Container schreibgeschützt ohne Capabilities, Actions per SHA gepinnt, Qualitätsbericht in der CI.
- **Kaum Altlasten:** keine `any`, kein `{@html}`, kein `console.log`, keine TODO-Kommentare; ESLint-Ausnahmen jeweils mit Begründung.

## 7. Geprüft, ohne Befund

- `npm run check` (svelte-check, Service Worker): 0 Fehler, 0 Warnungen
- `npm run lint` (Prettier, ESLint): sauber
- `npm run test:coverage`: alle Tests grün, Mindestwerte erfüllt
- Sitzungen und PIN (`server/auth/session.ts`, `pin.ts`, `login.ts`): Token nur als Hash, `timingSafeEqual`, Sperre (Umgehung per Parallel-Login ist TM-01/#93)
- Offene Weiterleitung (`safeRedirectTarget`), Datei-Upload des Google-Schlüssels (Größe, Format, nur `client_email` an den Browser)
- Migrationen `drizzle/0000`–`0014`: additiv, Snapshots vollständig
- Service Worker: Seiten-Cache nur für Offline-Seiten, Versionsabgleich nach Updates, keine POSTs oder API-Antworten im Cache
- Live-Abgleich: Abmelden des Listeners bei Verbindungsende, Heartbeat, Entprellung im Client
- CI (`.github/workflows/ci.yml`): minimale Rechte, gepinnte Actions, alle Prüfungen laufen auch nach einem Fehler weiter

# Familienplaner – Qualitätsstrategie und Testkonzept

Dieses Dokument legt fest, **welche Qualität** der Familienplaner haben soll, **wie sie gesichert** wird und **wie getestet** wird. Es gilt für jede Änderung – neue Funktionen, Fehlerbehebungen und Abhängigkeits-Updates. Die verbindliche Kurzfassung für die tägliche Arbeit ist die [Definition of Done](#8-definition-of-done).

Angrenzende Dokumente: [Architektur](architektur.md) (Aufbau des Codes), [Sicherheitskonzept](sicherheit.md), [UX-Richtlinien](ux-richtlinien.md) (Bedienmuster), [CLAUDE.md](../CLAUDE.md) (Befehle und Konventionen).

## Inhalt

1. [Qualitätsziele](#1-qualitätsziele)
2. [Maßnahmen im Überblick](#2-maßnahmen-im-überblick)
3. [Testebenen](#3-testebenen)
4. [Was wo getestet wird](#4-was-wo-getestet-wird)
5. [Regeln für Tests](#5-regeln-für-tests)
6. [Testabdeckung](#6-testabdeckung)
7. [CI und Qualitätsbericht](#7-ci-und-qualitätsbericht)
8. [Definition of Done](#8-definition-of-done)
9. [Checklisten für typische Änderungen](#9-checklisten-für-typische-änderungen)
10. [Fehler im Betrieb](#10-fehler-im-betrieb)
11. [Bekannte Lücken und nächste Schritte](#11-bekannte-lücken-und-nächste-schritte)

## 1. Qualitätsziele

Nach Wichtigkeit geordnet. Bei Zielkonflikten gewinnt das höhere Ziel.

| # | Ziel | Was das konkret heißt | Woran es gemessen wird |
| --- | --- | --- | --- |
| 1 | **Daten gehen nicht verloren** | Kein Eintrag verschwindet, auch nicht offline, bei doppeltem Senden oder wenn zwei Personen gleichzeitig ändern. Migrationen laufen ohne Datenverlust. | Modultests für Abgleich und Konflikte, Migrationen in jedem Test, tägliches Backup |
| 2 | **Privat und sicher** | Nur Familienmitglieder kommen an die Daten; nichts ist öffentlich erreichbar. | Zugriffsprüfungen im Smoke-Test, Tests für PIN, Sitzungen und Geräte, Review |
| 3 | **Zuverlässig auf dem Pi** | Startet nach jedem Update von selbst, läuft wochenlang, kommt mit Ausfällen von Google zurecht. | Smoke-Test gegen den Build, Docker-Healthcheck, `last_error` des Kalenders |
| 4 | **Einfach bedienbar am Handy** | Mobile first (375 px), einheitliche Bedienmuster, Kernfunktionen ohne JavaScript, Hilfe auf jeder Seite. | UX-Richtlinien, `help.spec.ts`, Oberflächenprüfung im Browser, Abnahme |
| 5 | **Richtig im Fachlichen** | Zuständigkeiten, Fälligkeiten, Termine, Mengen und Statistiken stimmen – auch an Monatsenden, Sommerzeit und Jahreswechsel. | Unit- und Modultests mit festen Daten |
| 6 | **Wartbar** | Ein Entwickler (mit Claude Code) kann jederzeit sicher ändern: verständlicher Code, schnelle Tests, aktuelle Doku. | Lint, Typen, Abdeckung, Testlaufzeit unter 10 s |
| 7 | **Schnell genug** | Seiten unter einer Sekunde auf dem Pi, kleine Bundles, wenig Schreiblast auf der SD-Karte. | Beobachtung im Betrieb; keine eigenen Lasttests (eine Familie) |

Bewusst **kein** Ziel: Hochverfügbarkeit, mehrere Instanzen, Lasttests, Unterstützung alter Browser.

## 2. Maßnahmen im Überblick

| Maßnahme | Wann | Wer / was |
| --- | --- | --- |
| Konventionen und Architektur einhalten | beim Schreiben | [CLAUDE.md](../CLAUDE.md), [Architektur](architektur.md), [UX-Richtlinien](ux-richtlinien.md) |
| Statische Prüfung | lokal und in der CI | Prettier, ESLint, TypeScript (`svelte-check`) |
| Automatische Tests | lokal und in der CI | Vitest (Ebenen 2–3), Smoke-Test (Ebene 4) |
| Oberflächenprüfung | bei sichtbaren Änderungen | headless Chrome gegen eine Datenbankkopie (Ebene 5) |
| Abnahme | vor dem Merge sichtbarer Änderungen | Ausprobieren in der lokalen App (Ebene 6) |
| Review | jeder Pull Request | Diff lesen, Checklisten aus Abschnitt 9 |
| Merge nur bei grüner CI | jeder Pull Request | beide Jobs grün, Qualitätsbericht ohne ❌ |
| Abhängigkeiten aktuell | wöchentlich | Dependabot, Updates wie eigene Änderungen prüfen |
| Betrieb überwachen | laufend | Docker-Healthcheck, Kalender-Fehlerstatus, Backups |

## 3. Testebenen

```mermaid
flowchart TB
    e6["6 · Abnahme in der lokalen App<br/>manuell, vor dem Merge sichtbarer Änderungen"]
    e5["5 · Oberflächenprüfung im Browser<br/>headless Chrome, Screenshots, Handy und Tablet"]
    e4["4 · Smoke-Test gegen den Produktions-Build<br/>scripts/smoke-test.mjs, jede CI"]
    e3["3 · Modultests mit SQLite im Speicher<br/>Fachlogik in src/lib/server, jede CI"]
    e2["2 · Unit-Tests reiner Funktionen<br/>Parser, Zeiträume, Raster, Konfliktregeln, jede CI"]
    e1["1 · Statische Prüfung<br/>Prettier, ESLint, TypeScript, jede CI"]
    e6 --- e5 --- e4 --- e3 --- e2 --- e1
```

Die Masse der Tests liegt auf den Ebenen 2 und 3: Sie sind schnell (alle zusammen wenige Sekunden), stabil und decken die Fachlogik ab, in der die meisten Fehler entstehen. Die oberen Ebenen sind wenige, gezielte Prüfungen.

### Ebene 1 – Statische Prüfung

- `npm run lint` (Prettier und ESLint), `npm run check` (svelte-check und das eigene `tsconfig` des Service Workers).
- Fängt Tippfehler, falsche Typen, vergessene Importe und Stilabweichungen, bevor ein Test läuft.

### Ebene 2 – Unit-Tests reiner Funktionen

- Funktionen ohne Datenbank und ohne Netz: `src/lib/dates.ts`, `src/lib/calendar`, `src/lib/chores`, `src/lib/meals`, `src/lib/score`, `src/lib/school`, `src/lib/savings`, `src/lib/finance`, `src/lib/shopping/ops.ts`, die Regeln des Service Workers (`src/lib/shopping/sw-rules.ts`), Parser und Formatierer in `src/lib/server/*/`.
- Dazu die aus Komponenten ausgelagerte Logik (Issue #72): Links mit Query, Diagramm-Geometrie, Abhängigkeiten zwischen Formularfeldern, Auswahl- und Eingabezustände (siehe [Abschnitt 5](#5-regeln-für-tests), „Komponenten“).
- Viele Fälle pro Funktion, gern tabellarisch mit `it.each`.
- Hier gehören alle Randfälle von Datum und Zeit hin (siehe [Abschnitt 5](#5-regeln-für-tests)).

### Ebene 3 – Modultests mit SQLite im Speicher

- Fachfunktionen aus `src/lib/server/<bereich>/` gegen eine **frische In-Memory-Datenbank mit allen Migrationen** (`createTestDb()` aus `src/lib/server/db/test-db.ts`).
- Prüfen ganze Abläufe eines Bereichs: anlegen, ändern, abhaken, löschen mit Rückgängig, Statistik, Offline-Abgleich mit Konflikten.
- Externe Dienste werden durch übergebene Funktionen ersetzt (Google: `ListEvents`, `GoogleClient`), nie durch Netzaufrufe.
- Weil jede Testdatei die echten Migrationen anwendet, fällt eine kaputte Migration hier sofort auf.
- Migrationen mit **Datenübernahme** (von Hand ergänztes `UPDATE`) bekommen einen eigenen Test in `src/lib/server/db/migrations.spec.ts`: Migrationen bis zur vorigen anwenden, Bestand einfügen, dann die neue Migration anwenden und das Ergebnis prüfen (Beispiel: Rollen, Issue #114).

### Ebene 4 – Smoke-Test gegen den Produktions-Build

`npm run test:smoke` (`scripts/smoke-test.mjs`, nach `npm run build`) startet `node build` mit einer leeren Datenbank und prüft per HTTP:

- Start und Migrationen, `/healthz`.
- Zugriffsschutz: Umleitung auf `/login`, 401 für API und Form Actions ohne Anmeldung, 403 für Formulare fremder Herkunft (CSRF).
- Ersteinrichtung, Sitzungs-Cookie (`httpOnly`, `sameSite=lax`), Abmelden beendet die Sitzung auf dem Server, falsche PIN, keine offene Weiterleitung.
- **Jede Seite** unter `src/routes/(app)/` ohne Parameter rendert ohne Fehler und mit `cache-control: no-store` – neue Seiten sind automatisch dabei.
- **Detailseiten** (Gruppe „Detailseiten“, #69): Testdaten werden über Form Actions angelegt (Todo-Liste mit Eintrag, Einkaufsliste mit Artikel, Stammartikel, Rezept, Wochenaufgabe, Schulplan mit Fach, Betreuungszeit, Note und Änderung, Finanzdaten nach der Freigabe), danach rendert jede Seite mit Parametern (`[id]`, `[date]` …) mit 200, vollständigem HTML und `no-store`. Die Liste der Routen liest der Test aus `src/routes/(app)/`; für jede Route steht eine URL in `detailUrls` in `smoke-test.mjs` – fehlt sie bei einer neuen Route, schlägt deren Prüfung fehl. Ausnahme: Termin bearbeiten leitet ohne Google-Kalender auf `/kalender` um (geprüft).
- **Familiengerät** (Gruppe „Familiengerät“): Einrichten nur mit Admin-PIN, kurze persönliche Anmeldung am Gerät, Abmelden und Gerät abmelden (#94, #103), 409 ohne „Wer bist du?“ auch über kodierte Pfade (#97), Anhänge ohne Auswahl. Dazu (#69): jede Detailseite rendert im Kioskmodus (Finanzen 403, Einstellungen leiten um), jede ohne Auswahl erlaubte Action speichert ohne Person statt mit 500 (Einkauf `add`, `check`, `suggest`, `update`, `delete`, Todo `add`, Essensplan `setText` und `random`; Code-Review K-1), Einkauf abschließen ohne Auswahl 409, Offline-Einkaufsabgleich ohne Auswahl wird übernommen, eine Änderung mit Auswahl wird der gewählten Person zugeordnet (und die Auswahl gilt nur einmal), Einstellungen und „Mein Konto“ leiten um bzw. antworten auf Änderungen mit 403 – auch mit Auswahl.
- Eine Änderung per Form Action erscheint auf der Seite und wird live per Server-Sent Events gemeldet.
- Rechte: Admin-Funktionen ohne Admin-Recht 403, Finanzen nur für Eltern mit Freigabe, Sparen nur lesend für Kinder und Gerät, Wertung (fremde erledigte Todos), Anhänge, Schule.
- **Demo-Modus** (Gruppe „Demo“, #222): Start nur für Eltern, jede Seite ohne Parameter im Demo-Modus ohne echte Daten, Änderungen und Live-Ereignisse bleiben auf ihrer Seite, gesperrte Seiten 403, Neu aufsetzen, Beenden, ungültiges Demo-Cookie.
- PWA-Dateien (Manifest, Offline-Seite, Service Worker) werden ausgeliefert.

Der Smoke-Test deckt ab, was Ebene 3 nicht erreicht: `hooks.server.ts`, Routen, Build-Konfiguration, Umgebungsvariablen. Er braucht keine zusätzliche Abhängigkeit und läuft in wenigen Sekunden.

Der ganze Lauf muss innerhalb des globalen PIN-Limits bleiben (20 Prüfungen je Minute, TM-01): neue Fälle nutzen die vorhandenen Anmeldungen und prüfen eine PIN nur, wenn es genau darum geht.

### Ebene 5 – Oberflächenprüfung im Browser

- Bei sichtbaren Änderungen, Änderungen an Service Worker oder Offline-Verhalten und am Familiengerät.
- **Finanzseiten nur mit erfundenen Daten:** `node scripts/finance-fixture.mjs <neue-datei.db>` legt eine Test-Datenbank an (Anna und Ben Eltern mit PIN 1234, Tom und Mia Kind mit PIN 5678, Konten und Pläne 2026/2027 wie in den Mockups von #114; mit `--zwei-gehaltskonten` zusätzlich „Giro Ben“ als zweites Hauptkonto; Monatsstände und Sparpläne von ETF-Depot (mit Lücke im August 2026), Tagesgeld und Hauptgiro kommen immer mit, außer mit `--ohne-staende`; dazu ein Baudarlehen über 320.000 € zu 3,8 % ab 11/2023 mit 200 € Sondertilgung im Monat, Bankstand 31.12.2025 und Verweis der Plan-Posten, außer mit `--ohne-kredit`; dazu die Vorlagen Altersvorsorgedepot und Frühstart-Rente, „Altersvorsorgedepot Anna“ ab 2027 mit Kinderzulage für Tom (2014) und Mia (2020) und 150 € im Monat in der Version 2027 sowie „Frühstart Mia“, außer mit `--ohne-vorsorge`; dazu die Rentenrechnung mit beiden Renten, Betriebsrente Ben und zusätzlichem Bedarf, außer mit `--ohne-rente`). Nie eine Kopie der echten Datenbank verwenden.
- Vorgehen: Kopie der lokalen Datenbank, Server gegen die Kopie, headless Chrome per DevTools-Protokoll mit Handy- (390 px) und Tablet-Größe (1180 × 820), echte Klicks, Screenshots, Konsolenfehler mitschreiben. Offline wird durch Stoppen des Servers nachgestellt (nur mit dem Produktions-Build).
- Bewusst nicht automatisiert in der CI (siehe [Abschnitt 11](#11-bekannte-lücken-und-nächste-schritte)).

### Ebene 6 – Abnahme

- Sichtbare Änderungen werden vor dem Merge in der lokalen App (Docker-Container mit echten Testdaten) ausprobiert und freigegeben.
- Abgenommen wird gegen die Beschreibung im Issue und die UX-Richtlinien.

### Zusätzlich: Docker-Image

Der CI-Job „Docker-Image“ baut das Image für `linux/arm64` und `linux/amd64`. Damit fällt auf, wenn eine Abhängigkeit auf dem Pi nicht installierbar wäre (native Module).

## 4. Was wo getestet wird

| Bereich / Risiko | Ebene 2 | Ebene 3 | Ebene 4 | Ebene 5 |
| --- | --- | --- | --- | --- |
| Anmeldung, PIN, Sperre, Sitzungen, Geräte | PIN-Format | `auth/*.spec.ts` | Einrichtung, Login, Logout, Cookies | Familiengerät |
| Zugriffsregeln (`hooks.server.ts`) | – | – | 401, 403, Umleitung, Familiengerät (409 ohne Auswahl, erlaubte Actions ohne Person, Auswahl zählt einmal) | Kiosk: „Wer bist du?“ |
| Todos | Fälligkeiten | `todos.spec.ts` | Liste anlegen + Live, Detailseiten | – |
| Anhänge (Issue #67) | Löschfristen (Schaltjahr, Jahreswechsel, Berliner Tag), Dateityp | `attachments.spec.ts` (Upload-Prüfung, Grenzen, Rückgängig, Todo löschen und zurückholen, Aufräumjob mit verwaisten Dateien, fehlenden und verschobenen Terminen) | Upload und Auslieferung mit Headern, untergeschobene Datei, über 5 MB, 401/404, Admin-Seite 403, Familiengerät | Verkleinern, Fortschritt, Vollbild, Wischen |
| Einkauf, Stammartikel, Kaufhistorie | Mengen-Parser | `shopping.spec.ts`, `stats.spec.ts`, `spending.spec.ts` | Seiten, Detailseiten, Familiengerät ohne Auswahl | Ziehen, Toasts |
| Offline-Abgleich | `ops.spec.ts`; Gerät mit nachgebildeter Outbox und gefälschtem `fetch`: Reihenfolge, Stapel, Löschen erst nach Antwort, Netzfehler, Zeitlimit, 401, ein Lauf gleichzeitig (`sync-core.spec.ts`), Zustand, Auslöser und Abmelden (`offline-state.spec.ts`), reine Teile der IndexedDB-Hülle (`offline-db.spec.ts`), Service-Worker-Regeln (`sw-rules.spec.ts`) | `sync.spec.ts` (Idempotenz, Konflikte) | Endpunkt-Schutz, Familiengerät ohne Auswahl, `/service-worker.js` | Offline/Online-Wechsel |
| Kalender | Raster, Monatsansicht, Feiertage, Schulferien, Zeitzonen | Abgleich, Zuordnung, Schreiben, Formular, Steuerung mit gefälschtem Google-Client (`calendar/index.spec.ts`: Sperre, Zeitlimit, Einstellungen, Serie oder Instanz, Fehlertexte) | Seite ohne Google | Ansichten, Querformat |
| Essensplan, Rezepte | Zutaten-Parser | `meals.spec.ts` | Seiten, Detailseiten, Familiengerät ohne Auswahl | Ziehen im Plan |
| Wochenaufgaben | Zeiträume, Rotation | `chores.spec.ts` | Seiten, Detailseiten | – |
| Schule (Issue #66) | Schultag mit Ferien, Feiertagen, Änderungen und Mitnehmen, Umschaltung 15 Uhr (Sommer-/Winterzeit, Mitternacht), Uhrzeiten, Noten (auch je Fach), Kürzel, Kontrast der Fachfarben (`src/lib/school/*.spec.ts`) | Pläne, Kopie, Zeitraster, Fächer, Bezüge zwischen Plänen, Grenzen, Änderungen und Noten mit Rückgängig, Übersicht (`server/school/*.spec.ts`) | Plan, Fach, Stunde, Änderung mit Rückgängig, Note, Familiengerät, Detailseiten | – |
| Kindersparplan (Issue #157) | Sparraten, Zinsen je Rhythmus, Zinseszins, Aussetzen, Versionswechsel, Prognose und „Was wäre, wenn“ mit dem Beispiel aus dem Issue, Prozente, Texte, Diagramm (`src/lib/savings/*.spec.ts`) | Konten, Versionen, Buchungen mit Grenzen, Entnahme nie ins Minus, Rückgängig (`server/savings/savings.spec.ts`), Zugriff (`savings-guard.spec.ts`) | Kind und Gerät lesen, 403 beim Ändern, Sparplan bis Rückgängig, Live | Kontoseite, Buchung, Sparplan, Löschen mit Rückgängig |
| Wertung, Statistik | Punkte, wer fremde Erledigungen zurücknehmen darf, Grenze für Zeitpunkte vom Gerät (`undo.spec.ts`, TM-06) | `score.spec.ts`, `stats.spec.ts`, Rücknahme in `chores.spec.ts`/`todos.spec.ts`, Rückdatierung in `sync.spec.ts` | Seiten, Kind öffnet fremdes Todo → 403, Eltern dürfen | Diagramme |
| Hilfe | – | `help.spec.ts` (jede Seite hat ein Thema) | – | Popover |
| Finanzen (Issue #114) | Geld, Monate, Kaskade, Liquidität, Soll-Kurve, Tilgungsplan, Zulagen (`src/lib/finance/*.spec.ts`, Referenzwerte der Mockups bzw. einer Python-Nachrechnung, T-130 bis T-142, T-150 bis T-160) | Konten, Versionen, Posten, Stände, Sparpläne, Kredite, Fördermodelle und Verträge (T-185), Freigabe, Protokoll, Export (`server/finance/*.spec.ts`), Zugriff (`finance-guard.spec.ts`), Logs (`finance-logs.spec.ts`) | Kind/Gerät 403, Freigabe, Live-Filter, Export, Kredit anlegen bis Tilgungsplan, Vorlage bis Beitragsjahr mit Rückgängig | Test-DB aus `finance-fixture.mjs` |
| Rente (Issue #153) | Rentenbeginn, Abschlag, Zuordnung, Entnahme, Zeitabschnitte, Vorschlag der Szenarien, Restvermögen, Auswahl beim Ausprobieren (`finance/retirement.spec.ts`), Steuertarif, Beiträge je Versicherungsart, Verteilung der Steuer (`finance/deductions.spec.ts`), Regelwerte, Besteuerungs- und Ertragsanteil, Reformentwurf (`finance/retirement-rules.spec.ts`), Referenzwerte einer Python-Nachrechnung | Speichern, Rückgängig, Formulare, Gesamtrechnung, Vermögensverlauf und „mehr sparen“ ohne Inflation und Rendite von Hand nachgerechnet, Reihenfolge der Szenarien, Protokoll ohne Beträge (`server/finance/retirement.spec.ts`), Zugriff (`finance-guard.spec.ts`) | Kind 403, Einrichten bis Ergebnis, Abzüge, Regelwerte mit Rückgängig, Früher in Rente, Ausprobieren ohne Speichern, Bedarf mit Rückgängig | Test-DB aus `finance-fixture.mjs` |
| Demo-Modus (Issue #222) | gesperrte Seiten (`demo.spec.ts`), Jahreszeit und Schultage (`demo/season.spec.ts`), Google-Ersatz mit Serien (`demo/calendar.spec.ts`) | jeder Bereich hat an ausgewählten Tagen etwas zu zeigen (Wochenende, Jahreswechsel, Schalttag, Zeitumstellung, Ferien; `demo/seed.spec.ts`), Starten, Teilen, Neu aufsetzen, Ablauf (`demo/service.spec.ts`), Trennung der Datenbanken (`db/context.spec.ts`), gesperrte `load` (`demo/blocked.spec.ts`) | Trennung, Rechte, beendete Demo | Umschalten mit zwei Tabs, Handy |
| Live-Abgleich | – | – | SSE nach Änderung | zwei Geräte |
| Migrationen | – | jede Testdatei | Start mit leerer DB | lokale App mit echten Daten |

## 5. Regeln für Tests

Diese Regeln gelten für jeden neuen und geänderten Test.

**Ablage und Namen**

- Testdatei neben dem Code: `foo.ts` → `foo.spec.ts`; für einen ganzen Bereich `<bereich>.spec.ts` im Modulordner.
- `describe` nach Thema, Testnamen **auf Deutsch als Satz, der das erwartete Verhalten beschreibt** – so liest sich der Qualitätsbericht wie eine Spezifikation:
  `it('zwei Geräte haken denselben Artikel ab: bleibt abgehakt, frühester Zeitpunkt, erste Person', …)`
- Ein Test prüft ein Verhalten. Lieber mehrere kurze Tests als einen langen.

**Daten**

- Jeder Test baut seine Daten selbst auf; Datenbank frisch pro Test (`beforeEach(() => { db = createTestDb(); })`).
- Daten über die Fachfunktionen anlegen, nicht per rohem SQL – so testen die Tests auch die Wege, die die App nimmt.
- Keine echten Personendaten; Namen wie „Anna“, „Ben“.

**Zeit**

- Nie von der aktuellen Uhrzeit abhängen. Fachfunktionen nehmen `now`/`today` als Parameter; Tests übergeben feste Werte (`new Date('2026-12-11T08:05:00Z') // 09:05 MEZ`).
- Datumsfunktionen immer mit Randfällen testen: Monatsende, Schaltjahr, Jahreswechsel und KW 53, Umstellung auf Sommer- und Winterzeit, Mitternacht in Europe/Berlin gegenüber UTC.

**Abhängigkeiten**

- Kein Netz in Tests. Externe Dienste werden über übergebene Funktionen ersetzt; `vi.mock` nur, wenn es nicht anders geht.
- Keine Snapshot-Tests für HTML; Oberflächen prüft Ebene 5.

**Aussagekraft**

- Jeder Test hat mindestens eine Erwartung (`requireAssertions` ist eingeschaltet).
- Fehlerfälle und Grenzen testen, nicht nur den Erfolgsfall: ungültige Eingaben, zu lange Texte, gelöschte Bezüge, doppeltes Senden.
- **Fehlerbehebung = erst ein Test, der den Fehler zeigt**, dann die Korrektur. Der Test bleibt als Regressionstest.

**Komponenten** (Issue #72)

- Svelte-Komponenten und `+page.svelte` enthalten **nur Darstellung und Verdrahtung**: Props und Zustand, Aufrufe von Actions, Ereignisse, Klassen und Texte im Markup. Svelte-Komponenten haben keine eigenen Tests.
- Alles, was sich ohne DOM rechnen lässt, gehört als reine Funktion nach `src/lib/<bereich>/` und bekommt dort Unit-Tests (Ebene 2): Berechnungen (Diagramm-Geometrie, Summen, Gruppierungen), Zustandsübergänge (Eingaben gegenüber Live-Daten, Auswahl, Haken), Abhängigkeiten zwischen Feldern, Formatierung von Texten und Datumsangaben, Links mit Query-Parametern.
- Faustregel: Mehr als eine Handvoll Zeilen Logik im Skript-Block, eine Verzweigung über mehrere Fälle oder Logik, die schon einmal fehleranfällig war, wird ausgelagert. Bleiben dürfen kurze Ausdrücke, die nur Daten an das Markup reichen, und Code, der den DOM oder Browser-APIs braucht (Scrollen, Fokus, `afterNavigate`).
- Gleiche Logik in mehreren Komponenten wird einmal ausgelagert statt kopiert (z. B. `eventColors`, `moveId`/`neighboursAt`). Datums-Hilfen nicht neu schreiben, sondern die vorhandenen importieren.

**Geschwindigkeit**

- Die ganze Suite soll unter 10 Sekunden bleiben. Kein `setTimeout` in Tests; Wartezeiten über übergebene Zeitpunkte lösen.

## 6. Testabdeckung

`npm run test:coverage` misst die Abdeckung (v8) und erzeugt `coverage/index.html` zum Durchklicken. Die CI bricht ab, wenn ein Mindestwert unterschritten wird (`vite.config.ts`):

| Bereich | Zeilen | Zweige | Funktionen |
| --- | ---: | ---: | ---: |
| Fachlogik `src/lib/server/**` | 85 % | 75 % | 80 % |
| Reine Logik `src/lib/{calendar,chores,meals,score,school,savings}/**` | 90 % | 80 % | – |
| Geldrechnung `src/lib/finance/**` (Issue #114) | 95 % | 90 % | – |
| Offline-Einkauf `src/lib/shopping/**` (Issue #71) | 75 % | 80 % | – |

Routen, Hooks und der Service Worker selbst (`src/routes`, `src/service-worker`) haben keinen Mindestwert; sie prüfen Smoke-Test und Oberflächenprüfung. Der Service Worker enthält nur die Anbindung an Browser-APIs, seine Entscheidungen liegen getestet in `src/lib/shopping/sw-rules.ts`.

Abdeckung ist ein Hinweis auf Lücken, kein Ziel an sich. Neue Fachlogik bringt ihre Tests mit; die Mindestwerte werden angehoben, wenn die Abdeckung dauerhaft deutlich darüber liegt, und nie gesenkt, um eine Änderung durchzubringen.

## 7. CI und Qualitätsbericht

Die CI (`.github/workflows/ci.yml`) läuft für jeden Pull Request gegen `main` und für jeden Push auf `main`.

| Job | Schritte |
| --- | --- |
| **Lint, Typen, Tests, Build** | Abhängigkeiten → Geheimnissuche → `npm audit` → Formatierung und Lint → Typprüfung → Unit- und Modultests mit Abdeckung → Produktions-Build → Smoke-Test → Qualitätsbericht |
| **Docker-Image** | Image für arm64 und amd64 bauen (ohne Push) → Zusammenfassung |
| **Image veröffentlichen** | nur auf `main` nach beiden anderen, dazu wöchentlich: Image nach ghcr.io hochladen, von dort lädt es der Pi ([Updates](betrieb.md#update)) |
| **Release** | nur auf `main` nach beiden anderen: bei neuer Version in `package.json` Tag und GitHub-Release anlegen ([Versionen und Releases](betrieb.md#versionen-und-releases)) |

Alle Prüfschritte laufen auch dann, wenn ein vorheriger fehlschlägt; rot wird der Job trotzdem. So zeigt der Bericht immer das vollständige Bild.

**Qualitätsbericht:** Am Ende jedes Laufs schreibt `scripts/ci-summary.mjs` eine Zusammenfassung auf die Übersichtsseite des Laufs (GitHub → Actions → Lauf → „Summary“):

- Ergebnis jedes Prüfschritts mit Kennzahlen (Tests, Abdeckung, Smoke-Prüfungen),
- fehlgeschlagene Tests und Smoke-Prüfungen mit Datei, Zeile und Meldung,
- Tests nach Bereich (Anzahl, Ergebnis, Dauer),
- Testabdeckung je Bereich mit Mindestwerten,
- aufklappbar: alle Smoke-Prüfungen und alle Testfälle mit Ergebnis.

Fehlgeschlagene Tests erscheinen zusätzlich als Annotation direkt am Code im Pull Request. Testergebnisse (JSON) und der HTML-Abdeckungsbericht liegen 14 Tage als Artefakt „testergebnisse“ am Lauf.

Lokal lässt sich der Bericht nachbauen:

```bash
GITHUB_ACTIONS=true npm run test:coverage && npm run build && npm run test:smoke
node scripts/ci-summary.mjs
```

## 8. Definition of Done

Eine Änderung ist fertig, wenn alle zutreffenden Punkte erfüllt sind. Diese Liste gilt für jedes künftige Feature.

**Fachlich**

- [ ] Die Anforderung aus dem Issue ist umgesetzt; Abweichungen sind mit dem Nutzer geklärt.
- [ ] Bedienung folgt den [UX-Richtlinien](ux-richtlinien.md); neue Bedienmuster sind dort ergänzt.
- [ ] Funktioniert am Handy (375 px), auf dem Tablet und – wenn betroffen – am Familiengerät und offline.

**Code**

- [ ] Fachlogik liegt in `src/lib/server/<bereich>/`, Routen bleiben dünn ([Architektur](architektur.md#3-bausteine)).
- [ ] Komponenten enthalten nur Darstellung und Verdrahtung; Berechnungen, Zustandsübergänge und Formatierung liegen als getestete reine Funktionen in `src/lib/<bereich>/` ([Abschnitt 5](#5-regeln-für-tests)).
- [ ] Schemaänderungen per `npm run db:generate`, Migration eingecheckt und mit bestehenden Daten verträglich.
- [ ] Änderungen melden sich live (`publish` + `depends`/`live`).
- [ ] Neue Bereiche bekommen Demodaten (`src/lib/server/demo/seed.ts`, geprüft in `seed.spec.ts`) und funktionieren im Demo-Modus.
- [ ] Die [Sicherheitsregeln für neue Features](sicherheit.md#7-sicherheitsregeln-für-neue-features) sind erfüllt (Zugriff, Eingaben, Browser, Daten, Abhängigkeiten).
- [ ] Die [Betriebsregeln für neue Features](betrieb.md#10-betriebsregeln-für-neue-features) sind erfüllt (Konfiguration, Migrationen, Daten unter `/data`, Hintergrundaufgaben, Logs, Überwachung).
- [ ] Keine neue Abhängigkeit ohne guten Grund; keine Geheimnisse im Code.

**Tests**

- [ ] Neue und geänderte Fachlogik hat Tests auf Ebene 2 oder 3 nach den [Regeln](#5-regeln-für-tests), inklusive Fehler- und Randfällen.
- [ ] Bei einer Fehlerbehebung: Regressionstest, der ohne die Korrektur fehlschlägt.
- [ ] Neue Seiten rendern im Smoke-Test (automatisch); neue Endpunkte oder Zugriffsregeln sind dort ergänzt.
- [ ] Sichtbare Änderungen sind im Browser geprüft (Ebene 5) und in der lokalen App abgenommen (Ebene 6).

**Doku und Abschluss**

- [ ] Hilfe in `src/lib/help/` ergänzt bzw. angepasst.
- [ ] README (Funktionen), [Architektur](architektur.md) und – bei Betriebsänderungen – [Einrichtung](setup.md) aktuell.
- [ ] Version in `package.json` erhöht, wenn sich die App ändert ([Versionen und Releases](betrieb.md#versionen-und-releases)); der Titel des Pull Requests taugt als Zeile im Release.
- [ ] `npm run lint`, `npm run check`, `npm run test:coverage` lokal grün.
- [ ] Pull Request gegen `main` mit `Closes #<issue>`; Merge erst, wenn beide CI-Jobs grün sind und der Qualitätsbericht kein ❌ zeigt.

## 9. Checklisten für typische Änderungen

**Schemaänderung**

- Migration mit `npm run db:generate` erzeugt und gelesen (keine ungewollten `DROP`).
- Bestehende Daten: Standardwerte für neue Pflichtspalten, Daten werden übernommen statt gelöscht.
- Vor dem Ausprobieren in der lokalen App ein Backup der Datenbank (`sqlite3 … ".backup …"`).

**Neue Seite oder Liste**

- UX-Richtlinien und gemeinsame Bausteine verwenden; Hilfethema anlegen (`help.spec.ts` erzwingt es).
- `load` mit `depends('live:<topic>')`, Form Actions funktionieren ohne JavaScript.
- Am Familiengerät: schreibende Aktionen fragen „Wer bist du?“.

**Neuer API-Endpunkt oder geänderte Zugriffsregel**

- Prüfung in `hooks.server.ts` bzw. im Endpunkt; Smoke-Test um den Fall ohne Anmeldung erweitern.
- Eingaben vollständig prüfen (Typ, Länge, UUID-Format).

**Offline-Einkauf oder Service Worker**

- Neue Operationen sind idempotent und haben Konfliktregeln mit Modultests (`sync.spec.ts`).
- Prüfung im Browser mit dem Produktions-Build: offline ändern, Server wieder starten, Abgleich beobachten.

**Google-Kalender**

- Google über übergebene Funktionen ersetzen; Fehlermeldungen deutsch, der Abgleich wirft nie.
- Mit dem Testkalender ausprobieren; vorhandene Testtermine nicht verändern.

**Abhängigkeits-Update (Dependabot)**

- Release Notes auf Breaking Changes lesen, Peer-Abhängigkeiten prüfen.
- CI grün inklusive Docker-Image (arm64); bei Updates von SvelteKit, Vite oder dem Service Worker zusätzlich Ebene 5.

## 10. Fehler im Betrieb

- **Erkennen:** `scripts/status.sh` (täglich per Cron), Docker-Healthcheck (`/healthz`), Kalender-Status in der App, Meldungen der Familie. Störungsbilder und Abhilfe: [Betriebskonzept](betrieb.md#7-störungen).
- **Erfassen:** jeder Fehler als GitHub-Issue mit Schritten zum Nachstellen.
- **Beheben:** Regressionstest zuerst, dann Korrektur, normaler Pull-Request-Ablauf.
- **Daten retten:** tägliches Backup mit restic ([Einrichtung](setup.md#7-backups-und-sd-karten-schutz)); die Wiederherstellung einmal im Jahr probeweise durchspielen.

## 11. Bekannte Lücken und nächste Schritte

| Lücke | Warum noch offen | Möglicher Schritt | Issue |
| --- | --- | --- | --- |
| Keine automatisierten End-to-End-Tests im Browser | Playwright brächte eine große Abhängigkeit und Browser-Downloads in die CI; Ebene 5 wird bisher per Skript erledigt | Wenn Oberflächenfehler zunehmen: Playwright für wenige Kernabläufe (Einkauf offline, Termin anlegen, Kiosk) | #70 |
| Die IndexedDB-Zugriffe in `offline-db.ts` (Outbox in Einfügereihenfolge, `outboxSettle` in einer Transaktion, Snapshot nur bei neuerem Stand, Löschen beim Abmelden, Verbindung freigeben bei `versionchange`) und die Handler des Service Workers (Cache API, `respondWith`, Zeitlimit 4 s, Weiterleitung auf die zuletzt benutzte Liste, Background Sync) sind ohne Tests. Getestet sind seit #71 Abgleich, Zustand und Auslöser (nachgebildete Outbox, gefälschtes `fetch`), die reinen Teile von `offline-db.ts` und alle Entscheidungen des Service Workers (`sw-rules.ts`) | IndexedDB und Cache API gibt es in Node nicht; ein selbst geschriebener Ersatz würde das Falsche testen | `fake-indexeddb` als Dev-Abhängigkeit (Entscheidung im PR zu #71), Handler im Rahmen von Playwright | #71, #70 |
| Svelte-Komponenten ohne Tests | Logik steckt bewusst in `.ts`-Dateien; die lohnendsten Stellen sind seit #72 ausgelagert (Kalender, Finanzdiagramme, Monatsstände, Zutaten-Auswahl, Aufgaben, Wertung) | übrige Kandidaten (Einkaufsliste mit Outbox, Anhänge, Finanzplan, Posten-Formular, Einkaufsstatistik, `BucketChart`, „Wer bist du?“ in `KioskShell`) nach der Regel in [Abschnitt 5](#5-regeln-für-tests) auslagern, wenn sie ohnehin geändert werden | #72 |
| Mindestwerte gelten je Bereich nur zusammen: Vitest rechnet einen Glob-Mindestwert über alle Dateien, eine ungetestete Datei fällt neben gut getesteten nicht auf (so war es bei `calendar/index.ts` bis #109) | Einzeln liegen noch Dateien darunter, vor allem `attachments/service.ts` (0 %, Laufzeit-Hülle mit Aufräum-Timer und Sperre), `auth/devices.ts`, `meals/validate.ts`, `db/index.ts`, `db/schema.ts` und die Zweige mehrerer `stats.ts` | diese Dateien testen oder begründet ausnehmen, dann `perFile: true` für `src/lib/server/**` in `vite.config.ts` | – |

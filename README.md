# Familienplaner

**Der Familienalltag an einem Ort – auf jedem Handy, ohne Cloud-Abo.**

Wer holt die Kinder vom Training? Ist noch Milch da? Was gibt es heute zu essen? Der Familienplaner beantwortet solche Fragen auf einen Blick: gemeinsamer Kalender mit einer Spalte pro Person, Todo- und Einkaufslisten, die sich live auf allen Handys abgleichen, ein Essensplan mit Rezeptsammlung und eine Startseite, die jedem zeigt, was heute für ihn ansteht.

Die App läuft auf einem Raspberry Pi zu Hause, die Daten bleiben in Familienhand. Sie lässt sich auf iPhone und Android wie eine normale App installieren, funktioniert im Hoch- und Querformat und beim Einkaufen sogar ohne Empfang.

## Highlights

- 📅 **Ein Kalender für alle** – der bestehende Google-Familienkalender als Monatsplaner mit einer Spalte pro Person; Termine direkt in der App anlegen, ändern und löschen.
- 🛒 **Einkaufen wie im Laden** – Listen in Ladenreihenfolge, Stammartikel melden sich von selbst, wenn sie wieder fällig sind, und im Funkloch geht nichts verloren.
- 🍝 **Essensplan mit Rezepten** – die nächsten 14 Tage planen, per Zufall füllen oder Gerichte per Finger verschieben; die Zutaten landen mit einem Klick auf der Einkaufsliste.
- ✅ **Todos mit Zuständigkeit** – wer was bis wann erledigt, inklusive „Meine Todos“ und Fälligkeiten.
- ⚡ **Live auf allen Geräten** – was einer abhakt, sehen alle anderen sofort, ohne Neuladen.
- 👨‍👩‍👧‍👦 **Für jedes Familienmitglied** – eigener Login mit PIN, eigene Farbe und Kürzel, eigene Darstellung (hell, dunkel oder wie das Gerät).
- 🏠 **Privat und kostenlos im Betrieb** – läuft auf dem eigenen Raspberry Pi, erreichbar nur im Heimnetz und über Tailscale, keine laufenden Kosten.

## So sieht es aus

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/start.jpg" width="210" alt="Startseite „Mein Tag“ mit Terminen und Todos"><br><sub>Mein Tag</sub></td>
    <td align="center"><img src="docs/screenshots/kalender-monat.jpg" width="210" alt="Kalender in der Monatsansicht"><br><sub>Kalender – Monat</sub></td>
    <td align="center"><img src="docs/screenshots/einkauf.jpg" width="210" alt="Einkaufsliste mit Vorschlägen"><br><sub>Einkauf</sub></td>
    <td align="center"><img src="docs/screenshots/todos.jpg" width="210" alt="Todos mit Zuständigen und Fälligkeiten"><br><sub>Todos</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/termin-neu.jpg" width="210" alt="Formular „Neuer Termin“"><br><sub>Termin anlegen</sub></td>
    <td align="center"><img src="docs/screenshots/einkauf-statistik.jpg" width="210" alt="Einkaufsstatistik"><br><sub>Einkaufsstatistik</sub></td>
    <td align="center"><img src="docs/screenshots/dunkel.jpg" width="210" alt="Kalender im Dunkelmodus"><br><sub>Dunkelmodus</sub></td>
    <td align="center"><img src="docs/screenshots/querformat.jpg" width="210" alt="Kalender im Querformat auf dem Handy"><br><sub>Querformat</sub></td>
  </tr>
</table>

<p align="center"><img src="docs/screenshots/kalender-plan.jpg" width="900" alt="Familienkalender als Plan mit einer Spalte pro Person"><br><sub>Der Familienkalender als Plan: eine Spalte pro Person, Termine für alle als durchgehendes Band, mehrtägige Termine als Balken</sub></p>

<sub>Alle Bilder zeigen eine erfundene Demo-Familie.</sub>

## Funktionen im Detail

### Startseite „Mein Tag“

Nach dem Öffnen sieht jede Person sofort, was für sie ansteht:

- **Meine Termine** für heute und die nächsten 7 Tage, dazu die Termine der ganzen Familie für heute.
- **Meine Todos**, die überfällig oder bald fällig sind – direkt auf der Startseite abhakbar.
- **Essen** heute und morgen.
- **Einkaufslisten** mit der Zahl offener Artikel und fälliger Vorschläge.

### Familienkalender

Der bestehende Google-Familienkalender bleibt die gemeinsame Quelle – die App macht ihn für die ganze Familie übersichtlich.

- **Drei Ansichten:**
  - **Plan** – Tage als Zeilen, eine Spalte pro Person plus „Familie“. Mehrtägige Termine wie Urlaub oder Klassenfahrt laufen als Balken über die Tage, Termine für alle als durchgehendes Band über die Zeile. Ganz rechts steht, was es an dem Tag zu essen gibt.
  - **Monat** – das klassische Wochenraster Mo–So mit Kalenderwochen, Termine farbig nach Person, mehrtägige Termine als durchgehende Balken.
  - **Liste** – alle Termine Tag für Tag untereinander, ideal fürs Handy.
- **Termine anlegen, bearbeiten und löschen** direkt in der App: Titel, Personen, ganztägig oder mit Uhrzeit, Ort, Notiz und Wiederholung (täglich, wöchentlich, alle 2 Wochen, monatlich, jährlich – endlos, bis zu einem Datum oder für n Termine). Bei Serien wahlweise nur dieser Termin oder die ganze Serie. Ein Tipp auf einen freien Tag oder eine Personenspalte füllt Datum und Person schon vor.
- **Personen automatisch zuordnen:** Ein Kürzel vor dem Titel (`PG+CG: Zahnarzt` oder `[Anna, Ben] Kino`) oder eine Einladung per Google-E-Mail legt fest, in welcher Spalte ein Termin erscheint. So funktioniert es auch für Termine, die am Handy direkt in Google Kalender eingetragen werden.
- **Immer aktuell:** Abgleich mit Google alle 5 Minuten und beim Öffnen, auf Knopfdruck sofort; neue Termine erscheinen ohne Neuladen auf allen Geräten.
- **Schöne Details:** zu jedem Monat eine eigene saisonale Illustration – von der Schneelandschaft im Januar über den Badesee im Juli bis zum Lichterbaum im Dezember –, Wochenenden und Feiertage (Baden-Württemberg) markiert, heute hervorgehoben.

### Todos

- Beliebig viele Listen, z. B. „Haushalt“, „Schule“, „Urlaub planen“.
- Zuständige Personen, Fälligkeitsdatum und Notiz pro Todo; „heute“ und „überfällig“ sind auf einen Blick erkennbar.
- **Meine Todos** sammelt alles, wofür man selbst zuständig ist – über alle Listen hinweg.
- Abhaken mit einem Tipp, Live-Abgleich zwischen allen Handys.

### Einkauf

- **Mehrere Listen**, z. B. eine pro Geschäft, sortiert in der Reihenfolge, in der man durch den Laden geht – ganz ohne Kategorien-Verwaltung. Artikel lassen sich direkt in der Liste an die richtige Stelle ziehen, umbenennen, in der Menge ändern und löschen.
- **Mengen werden erkannt**: „2 l Milch“ wird zu Artikel „Milch“ mit Menge „2 l“.
- **Stammartikel mit Kaufintervall**: Milch alle 5 Tage, Kaffee alle 3 Wochen – fällige Artikel erscheinen rechtzeitig als Vorschlag oben auf der Liste ihres Stammgeschäfts und sind mit einem Tipp übernommen.
- **Gemeinsam einkaufen**: Was einer abhakt, verschwindet sofort bei allen anderen.
- **Offline im Laden**: Listen öffnen, abhaken und ergänzen funktioniert auch ohne Empfang. Sobald das Handy wieder Netz hat, gleicht die App alles automatisch ab – auch wenn zwei Personen gleichzeitig unterwegs waren.
- **Startseite auch offline**: Ohne Verbindung zeigt die Startseite den zuletzt geladenen Stand („Offline – Stand von …“), von dort geht es in jede Einkaufsliste. Was nur online geht, ist auf der Startseite und im Menü ausgegraut; Seiten, die nur online gehen, sagen das und führen zurück zur Startseite.
- **Einkaufsstatistik**: die am häufigsten gekauften Artikel mit durchschnittlichem Kaufabstand, Einkäufe pro Woche und Monat, Aufteilung nach Geschäft und Person; optional der ausgegebene Betrag je Einkauf mit Ausgaben pro Monat und je Geschäft.

### Essensplan und Rezepte

- **Rezeptsammlung** mit Titel, Link zur Website, Zutaten und Zubereitung. Zutaten werden einfach Zeile für Zeile eingetippt oder eingefügt („500 g Hackfleisch“, „2 Zwiebeln, gewürfelt“) – Menge und Einheit erkennt die App selbst.
- **Tags** wie „vegetarisch“ oder „schnell“: beim Tippen werden vorhandene Tags vorgeschlagen, neue entstehen einfach durch Eingeben.
- **Suche** über Titel, Zutaten und Tags, dazu ein Filter nach Tags.
- **14-Tage-Plan** mit einem Gericht pro Tag – ein Rezept oder einfach „Reste“ oder „Essen gehen“. Gerichte lassen sich mit Maus oder Finger auf einen anderen Tag ziehen; die Gerichte dazwischen rücken um einen Tag weiter.
- **Zufall**: ein Würfel pro Tag oder „Freie Tage füllen“, auf Wunsch nur mit bestimmten Tags. Gerichte, die gerade erst dran waren oder „nicht wieder“ bekommen haben, bleiben außen vor.
- **Bewertung** je Person: gern wieder, geht so oder nicht wieder – am Tag danach fragt der Plan nach.
- **Zutaten mit einem Klick auf die Einkaufslisten**: alle Zutaten eines wählbaren Zeitraums, gleiche Artikel zusammengezählt („Hackfleisch 900 g“) und jede gleich auf die Liste ihres Geschäfts – die App merkt sich, wo was gekauft wird. Was schon auf der Liste steht oder meist im Vorrat ist, ist nicht vorausgewählt.

### Wochenaufgaben

- **Haushaltsaufgaben** wie Müll, Bad oder Spülmaschine – täglich, wöchentlich, alle 2 Wochen oder monatlich.
- **Pro Aufgabe einstellbar, wer sie macht**: *reihum* (Personen und Reihenfolge wählen, Wechsel jeden Tag, jede Woche, alle 2 Wochen oder jeden Monat, „wer ist jetzt dran“ festlegen), *fest* für eine oder mehrere Personen oder *offen* – wer Zeit hat, übernimmt.
- **Wochenansicht** mit Blättern und Filter „Meine“; tägliche Aufgaben zeigen alle sieben Tage auf einen Blick zum Abhaken. Reihenfolge per Ziehen am Griff (oder Pfeiltasten) – die anderen Aufgaben rücken nach.
- **Übernehmen und tauschen**: jedes einzelne Mal kann jemand anderes übernehmen, ohne die Reihenfolge durcheinanderzubringen.
- Auf der Startseite stehen die eigenen offenen Aufgaben zum Abhaken, dazu ein Hinweis auf Aufgaben, die noch niemand übernommen hat.

### Für die ganze Familie

- **Eigener Login pro Person** – auch für Kinder – mit Personenauswahl und PIN; nach mehreren Fehlversuchen wird kurz gesperrt.
- **Personenverwaltung** für Admins: Name, Kürzel, Farbe und optional die Google-E-Mail für die Kalender-Zuordnung.
- **Darstellung pro Person**: hell, dunkel oder wie das Gerät – gespeichert im Konto und damit auf allen Geräten gleich.
- **Familiengerät im Kioskmodus**: ein Tablet in der Küche zeigt den Tag der ganzen Familie in drei Spalten – Termine, Aufgaben und fällige Todos mit Zuständigen, Essen, Einkauf. Menü nur als Symbole am unteren Rand, der ganze Platz für den Inhalt. Niemand ist angemeldet: Wer etwas abhakt oder übernimmt, tippt kurz auf sein Bild. Einstellungen sind auf dem Gerät gesperrt.

### Als App auf dem Handy

- **Installierbar** auf iPhone und Android (PWA) – mit eigenem Symbol auf dem Startbildschirm, ohne App Store.
- **Für jedes Format gemacht**: Tab-Leiste auf dem Handy, Seitenleiste auf Tablet und Desktop, kompakte Ansicht im Querformat – praktisch für den Kalender. Große Bildschirme nutzen den Platz: Startseite in mehreren Spalten, Listen mit Seitenleiste, Essensplan als Wochenraster.
- **Schnell und sparsam**: kleine Seiten, Bilder und Daten werden zwischengespeichert, die Kernfunktionen laufen auch ohne JavaScript.

### Privat und sicher

- Läuft auf dem eigenen Raspberry Pi im Docker-Container – keine Cloud, kein Abo, keine Werbung.
- Nicht öffentlich im Internet: erreichbar nur im Heimnetz und unterwegs über Tailscale oder WireGuard, immer per HTTPS.
- PINs und Sitzungen werden nur gehasht gespeichert; beim Abmelden werden offline gespeicherte Daten vom Gerät gelöscht.

## Was als Nächstes kommt

| Modul | Was es können wird | Stand |
| --- | --- | --- |
| **KI-Essensvorschläge** | Wochenplan aus bewährten Lieblingsgerichten, neue Ideen auf Knopfdruck, lernt aus den Bewertungen (Claude API) | Phase 6 |
| **E-Ink-Wanddisplay** | Stromsparende Anzeige von Kalender, Essensplan und Aufgaben an der Wand | zurückgestellt |

Fertig sind bisher Phase 0 (Grundlage, Logins, PWA), 1a (Todos und Einkauf), 1b (Offline-Einkauf), 2 (Familienkalender), 3 (Essensplan) und 4 (Wochenaufgaben) – Details im [Umsetzungsplan](docs/umsetzungsplan.md).

## Dokumentation

- **[Umsetzungsplan](docs/umsetzungsplan.md)** – Entwicklung: Architektur, Datenmodell, Technologie-Entscheidungen, Phasen und Arbeitsweise mit Claude Code.
- **[Architektur](docs/architektur.md)** – Aufbau des Codes: Bausteine, Datenmodell, Live-Abgleich, Kalender-Anbindung, Offline-Einkauf, Sicherheit und Betrieb.
- **[Qualität und Tests](docs/qualitaet.md)** – Qualitätsziele, Testkonzept, Regeln für Tests und Definition of Done.
- **[Einrichtung](docs/setup.md)** – Betrieb: Schritt für Schritt vom Raspberry Pi über Tailscale bis zur installierten App auf den Handys, inklusive Backups und Sicherheit.
- **[CLAUDE.md](CLAUDE.md)** – Konventionen und Befehle für die Arbeit am Code.

## Technik

- [SvelteKit](https://svelte.dev/docs/kit) 3 mit Svelte 5 und TypeScript, Tailwind CSS 4
- SQLite mit [Drizzle ORM](https://orm.drizzle.team) und `better-sqlite3`; Migrationen werden beim Start angewendet
- Node.js 24 LTS, Docker-Image für `linux/arm64` (Raspberry Pi 5) und `linux/amd64`
- Zugriff nur aus dem eigenen Netz: über [Tailscale](https://tailscale.com) (`tailscale serve`) oder im Heimnetz bzw. per WireGuard über einen optionalen Caddy-Proxy – beides unter derselben HTTPS-Adresse; die App selbst lauscht nur auf `127.0.0.1:3000`
- Live-Abgleich per Server-Sent Events, Offline-Einkauf mit Service Worker und IndexedDB
- Google Calendar API über einen Service-Account (JWT mit `node:crypto`, REST per `fetch` – ohne zusätzliche Bibliothek); Termine werden in SQLite zwischengespeichert und inkrementell abgeglichen

```mermaid
flowchart LR
    phones["Handys, Browser<br/>(PWA)"] -- "HTTPS über Tailscale" --> serve["tailscale serve"]
    phones -- "HTTPS im Heimnetz / WireGuard<br/>(Pi-hole löst den Namen auf)" --> caddy
    subgraph pi["Raspberry Pi 5 · Docker"]
        caddy["Caddy (optional)"] --> app
        app["Familienplaner<br/>SvelteKit"] --> db[("SQLite")]
    end
    serve --> app
    app <-- "Service-Account" --> google["Google Kalender"]
    app -. "ab Phase 6" .-> claude["Claude API"]
```

## Schnellstart

### Lokal entwickeln

```bash
# Node.js 24 LTS wird benötigt (siehe .nvmrc), z. B. per Homebrew:
#   brew install node@24 && export PATH=/opt/homebrew/opt/node@24/bin:$PATH
npm install
cp .env.example .env
npm run dev
```

Die App läuft dann unter http://localhost:5173. Beim ersten Aufruf führt `/einrichtung` durch die Anlage der ersten Person, die automatisch Admin wird.

Wichtige Befehle:

| Befehl | Zweck |
| --- | --- |
| `npm run dev` | Entwicklungsserver |
| `npm run check` | Typprüfung (inkl. Service Worker) |
| `npm run lint` / `npm run format` | Formatierung und ESLint prüfen / anwenden |
| `npm test` | Unit-Tests (Vitest) |
| `npm run test:coverage` | Tests mit Testabdeckung (wie in der CI) |
| `npm run test:smoke` | Smoke-Test gegen den Produktions-Build |
| `npm run db:generate` | Migration aus dem Schema erzeugen |
| `npm run build` | Produktions-Build |

### Lokal im Docker-Container ausprobieren

```bash
mkdir -p data
docker build -t familienplaner:latest .
docker run -d --name familienplaner-local -p 127.0.0.1:3000:3000 \
  -e ORIGIN=http://localhost:3000 -v "$PWD/data:/data" familienplaner:latest
```

Danach http://localhost:3000 öffnen (am besten in Chrome; das Sitzungs-Cookie ist als `secure` markiert).

### Auf dem Raspberry Pi betreiben

Siehe [docs/setup.md](docs/setup.md). Kurzfassung:

```bash
git clone github-familienplaner:pgottinger/familienplaner.git && cd familienplaner
cp .env.example .env && nano .env          # ORIGIN auf die Tailscale-Adresse setzen
mkdir -p data && sudo chown 1000:1000 data
docker compose up -d --build
sudo tailscale serve --bg 3000
```

Updates einspielen: `git pull && docker compose up -d --build` – neue Migrationen laufen beim Start automatisch. Für den Zugriff im Heimnetz ohne Tailscale siehe [Schritt 5a](docs/setup.md#5a-zugriff-im-heimnetz-ohne-tailscale-optional).

## Projektstruktur

```text
src/
├── env.ts                    Umgebungsvariablen (defineEnvVars)
├── hooks.server.ts           Sitzung prüfen, Person in locals setzen
├── lib/
│   ├── calendar/             Kalender-Logik: Raster, Monatsansicht, Feiertage, Formate
│   ├── components/           Gemeinsame UI-Komponenten
│   ├── live.svelte.ts        Live-Aktualisierung (Server-Sent Events)
│   ├── shopping/             Offline-Einkauf: IndexedDB, Warteschlange, Abgleich
│   └── server/
│       ├── auth/             PIN, Sitzungen, Sperre, Personen
│       ├── db/               Drizzle-Schema und Datenbankanbindung
│       ├── calendar/         Google-Kalender: Abgleich, Zuordnung, Anlegen/Bearbeiten
│       ├── todos/            Todo-Listen
│       ├── shopping/         Einkaufslisten, Stammartikel, Abgleich, Statistik
│       └── events.ts         Ereignis-Bus für den Live-Abgleich
├── routes/
│   ├── (app)/                Geschützte Seiten (Start, Kalender, Todos, Einkauf, Einstellungen …)
│   ├── api/                  Live-Ereignisse, Offline-Abgleich
│   ├── einrichtung/          Ersteinrichtung
│   ├── login/ logout/        Anmeldung
│   └── healthz/              Healthcheck für Docker
└── service-worker/           PWA-Service-Worker
drizzle/                      Migrationen (eingecheckt)
caddy/ scripts/               Optionaler Heimnetz-Zugang (Caddyfile, Zertifikat-Skript)
docs/                         Umsetzungsplan, Einrichtung und Screenshots
```

## Sicherheit

Die App ist nicht öffentlich im Internet erreichbar, sondern nur im eigenen Tailnet und – optional – im Heimnetz. Zusätzlich hat jede Person einen eigenen Login; PINs und Sitzungs-Tokens werden nur gehasht gespeichert, alle Schreibzugriffe und Schnittstellen verlangen eine Anmeldung. Beim Abmelden werden offline gespeicherte Daten auf dem Gerät gelöscht. Hinweise zu Tailscale-Zugriffsregeln, Backups und Geheimnissen stehen in [docs/setup.md](docs/setup.md#sicherheit).

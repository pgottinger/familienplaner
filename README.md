# Familienplaner

Eine Web-App, die den Alltag einer Familie an einem Ort bündelt: gemeinsamer Kalender, Todo- und Einkaufslisten, Wochen-Essensplan und die Verteilung der Hausaufgaben. Sie läuft auf einem Raspberry Pi zu Hause, ist im Heimnetz und über Tailscale (oder WireGuard) auch unterwegs erreichbar und lässt sich auf jedem Handy wie eine App installieren – die Einkaufsliste funktioniert auch ohne Empfang.

## Funktionen

| Modul | Was es kann | Stand |
| --- | --- | --- |
| **Anmeldung & Personen** | Eigener Login pro Familienmitglied (PIN), Personenverwaltung für Admins, Farbe und Kürzel pro Person | ✅ Phase 0 |
| **App & PWA** | Handy-Ansicht mit Tab-Leiste, Desktop mit Seitenleiste, Hell-/Dunkelmodus, installierbar auf iPhone und Android | ✅ Phase 0 |
| **Startseite „Mein Tag“** | Eigene überfällige und bald fällige Todos (direkt abhakbar), Einkaufslisten mit offenen Artikeln und Vorschlägen | ✅ |
| **Todos** | Mehrere Listen, Zuständige, Fälligkeit („heute“, „überfällig“), „Meine Todos“, Live-Abgleich zwischen Handys | ✅ Phase 1a |
| **Einkauf** | Mehrere Listen (z. B. pro Geschäft), Reihenfolge wie im Laden, Mengen-Erkennung, Stammartikel mit Kaufintervall, Stammgeschäft und Vorschlägen mit Vorlauf, Live-Abgleich | ✅ Phase 1a |
| **Einkauf offline** | Einkaufslisten starten ohne Netz, Abhaken und Hinzufügen im Funkloch, automatischer Abgleich bei Netzrückkehr | ✅ Phase 1b |
| **Einkaufsstatistik** | Am meisten gekaufte Artikel mit durchschnittlichem Kaufabstand, Einkäufe pro Woche/Monat, Aufteilung nach Geschäft und Person; Grundlage ist die Kaufhistorie | ✅ |
| **Familienkalender** | Monatsplaner mit Tagen als Zeilen und Personen als Spalten, Monats- und Listenansicht, liest den bestehenden Google-Familienkalender, neue Termine (mit Personen und Wiederholung) direkt in der App anlegen; bearbeiten weiter in Google Kalender, „Meine Termine“ auf der Startseite | ✅ Phase 2 |
| **Wochen-Essensplan** | Mittag und Abend pro Tag, Gerichte mit Zutaten, Zutaten als Vorschlag für die Einkaufsliste | Phase 3 |
| **Wochenaufgaben** | Hausaufgaben mit Rotation über die Personen, Wochenansicht, erledigt markieren | Phase 4 |
| **E-Ink-Wanddisplay** | Stromsparende Anzeige von Kalender, Essensplan und Aufgaben | zurückgestellt |
| **KI-Essensvorschläge** | Wochenplan aus bewährten Gerichten, Button für neue Vorschläge, lernt aus Bewertungen (Claude API) | Phase 6 |

## Dokumentation

- **[Umsetzungsplan](docs/umsetzungsplan.md)** – Entwicklung: Architektur, Datenmodell, Technologie-Entscheidungen, Phasen und Arbeitsweise mit Claude Code.
- **[Einrichtung](docs/setup.md)** – Betrieb: Schritt für Schritt vom Raspberry Pi über Tailscale bis zur installierten App auf den Handys, inklusive Backups und Sicherheit.
- **[CLAUDE.md](CLAUDE.md)** – Konventionen und Befehle für die Arbeit am Code.

## Technik

- [SvelteKit](https://svelte.dev/docs/kit) 3 mit Svelte 5 und TypeScript, Tailwind CSS 4
- SQLite mit [Drizzle ORM](https://orm.drizzle.team) und `better-sqlite3`; Migrationen werden beim Start angewendet
- Node.js 24 LTS, Docker-Image für `linux/arm64` (Raspberry Pi 5) und `linux/amd64`
- Zugriff nur aus dem eigenen Netz: über [Tailscale](https://tailscale.com) (`tailscale serve`) oder im Heimnetz bzw. per WireGuard über einen optionalen Caddy-Proxy – beides unter derselben HTTPS-Adresse; die App selbst lauscht nur auf `127.0.0.1:3000`
- Live-Abgleich per Server-Sent Events, Offline-Einkauf mit Service Worker und IndexedDB

```mermaid
flowchart LR
    phones["Handys, Browser<br/>(PWA)"] -- "HTTPS über Tailscale" --> serve["tailscale serve"]
    phones -- "HTTPS im Heimnetz / WireGuard<br/>(Pi-hole löst den Namen auf)" --> caddy
    subgraph pi["Raspberry Pi 5 · Docker"]
        caddy["Caddy (optional)"] --> app
        app["Familienplaner<br/>SvelteKit"] --> db[("SQLite")]
    end
    serve --> app
    app -. "ab Phase 2" .-> google["Google Kalender"]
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
│   ├── components/           Gemeinsame UI-Komponenten
│   ├── live.svelte.ts        Live-Aktualisierung (Server-Sent Events)
│   ├── shopping/             Offline-Einkauf: IndexedDB, Warteschlange, Abgleich
│   └── server/
│       ├── auth/             PIN, Sitzungen, Sperre, Personen
│       ├── db/               Drizzle-Schema und Datenbankanbindung
│       ├── todos/            Todo-Listen
│       ├── shopping/         Einkaufslisten, Stammartikel, Abgleich, Statistik
│       └── events.ts         Ereignis-Bus für den Live-Abgleich
├── routes/
│   ├── (app)/                Geschützte Seiten (Start, Todos, Einkauf, Einstellungen …)
│   ├── api/                  Live-Ereignisse, Offline-Abgleich
│   ├── einrichtung/          Ersteinrichtung
│   ├── login/ logout/        Anmeldung
│   └── healthz/              Healthcheck für Docker
└── service-worker/           PWA-Service-Worker
drizzle/                      Migrationen (eingecheckt)
caddy/ scripts/               Optionaler Heimnetz-Zugang (Caddyfile, Zertifikat-Skript)
docs/                         Umsetzungsplan und Einrichtung
```

## Sicherheit

Die App ist nicht öffentlich im Internet erreichbar, sondern nur im eigenen Tailnet und – optional – im Heimnetz. Zusätzlich hat jede Person einen eigenen Login; PINs und Sitzungs-Tokens werden nur gehasht gespeichert, alle Schreibzugriffe und Schnittstellen verlangen eine Anmeldung. Beim Abmelden werden offline gespeicherte Daten auf dem Gerät gelöscht. Hinweise zu Tailscale-Zugriffsregeln, Backups und Geheimnissen stehen in [docs/setup.md](docs/setup.md#sicherheit).

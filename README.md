# Familienplaner

Eine Web-App, die den Alltag einer Familie an einem Ort bündelt: gemeinsamer Kalender, Todo- und Einkaufslisten, Wochen-Essensplan und die Verteilung der Hausaufgaben. Sie läuft auf einem Raspberry Pi zu Hause, ist über Tailscale auch unterwegs erreichbar und lässt sich auf jedem Handy wie eine App installieren.

## Funktionen

| Modul | Was es kann | Stand |
| --- | --- | --- |
| **Anmeldung & Personen** | Eigener Login pro Familienmitglied (PIN), Personenverwaltung für Admins, Farbe und Kürzel pro Person | ✅ Phase 0 |
| **App & PWA** | Handy-Ansicht mit Tab-Leiste, Desktop mit Seitenleiste, Hell-/Dunkelmodus, installierbar auf iPhone und Android | ✅ Phase 0 |
| **Todos** | Mehrere Listen, Zuständige, Fälligkeit, „Meine Todos“, Live-Abgleich zwischen Handys | Phase 1a |
| **Einkauf** | Listen in Ladenreihenfolge, Stammartikel mit Kaufintervall und Vorschlägen, Live-Abgleich; offline nutzbar ab Phase 1b | Phase 1a/1b |
| **Familienkalender** | Monatsplaner mit Tagen als Zeilen und Personen als Spalten, angebunden an den bestehenden Google-Familienkalender | Phase 2 |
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
- Zugriff von außen nur über [Tailscale](https://tailscale.com) mit HTTPS (`tailscale serve`); die App lauscht nur auf `127.0.0.1:3000`

```mermaid
flowchart LR
    phones["Handys, Browser<br/>(PWA)"] -- "HTTPS über Tailscale" --> app
    subgraph pi["Raspberry Pi 5 · Docker"]
        app["Familienplaner<br/>SvelteKit"] --> db[("SQLite")]
    end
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

## Projektstruktur

```text
src/
├── env.ts                    Umgebungsvariablen (defineEnvVars)
├── hooks.server.ts           Sitzung prüfen, Person in locals setzen
├── lib/
│   ├── components/           Gemeinsame UI-Komponenten
│   └── server/
│       ├── auth/             PIN, Sitzungen, Sperre, Personen
│       └── db/               Drizzle-Schema und Datenbankanbindung
├── routes/
│   ├── (app)/                Geschützte Seiten (Start, Module, Einstellungen)
│   ├── einrichtung/          Ersteinrichtung
│   ├── login/ logout/        Anmeldung
│   └── healthz/              Healthcheck für Docker
└── service-worker/           PWA-Service-Worker
drizzle/                      Migrationen (eingecheckt)
docs/                         Umsetzungsplan und Einrichtung
```

## Sicherheit

Die App ist nicht öffentlich im Internet erreichbar, sondern nur im eigenen Tailnet. Zusätzlich hat jede Person einen eigenen Login; PINs und Sitzungs-Tokens werden nur gehasht gespeichert. Hinweise zu Tailscale-Zugriffsregeln, Backups und Geheimnissen stehen in [docs/setup.md](docs/setup.md#sicherheit).

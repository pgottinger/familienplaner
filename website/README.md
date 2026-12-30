# Website des Familienplaners

Werbeseite für die App (Issue #164): eine statische Seite aus `index.html`, `style.css` und `script.js` ohne Build und ohne fremde Quellen (keine Webfonts, kein CDN). Zum Ansehen `index.html` im Browser öffnen.

**Online:** https://pgottinger.github.io/familienplaner/ – der Workflow `.github/workflows/pages.yml` veröffentlicht den Ordner (ohne diese README) bei jeder Änderung an `website/` auf `main` auf GitHub Pages; von Hand unter Actions → „Website“ → „Run workflow“.

## Inhalt

- `img/*.jpg` – Screenshots der App mit der erfundenen Demo-Familie Anna, Ben, Tom und Mia (Handy 390 × 844, Tablet 1180 × 820, Desktop 1440 × 900, Geldfluss 1840 × 1150).
- `img/monate/` – die zwölf Monatsbilder des Kalenders (Kopie aus `static/monatsbilder/`). Beide Ordner schreibt `npm run monatsbilder` (`scripts/monatsbilder/`); einzelne Monate mit `npm run monatsbilder -- 03 12`. SVGs nicht von Hand ändern.
- `img/icon.svg`, `img/apple-touch-icon.png` – App-Symbol (Kopie aus `static/`).

## Screenshots neu aufnehmen

Nach sichtbaren Änderungen an der App:

```bash
npm run build
npm run website:screenshots          # alle Bilder
ONLY=einkauf npm run website:screenshots   # nur Bilder, deren Name „einkauf“ enthält
```

Das Skript `scripts/demo/screenshots.mjs`

1. legt mit `scripts/demo/fixture.mjs` eine neue Demo-Datenbank in einem temporären Ordner an (nie die echte Datenbank),
2. startet den Produktions-Build mit fester Uhr (Dienstag, 16.03.2027, 7:40 Uhr) und einer Google-Kalender-Attrappe (`scripts/demo/clock.mjs`, Termine aus `src/lib/server/demo/events.ts`) – es geht nichts ins Netz,
3. meldet Anna an, gibt die Finanzen frei und fotografiert jede Seite im headless Chrome per DevTools-Protokoll (ohne zusätzliche Abhängigkeit).

Einstellbar über `DEMO_NOW`, `DEMO_PORT` (Standard 3464), `DEMO_CDP_PORT` (Standard 9531) und `CHROME`. Welche Seiten in welcher Größe aufgenommen werden, steht in `shots()` im Skript; neue Bilder dort ergänzen und in `index.html` einbinden.

Die Beispieldaten sind dieselben wie im Demo-Modus der App (`src/lib/server/demo/seed.ts`); was dort geändert wird, erscheint auch auf den Bildern.

Die Demo-Datenbank lässt sich auch allein anlegen, z. B. um die App mit Beispieldaten auszuprobieren:

```bash
DEMO_NOW=2027-03-16T06:40:00Z node --import ./scripts/demo/clock.mjs scripts/demo/fixture.mjs /tmp/demo.db
```

Anmelden: Anna oder Ben mit PIN 1234 (Eltern, Anna ist Admin), Tom oder Mia mit PIN 5678.

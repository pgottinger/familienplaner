# Familienplaner – Umsetzungsplan

Stand: 12.12.2026

Einrichtungsschritte (Tailscale, Google, Backups usw.): siehe [setup.md](setup.md).

Empfehlung in einem Satz: eine TypeScript-Web-App (SvelteKit + SQLite) im Docker-Container auf dem Raspberry Pi, von außen erreichbar über Tailscale, mit KI-gestützten Essensvorschlägen und später einem E-Ink-Wanddisplay – gebaut in sieben Phasen, beginnend mit Listen ohne externe Abhängigkeiten.

## Überblick & Funktionsumfang

| Modul | Kern-Funktionen | Datenquelle |
| --- | --- | --- |
| Familienkalender | Monatsplaner: Zeilen = Tage, Spalten = Personen (3, später 4) + Familie; Termine für eine oder mehrere Personen; Monats- und Listenansicht; **Termine in der App anlegen, bearbeiten und löschen** | Bestehender Google Kalender (API, Service-Account mit Schreibrecht für Termine) |
| Todos | Eigener Bereich: mehrere Listen, Zuständige, Fälligkeitsdatum, abhaken, „Meine Todos“ | Eigene Datenbank |
| Einkauf | Eigener Bereich: mehrere Listen (z. B. Supermarkt, Drogerie), Reihenfolge wie im Laden (keine Kategorien), Stammartikel mit einem Tipp hinzufügen, Echtzeit-Abgleich beim Einkaufen | Eigene Datenbank |
| Essen | Rezeptverwaltung (Titel, Link, Zutaten, Zubereitung, Tags, Suche); Essensplan für die nächsten 14 Tage mit einem Gericht pro Tag, Zufallsauswahl und Verschieben per Ziehen; Zutaten als Vorschlag in die Einkaufsliste; später KI-Vorschläge, die aus Gewohnheiten lernen und Neues einstreuen | Eigene Datenbank |
| Wochenaufgaben | Aufgaben (Müll, Bad, Spülmaschine …) täglich bis monatlich; pro Aufgabe reihum (Personen, Reihenfolge, Wechselrhythmus), fest oder offen zum Übernehmen; Wochenansicht, erledigt markieren | Eigene Datenbank |
| Wanddisplay | Stromsparende Nur-Lese-Ansicht von Kalender, Essensplan und Aufgaben | Render-Endpunkt der App |

Nicht-funktionale Ziele: auf dem Handy nutzbar (installierbare PWA), mehrere Geräte gleichzeitig, Daten bleiben in Familienhand, Betrieb ohne laufende Kosten oder mit wenigen Euro pro Monat.

## Hosting

Der Raspberry Pi reicht aus und ist auch von außen erreichbar – ohne Port-Freigabe am Router. Die Annahme „Pi = nur im Heimnetz“ stimmt nicht, wenn ein VPN- oder Tunnel-Dienst davorgeschaltet wird.

### Option A: Raspberry Pi zu Hause (gewählt)

| Zugriff von außen | So funktioniert es | Vorteile | Nachteile |
| --- | --- | --- | --- |
| **Tailscale** (gewählt) | Privates VPN; jedes Familienhandy bekommt die Tailscale-App, die App ist unter `https://<pi-name>.<tailnet>.ts.net` erreichbar | Kostenlos für Privatnutzer, nicht öffentlich im Internet, automatisches HTTPS | App auf jedem Gerät nötig; Gäste (Oma, Babysitter) brauchen eine Einladung |
| **Cloudflare Tunnel** + Cloudflare Access | Ausgehender Tunnel vom Pi, eigene Domain (z. B. `familie.example.de`), Login per E-Mail-Code | Funktioniert in jedem Browser ohne App, kostenlos (Domain ca. 10 €/Jahr) | Öffentlich erreichbar, Datenverkehr läuft über Cloudflare |
| DynDNS + Port-Freigabe | Router leitet 443 auf den Pi | Keine Drittanbieter | Angriffsfläche, bei DS-Lite/CGNAT oft unmöglich – nicht empfohlen |

Vorhanden ist ein Raspberry Pi 5 mit SD-Karte, auf dem bereits einige Anwendungen laufen. Der Familienplaner läuft dort als eigener Docker-Container mit eigenem Port und beeinflusst die bestehenden Dienste nicht.

Belegte Ports auf dem Pi: 53 (Pi-hole), 80 (entry-page), 7070 (evcc), 8000 und 9443 (Portainer), 8080 (Pi-hole-Weboberfläche); Home Assistant läuft im Host-Netzwerk (8123). Port 3000 ist frei (geprüft mit `ss -tlnp`). Der Familienplaner bekommt **Port 3000, nur an `127.0.0.1` gebunden** (`127.0.0.1:3000:3000` in Compose); `tailscale serve` leitet HTTPS aus dem Tailnet dorthin weiter. Auf dem Pi `tailscale up --accept-dns=false` verwenden, damit Tailscale die DNS-Einstellungen des Pi-hole-Hosts nicht überschreibt. Deployment wahlweise per `docker compose` oder als Stack in Portainer.

Die SD-Karte reicht für den Start; mittelfristig empfohlen ist eine NVMe-SSD am PCIe-Anschluss des Pi 5 (M.2-HAT plus SSD, ca. 30–50 €, ungeprüft). Bis dahin: SQLite im WAL-Modus, Logs im Arbeitsspeicher (`log2ram`) und ein tägliches Backup mit `restic` auf NAS oder Cloud-Speicher – davon profitieren auch die bestehenden Anwendungen.

### Option B: Hosting im Internet (Ausweichlösung)

| Anbieter | Modell | Kosten (ca.) | Passt, wenn … |
| --- | --- | --- | --- |
| **Hetzner Cloud** (DE/FI) | Kleiner VPS, Docker selbst betreiben | ca. 4–5 €/Monat | Volle Kontrolle, deutsches Rechenzentrum, DSGVO – beste Cloud-Wahl für dieses Projekt |
| Netcup (DE) | VPS | ca. 3–5 €/Monat | Wie Hetzner, etwas günstiger |
| Fly.io | Container-Plattform mit Volume für SQLite | ca. 0–5 $/Monat | Deployment per `fly deploy` ohne Serverpflege |
| Railway / Render | PaaS | ca. 5–7 $/Monat | Bequem, aber US-Anbieter und teurer pro Leistung |
| Vercel + Supabase/Neon | Serverless + gehostetes Postgres | 0 € im Free Tier | Nur sinnvoll mit Next.js; Free Tier pausiert inaktive Datenbanken |

Preise sind ungeprüfte Richtwerte, Stand 2026.

### Entscheidung

Start auf dem Pi mit Tailscale. Die App wird mit `tailscale serve` unter `https://<pi-name>.<tailnet>.ts.net` bereitgestellt. Weil die App als Docker-Image gebaut wird, ist ein späterer Umzug zu Hetzner ein Kopieren von Image und SQLite-Datei.

Die kostenlose Personal-Stufe von Tailscale erlaubt nach meinem Stand 3 Nutzer; für das vierte Familienmitglied dessen Gerät über ein bestehendes Konto anmelden oder auf die bezahlte Stufe wechseln (vor dem Start prüfen).

## Technologie-Stack

TypeScript durchgängig – im Browser und auf dem Server – ist die beste Wahl: eine Sprache, ein Typsystem für Datenmodell und API, sehr gute Google-API-Bibliotheken und schlanker Betrieb auf dem Pi.

| Ebene | Empfehlung | Begründung | Alternative |
| --- | --- | --- | --- |
| Sprache | **TypeScript** | Frontend und Backend in einer Sprache, Typen gemeinsam nutzbar | Python (FastAPI) + separates JS-Frontend |
| Web-Framework | **SvelteKit** (Node-Adapter) | Wenig Boilerplate, kleine Bundles, schnell auf dem Pi, Server-Routen und UI in einem Projekt | Next.js (React) – größeres Ökosystem, schwerer |
| Datenbank | **SQLite** + Drizzle ORM | Eine Datei, kein DB-Server, Backup = Datei kopieren; für eine Familie mehr als ausreichend | PostgreSQL, falls später mehrere Familien |
| Echtzeit-Abgleich | Server-Sent Events | Einkaufsliste aktualisiert sich live auf allen Handys | WebSockets |
| UI | Tailwind CSS + shadcn-svelte | Schnell responsiv für Handy, Tablet, Desktop | Skeleton UI |
| Mobile | **PWA** (installierbar, Offline-Cache) | Kein App-Store nötig; Einkaufsliste funktioniert auch im Funkloch | Später Capacitor für native Apps |
| Google Kalender | `googleapis` (offizielles Node-SDK) | Offiziell gepflegt | Direkte REST-Aufrufe |
| Anmeldung | Lucia-Muster / Better Auth mit Passkeys oder PIN pro Person | Jede Person (auch Kinder) hat einen eigenen Login; hinter Tailscale reicht Personenauswahl + PIN | Login mit Google (OAuth) |
| KI | Anthropic TypeScript SDK (`@anthropic-ai/sdk`) | Essensvorschläge, siehe unten | – |
| E-Ink-Bilder | Playwright (Headless-Chromium) rendert eine HTML-Seite als PNG | Ein Layout, gleiche Komponenten wie die Web-App | `satori` (JSX → SVG → PNG, leichter) |
| Betrieb | Docker Compose, GitHub Actions baut Multi-Arch-Image (arm64 + amd64) | Gleiches Image auf Pi und Hetzner | Direkt mit systemd |
| Tests | Vitest (Logik), Playwright (End-to-End) | Standard im Svelte-Umfeld | – |

## Architektur & Datenmodell

> Dieser Abschnitt zeigt die ursprüngliche Planung. Den tatsächlichen Aufbau beschreibt [architektur.md](architektur.md).

Eine einzige SvelteKit-Anwendung auf dem Pi bedient Handys, Browser und das Wanddisplay; Termine liegen weiter in Google, alles andere in einer SQLite-Datei.

```mermaid
flowchart LR
    phones["Handys, Browser<br/>installierbare PWA"]
    display["E-Ink-Display<br/>PNG alle 30 Min."]

    subgraph pi["Raspberry Pi 5 · Docker Compose"]
        app["SvelteKit-App<br/>Oberfläche, API-Routen, Anmeldung<br/>Live-Updates per SSE"]
        renderer["Display-Renderer<br/>HTML zu PNG (Playwright)"]
        sync["Kalender-Anbindung<br/>Sync alle 5 Min., Termine anlegen"]
        db[("SQLite-Datei<br/>Listen, Essensplan, Aufgaben")]
    end

    google["Google Kalender<br/>Calendar API, Service-Account"]
    claude["Claude API<br/>Essensvorschläge"]
    backup["Backup<br/>restic zu NAS/Cloud"]

    phones -- "HTTPS über Tailscale" --> app
    display -- "PNG abholen" --> renderer
    sync <--> google
    app --> claude
    db --> backup
```

Handys und Display sprechen nur mit der App auf dem Pi; nur die Kalender-Anbindung redet mit Google, und die SQLite-Datei wird täglich gesichert.

### Datenmodell (Kern-Tabellen)

| Tabelle | Wichtige Felder | Zweck |
| --- | --- | --- |
| `person` | id, name, kürzel, farbe, google_email?, pin_hash | Spalten im Monatsplaner, Zuständige überall, Login |
| `todo_list` / `todo_item` / `todo_item_assignee` | titel, notiz, fällig_am, position, erledigt_am/-von; Zuständige als eigene Tabelle | Todo-Listen |
| `shopping_list` / `shopping_item` | liste, artikel_id, name, menge (Freitext), position (Reihenfolge im Laden), abgehakt_am/-von, quelle (manuell / Essensplan / Stammartikel) | Aktuelle Einkaufslisten |
| `article` (Stammartikel) | name, name_key (normalisiert, eindeutig), standard_menge, wiederkehrend, intervall_tage, zuletzt_gekauft, liste (Geschäft: Stammgeschäft bzw. zuletzt benutzte Liste) | Artikelkatalog, wiederkehrende Einkäufe, Autovervollständigung |
| `purchase` (Kaufhistorie) | artikel_id, name, menge, liste_id, listen_name, person_id, gekauft_am, quelle – eine Zeile pro Kauf, geschrieben bei „Einkauf abschließen“; Kopien der Namen bleiben nach Löschen lesbar | Statistiken, später gelernte Kaufintervalle |
| `recipe` / `recipe_ingredient` | titel, quell-link, zubereitung (Freitext); Zutaten: artikel_id, name, menge (Zahl), einheit, zusatz, position | Gerichte mit Zutaten, verknüpft mit dem Artikelkatalog |
| `tag` / `recipe_tag` | name, name_key (eindeutig) | Tags zum Einteilen der Rezepte (Issue #9) |
| `recipe_rating` | recipe_id, person_id, bewertung (gern / geht / nicht), bewertet_am | Bewertung je Person; Grundlage für Zufallsauswahl und KI-Vorschläge |
| `meal_plan_entry` | datum (Primärschlüssel: ein Gericht pro Tag), recipe_id oder freier Text | Essensplan; vergangene Tage bleiben als Historie |
| `meal_feedback` (Phase 6) | recipe_id, datum, angenommen/getauscht/abgelehnt | Reaktion auf KI-Vorschläge |
| `preference` | person_id, art (mag / mag nicht / Unverträglichkeit), begriff | Vorlieben für KI-Vorschläge |
| `chore` | name, notiz, häufigkeit (Einheit Tag/Woche/Monat + Anzahl, ab start_date), zuständigkeit (reihum / fest / offen), wechsel (Einheit + Anzahl), rotations-anker + Stelle, punkte (Issue #81, Standard 10) | Haushaltsaufgaben |
| `activity` (Issue #28) | art (Aufgabe / Todo / Einkauf / Bewertung), person_id, zeitpunkt, ref_id, zeitraum, titel (Kopie), übernommen, punkte (Kopie, nur Aufgaben), anzahl, betrag (Cent, Einkauf), bei Todos Liste (Kopie) und Fälligkeit – eine Zeile pro Erledigung, beim Zurücknehmen wieder gelöscht | Punkte, Familienwertung, Statistiken |
| `chore_person` | chore_id, person_id, position | Feste Zuständige bzw. Reihenfolge beim Wechsel |
| `chore_occurrence` | chore_id, period_start (Primärschlüssel zusammen), übernommen_von, erledigt_am/-von | Ein einzelnes Mal; Zeile entsteht erst beim Übernehmen oder Abhaken |
| `calendar_person_map` | event-Kennung oder Regel, person_ids | Optional: feste Zuordnung einzelner Termine oder Serien, wenn Präfix und Gäste nicht reichen |

### Wiederkehrende Einkäufe und Essensplan-Vorschläge

1. Jeder Kauf setzt `zuletzt_gekauft` am Stammartikel.
2. Ist `zuletzt_gekauft + intervall_tage` erreicht, erscheint der Artikel als Vorschlag oben in der Einkaufsliste („Milch – zuletzt vor 6 Tagen“), ein Tipp übernimmt ihn.
3. „Zutaten einkaufen“ im Essensplan sammelt alle Zutaten eines wählbaren Zeitraums (Standard: heute + 6 Tage), summiert gleiche Artikel (g/kg und ml/l werden umgerechnet, andere Einheiten mit „+“ angehängt) und zeigt sie als Vorschlagsliste mit Haken. Nicht vorausgewählt ist, was schon offen auf einer Liste steht oder meist im Vorrat ist (ohne Menge oder in EL/TL/Prise). Jede Zutat hat ihr eigenes Ziel-Geschäft, die Vorschlagsliste ist danach gruppiert: vorbelegt mit dem Geschäft des Artikels (Stammgeschäft bzw. zuletzt benutzte Liste), sonst der Liste des letzten Kaufs, sonst der zuletzt benutzten Liste („Geschäft noch unbekannt“). Ein Klick verteilt die Auswahl auf die Listen (Herkunft „essensplan“) – nichts wird ohne Bestätigung übernommen. Was schon offen auf einer Liste steht, erscheint darunter unter „Schon auf den Listen“ und lässt sich dort per Auswahl auf eine andere Liste verschieben.
4. Normale Artikel merken sich bei jedem Eintragen (Einkaufsliste oder Essensplan) die Liste als ihr Geschäft; Stammartikel behalten ihr von Hand gesetztes Stammgeschäft.
5. Das Intervall kann später automatisch aus der Kaufhistorie gelernt werden (Median der Abstände).

## Google-Kalender-Integration & Monatsplaner

Der bestehende gemeinsame Familienkalender bleibt die einzige Quelle für Termine; die App **liest** ihn über die Google Calendar API und speichert keine eigene Kopie außer einem kurzen Cache. Termine können zusätzlich in der App angelegt, bearbeitet und gelöscht werden (Titel, Personen, Datum/Zeit, Ort, Wiederholung, Notiz; bei Serien nur dieser Termin oder ganze Serie).

### Zugriff

- **Service-Account** (empfohlen): In der Google Cloud Console ein Projekt anlegen, Calendar API aktivieren, Service-Account erstellen. Den Familienkalender in Google Kalender mit der E-Mail-Adresse des Service-Accounts teilen, Berechtigung **„Änderungen an Terminen vornehmen“** (Scope `calendar.events`). Vorteil: kein OAuth-Login, kein Redirect-URL-Problem hinter Tailscale, Token läuft nie ab.
- Alternative OAuth 2.0 mit einem Familienmitglied als Kontoinhaber – nötig nur, wenn auch private Kalender der Einzelnen eingeblendet werden sollen (derzeit nicht geplant).
- Synchronisation: `events.list` mit `syncToken` alle 5 Minuten (inkrementell) plus Neuladen beim Öffnen der Ansicht; optional Push-Benachrichtigungen (`events.watch`), die aber eine öffentliche HTTPS-Adresse brauchen.

### Personenzuordnung

Google kennt keine „Personen-Spalten“. Die Zuordnung wird in zwei Stufen ermittelt:

1. **Titel-Präfix** beim Anlegen in Google Kalender: `A+B: Zahnarzt` oder `[Anna, Ben] Zahnarzt`. Die App erkennt Kürzel und Namen und blendet das Präfix in der Anzeige aus.
2. **Gäste:** Teilnehmer-E-Mail-Adressen (`attendees`) gegen `person.google_email`; ohne Treffer landet der Termin in der Spalte „Familie“.

### Monatsplaner-Ansicht

- Zeilen = Tage des Monats (Wochenende und Feiertage hinterlegt, heute hervorgehoben), Spalten = Personen + eine Spalte „Familie“.
- Ein Termin für mehrere Personen erscheint in jeder betroffenen Spalte, farblich verbunden; bei allen Personen wird er als durchgehender Balken über die Zeile gezeichnet.
- Mehrtägige Termine (Urlaub, Klassenfahrt) als senkrechter Balken über mehrere Zeilen.
- Antippen eines Termins zeigt Details (Uhrzeit, Ort, Beschreibung) und den Link „In Google Kalender öffnen“ zum Bearbeiten.
- Auf dem Handy: Spalten horizontal scrollbar mit fixierter Datumsspalte, alternativ Umschalter auf Listenansicht.
- Optional als Zusatzspalten: Essensplan (Abendessen) und Müllabfuhr-Termine.

## E-Ink-Wanddisplays

Zurückgestellt: Das Wanddisplay folgt nach den anderen Modulen. Die Übersicht unten dient als Vorauswahl für später.

Es gibt fertige WLAN-E-Ink-Displays, die mit Akku Wochen bis Monate laufen, weil sie nur alle 15–60 Minuten aufwachen, ein Bild laden und wieder schlafen. Die App liefert dafür ein fertig gerendertes PNG unter `/display/<gerät>.png`; das Display braucht keine eigene Logik.

Wichtig für den Monatsplaner: 800 × 480 Pixel (7,5 Zoll) reichen für eine **Wochen**ansicht mit Personen-Spalten. Ein ganzer Monat mit 4–5 Personen-Spalten braucht 10–13 Zoll.

| Gerät | Größe / Auflösung | Preis (ca.) | Stromversorgung | Eignung |
| --- | --- | --- | --- | --- |
| [TRMNL OG](https://liliputing.com/trmnl-is-a-139-wifi-enabled-e-ink-display-with-open-source-firmware-you-can-also-make-one-from-a-jailbroken-kindle/) | 7,5" / 800 × 480, s/w (Farbvariante BWRY) | 139 $ | Akku, laut Hersteller Monate | Fertiges Gerät; mit [BYOS](https://docs.trmnl.com/go/diy/byod) (eigener Server) an die App anbindbar, ohne TRMNL-Cloud. Wochenansicht |
| [TRMNL X](https://www.notebookcheck.net/New-TRMNL-X-larger-waterproof-smart-e-ink-display-launches.1077594.0.html) | 10,3", schnellerer Refresh | nicht gefunden | Akku | Größer, gleiches Ökosystem – guter Kandidat für die Monatsansicht |
| [Seeed reTerminal E1001 / E1002](https://www.cnx-software.com/2025/09/06/reterminal-e1001-e1002-esp32-s3-monochrome-color-epaper-displays/) | 7,5" s/w bzw. 7,3" 6-Farben, 800 × 480 | 69 $ / 99 $ | Akku, ESP32-S3 | Günstigster Einstieg; ESPHome oder eigene Firmware, die das PNG lädt |
| Soldered Inkplate 10 | 9,7" / 1200 × 825, Graustufen | ca. 150 € (ungeprüft) | Akku, ESP32 | Gute Größe für Monat, Arduino-Programmierung |
| Waveshare 13,3" e-Paper + Raspberry Pi Zero 2 W | 13,3" (je nach Modell bis 1600 × 1200, Spectra-6-Farbe) | ca. 150–250 € (ungeprüft) | Netzteil nötig (Pi Zero läuft dauerhaft, ca. 0,5–1 W) | Größte Bastellösung; Rahmen selbst bauen |
| Visionect / Joan (13" und größer) | 13–32" | mehrere Hundert bis Tausende € | Akku oder Netz | Profi-Signage, für den Hausgebrauch teuer |

Preise für TRMNL und reTerminal aus den verlinkten Seiten; Inkplate und Waveshare aus dem Gedächtnis, vor dem Kauf prüfen.

### Empfehlung

1. Einstieg mit einem 7,5-Zoll-Gerät (TRMNL OG oder reTerminal E1001) und einer **Wochenansicht**: Kalender der nächsten 7 Tage pro Person, Essensplan, Aufgaben der Woche.
2. Für die volle Monatsansicht später auf 10–13 Zoll wechseln (TRMNL X, Inkplate 10 oder Waveshare 13,3").
3. Layout in Schwarz-Weiß/Graustufen gestalten: kräftige Linien, mindestens 14 px Schrift, Personen über Kürzel statt Farben unterscheiden.
4. Aktualisierung alle 30 Minuten tagsüber, nachts aus – das hält den Akku am längsten.

## KI-Essensvorschläge

Die Vorschläge kommen über die Claude API: Die App schickt Essens-Historie, Bewertungen und Vorlieben mit und lässt einen Wochenplan aus bewährten Gerichten erstellen; neue Gerichte gibt es auf Knopfdruck.

### Ablauf

1. **Daten sammeln ab Phase 3:** Jedes gekochte Gericht wird gespeichert und kurz bewertet (gern wieder / geht so / nicht wieder). Dazu Vorlieben, Abneigungen und Unverträglichkeiten pro Person.
2. **Kontext pro Anfrage:** Essensplan der letzten 8–12 Wochen, Lieblingsgerichte, Abneigungen, aktueller Monat (Saison) und der Familienkalender der Woche – an Tagen mit vielen Terminen werden schnelle Gerichte vorgeschlagen.
3. **Mischung aus Gewohnheit und Neuem:** Der Wochenvorschlag besteht aus bewährten Gerichten, die nicht in den letzten 3 Wochen gekocht wurden. Neues gibt es auf Knopfdruck: Der Button „Neues Gericht vorschlagen“ im Essensplan liefert 3 Gerichte, die die Familie noch nicht gekocht hat, die aber zu ihren Vorlieben passen; eines davon wird per Klick auf einen Tag gelegt.
4. **Strukturierte Antwort:** Das Modell liefert JSON (Gericht, kurze Begründung, Zubereitungszeit, Zutaten mit Mengen). Neue Gerichte werden mit einem Klick als Rezept übernommen, ihre Zutaten landen im Einkaufsvorschlag.
5. **Lernen aus Feedback:** Ob ein Vorschlag angenommen, getauscht oder abgelehnt wurde, plus die Bewertung nach dem Essen, fließt in die nächste Anfrage ein. So passt sich der Plan ohne eigenes Modelltraining an.

### Technik

| Punkt | Umsetzung |
| --- | --- |
| Zusätzliche Tabellen | `meal_feedback` und `preference` (siehe Datenmodell) |
| Schnittstelle | Anthropic TypeScript SDK (`@anthropic-ai/sdk`) im Server-Teil der App; API-Schlüssel nur auf dem Pi |
| Modell | Claude Sonnet 5.5 für gute Vorschläge, Claude Haiku 5.5 als günstigere Alternative |
| Aufruf | Automatisch einmal pro Woche (z. B. Samstag) für den Wochenplan, Button „Neues Gericht vorschlagen“ jederzeit |
| Kosten | Ca. 5–10 Tsd. Eingabe- und 2 Tsd. Ausgabe-Tokens pro Anfrage. Opus 5.5 ($4 / $20 pro Mio. Tokens): ca. 0,05–0,08 $ pro Anfrage, ca. 1–2 $ im Monat. Sonnet 5.5 ($2 / $10): etwa die Hälfte. Haiku 5.5 ($0,10 / $0,50): praktisch kostenlos. Wird über einen eigenen API-Schlüssel abgerechnet, **nicht** über den Claude-Pro-Plan (Preise Stand Nov. 2026) |
| Datenschutz | Nur Gerichte und Vorlieben werden übertragen; Personen als „Person A/B/C“, keine Namen |

## Umsetzungsphasen

Sieben Phasen (Phase 1 aufgeteilt in 1a und 1b), zusammen etwa 3–4 Monate bei Feierabend-Entwicklung (Schätzung: 5–8 Stunden pro Woche). Module ohne externe Abhängigkeiten kommen zuerst, damit die Familie früh etwas nutzt. Ab Phase 1 ist die App im Alltag nutzbar.

| Phase | Inhalt | Aufwand (ca.) | Fertig, wenn … |
| --- | --- | --- | --- |
| 0 · Grundlage | SvelteKit-Projekt, SQLite + Drizzle, Container auf dem Pi 5 (Docker läuft bereits), Tailscale, Personen mit eigenem Login | 1 Wochenende | die App per HTTPS auf allen Familienhandys läuft |
| **1a · Todos und Einkauf** | Getrennte Bereiche „Todos“ und „Einkauf“; mehrere Listen, Einkauf in Ladenreihenfolge ohne Kategorien, Stammartikel mit Kaufintervall und Vorschlägen, Live-Abgleich | 1–2 Wochen | eine Woche lang nur mit der App eingekauft wird |
| 1b · Offline | Einkaufsliste im Funkloch nutzbar: Änderungen zwischenspeichern und beim Wiederverbinden abgleichen | ca. 1 Woche | im Laden ohne Empfang abgehakt, danach korrekt auf allen Geräten |
| 2 · Familienkalender | Service-Account (nur lesend), inkrementeller Sync, Monatsplaner Tage × Personen, „Meine Termine“ auf der Startseite; Anlegen/Bearbeiten bleibt in Google Kalender | 1–2 Wochen | am Handy angelegte Termine in der richtigen Personen-Spalte erscheinen |
| 3 · Essensplan | Rezeptverwaltung mit Tags und Suche, ein Gericht pro Tag für 14 Tage, Zufallsauswahl, Verschieben per Ziehen, Bewertung je Gericht, Zutaten als Einkaufsvorschlag | 2 Wochen | der Plan der Woche die Einkaufsliste mit einem Klick befüllt |
| 4 · Wochenaufgaben | Aufgaben mit Häufigkeit, Zuständigkeit pro Aufgabe (reihum mit eigenem Wechselrhythmus, fest oder offen), Wochenansicht, übernehmen, erledigt markieren | 1–2 Wochen | eine Woche lang alle Haushaltsaufgaben über die App verteilt und abgehakt werden |
| 5 · E-Ink-Wanddisplay | *zurückgestellt* – Render-Endpunkt `/display` als PNG, Wochenansicht für 7,5 Zoll, Gerät per BYOS oder ESPHome anbinden | 1–2 Wochen | das Display tagsüber alle 30 Minuten aktualisiert und der Akku Wochen hält |
| 6 · Vorschläge | KI-Essensvorschläge über die Claude API: Wochenplan aus Bewährtem, Button für neue Gerichte | laufend | die Familie die Vorschläge regelmäßig übernimmt |

Jede Phase endet mit einer lauffähigen Version auf dem Pi und einem Abnahmekriterium aus dem Familienalltag; der Essensplan (Phase 3) setzt die Stammartikel aus Phase 1 voraus.

### Umsetzung mit Claude Code (Claude-Pro-Plan)

Mit Claude Code verkürzt sich die Umsetzung von 3–4 Monaten auf etwa **3–6 Wochen nebenher**. Der Engpass ist nicht mehr das Programmieren, sondern Einrichtung, Tests auf dem Pi und die Nutzungslimits des Pro-Plans. Alle Zahlen sind Schätzungen.

| Phase | Arbeitszeit Claude (ca.) | Eigene Arbeit | Gesamt (ca.) |
| --- | --- | --- | --- |
| 0 · Grundlage | 1–2 h | Tailscale auf dem Pi, erstes Deployment (Docker vorhanden) | 1 Abend |
| 1 · Listen | 2–4 h | Auf dem Handy testen, PWA installieren | 2–3 Abende |
| 2 · Kalender | 2–4 h | Google-Cloud-Projekt und Service-Account anlegen, Kalender freigeben | 2–3 Abende |
| 3 · Essensplan | 1–3 h | Rezepte eingeben, testen | 1–2 Abende |
| 4 · Wochenaufgaben | 1–2 h | Aufgaben und Rotation festlegen | 1 Abend |
| 6 · KI-Vorschläge | 1–3 h | API-Schlüssel einrichten, Prompt abstimmen | 1–2 Abende |

**Kosten:** Über den Pro-Plan fallen keine Extrakosten an. Zum Vergleich: Abgerechnet über die API mit Opus 5.5 wären es geschätzt 150–300 Mio. Tokens (überwiegend Cache-Lesezugriffe), also ca. 150–500 $.

**Nutzungslimits des Pro-Plans** ([Quelle](https://support.claude.com/en/articles/11145838-using-claude-code-with-your-pro-or-max-plan)):

- Es gibt ein Limit pro 5-Stunden-Sitzung und ein Wochenlimit; konkrete Zahlen nennt Anthropic nicht.
- Die Limits gelten für Claude und Claude Code gemeinsam; Chats in der Claude-App zählen mit.
- Ist ein Limit erreicht: warten, Nutzungsguthaben aktivieren, auf Max wechseln oder API-Guthaben über die Claude Console kaufen.
- Bietet Claude Code API-Guthaben an, wird zu normalen API-Preisen getrennt vom Abo abgerechnet – im Zweifel ablehnen.
- Ob Opus 5.5 im Pro-Plan in Claude Code verfügbar ist, in Claude Code mit `/model` prüfen. Sonnet 5.5 reicht für dieses Projekt gut aus.

**Limits schonen:**

1. Eine Sitzung pro Phase, dazwischen `/clear` – lange Verläufe verbrauchen bei jedem Schritt mehr.
2. Einrichtung ohne Claude erledigen: Google-Cloud-Projekt, Service-Account, Tailscale auf dem Pi.
3. Claude mit dieser Datei (`docs/umsetzungsplan.md`) arbeiten lassen, statt den Plan jedes Mal neu zu erklären.
4. Opus für Architektur und knifflige Fehler, Sonnet 5.5 für Routinearbeit (Listen-Ansichten, Formulare).

## Entscheidungen

| Thema | Entscheidung | Folge für den Plan |
| --- | --- | --- |
| Personen | 3 Familienmitglieder, später 4 | Monatsplaner mit 3–4 Personen-Spalten + „Familie“; Personen per Einstellung hinzufügbar |
| Anmeldung | Jede Person, auch die Kinder, hat einen eigenen Login | Personenauswahl + PIN oder Passkey pro Person ab Phase 0; Todos, Aufgaben und Bewertungen werden der Person zugeordnet |
| Google Kalender | Ein gemeinsamer Familienkalender | Service-Account mit Lesezugriff auf genau diesen Kalender; keine privaten Kalender |
| Kalender in der App | Anzeigen, anlegen, bearbeiten und löschen (11.12.2026, zuvor nur Anzeige) | Personen als Titel-Präfix (Dienstkonto darf keine Gäste einladen); Serien mit Regeln, die die App nicht anbietet, als Ganzes nur in Google Kalender änderbar |
| Zugriff von außen | Tailscale | `tailscale serve` auf dem Pi; Nutzergrenze der Gratis-Stufe beim 4. Mitglied prüfen |
| Hardware | Raspberry Pi 5 mit SD-Karte, Docker läuft bereits, weitere Anwendungen laufen schon | Eigener Docker-Container im vorhandenen Docker; WAL-Modus, `log2ram`, tägliches Backup; NVMe-SSD mittelfristig |
| Wanddisplay | Später | Phase 5 zurückgestellt; Geräteauswahl bleibt als Vorauswahl im Dokument |
| Essensvorschläge | KI-basiert, lernt aus Gewohnheiten | Bewertungen ab Phase 3 erfassen; Umsetzung siehe KI-Essensvorschläge |
| Essensplan | Ein Gericht pro Tag statt Mittag und Abend; Plan zeigt die nächsten 14 Tage (12.12.2026) | Rezepte als eigener Unterpunkt unter „Essen“; Auswahl per Suche oder Zufall (mit Tag-Filter), Verschieben per Ziehen; Freitext-Einträge („Reste“) erlaubt |
| Rezepte | Titel, optionaler Link, Zutaten, Zubereitung als Freitext, Tags (12.12.2026) | Mengen als Zahl + Einheit, keine Portionen-Hochrechnung (kann später kommen) |
| Neue Gerichte | Auf Knopfdruck | Button „Neues Gericht vorschlagen“ im Essensplan; der Wochenvorschlag nutzt bewährte Gerichte |
| Todos und Einkauf | Getrennte Bereiche | Eigene Tabs „Todos“ und „Einkauf“ (Tab-Leiste mit 6 Einträgen) |
| Kategorien im Einkauf | Keine; Liste wird in der Reihenfolge im Laden geschrieben | Reihenfolge per `position`; Artikel direkt in der Liste per Ziehen sortieren, ändern und löschen (nur online; ohne JavaScript über den Bearbeitungsmodus) |
| Offline-Nutzung | Später | Eigene Phase 1b nach den ersten Erfahrungen im Alltag |
| Startseite offline (Issue #32) | Startseite und Einkaufslisten immer offline verfügbar, alles andere zeigt „offline nicht verfügbar“ mit Weg zur Startseite (13.12.2026) | Service Worker speichert `/`, `/einkauf` und alle Listen (Seite und vollständige Daten); die Startseite lässt sie bei jedem Öffnen online auffrischen |
| Familiengerät (Issue #12) | Eigene Kontoart „Gerät“ statt einer Person; „Wer bist du?“ per Avatar ohne PIN; am Gerät nur die Einstellungen gesperrt (13.12.2026) | Kioskmodus mit Symbolleiste unten und Familien-Startseite; erfüllt einen Teil des Wanddisplay-Gedankens schon vor Phase 5 |
| Familienwertung (Issue #28) | Punkte pro Erledigung, Wochensieger Montag–Sonntag (13.12.2026): Aufgabe 10 (+5, wenn vorher übernommen; seit Issue #81 je Aufgabe 1–50 einstellbar, Standard 10), Einkauf abschließen 10 pro Wagen (nicht pro Artikel), Todo 3, Gericht bewerten 1 | Menüpunkt „Statistik“ (`/statistik`): erster Tab Wertung mit Rangliste, Titeln der Woche, Verlauf und Pokalen, dahinter die Statistiken von Einkauf, Todos, Aufgaben und Essen; bewusst nicht auf der Startseite und ohne Links auf den Bereichsseiten |
| Einkaufsbetrag (Issue #30) | Optional beim „Einkauf abschließen“, nachträglich änderbar (13.12.2026) | Feld „Betrag“ neben dem Knopf; Statistik → Einkauf zeigt Ausgaben (Summe, pro Monat ab 4 Wochen Daten, je Einkauf, Verlauf, je Geschäft) und „Letzte Einkäufe“ zum Nachtragen |
| Wochenaufgaben | Keine automatische Rotation für alle; pro Aufgabe einstellbar: reihum (Personen, Reihenfolge, Wechsel Tag/Woche/2 Wochen/Monat), fest oder offen (13.12.2026) | Häufigkeit und Wechsel sind getrennt (z. B. Spülmaschine täglich, Wechsel wöchentlich); jedes einzelne Mal kann jemand übernehmen |

### Nächster Schritt

- [x] Phase 0, 1a, 1b, 2, 3 und 4 umgesetzt
- [x] Phase 2 auf dem Pi abgenommen (13.12.2026)
- [x] Phase 3 abgenommen (13.12.2026)
- [x] Phase 4 abgeschlossen (13.12.2026)
- [ ] Phase 6 starten: KI-Essensvorschläge (#77; Phase 5 Wanddisplay bleibt zurückgestellt, #78)

Umsetzung Phase 2: Google-Zugriff ohne `googleapis`-Paket (JWT mit `node:crypto`, REST per `fetch`). Abgleich alle 5 Minuten und beim Öffnen inkrementell per `syncToken`, einmal täglich voll (ab heute − 92 Tage, gespeichert bis heute + 550 Tage), weil Google Zeitgrenzen zusammen mit `syncToken` nicht erlaubt. Personenzuordnung beim Lesen, damit geänderte Kürzel und E-Mails sofort wirken. Feiertage: Baden-Württemberg.

Umsetzung Phase 3: Zutaten werden als Text eingegeben (eine pro Zeile, `src/lib/meals/ingredients.ts` zerlegt in Menge, Einheit, Name und Zusatz) und beim Speichern einem Katalogartikel zugeordnet – auch über einfache Singular-/Pluralformen („1 Zwiebel“ → „Zwiebeln“). Zufallsauswahl: alle gewählten Tags müssen passen, Rezepte mit Bewertungssumme unter 0 (gern +1, nicht −1) fallen raus, „gern wieder“ zählt doppelt; gemieden wird, was ±14 Tage geplant ist, sonst das am weitesten entfernte. Live-Topic `meals`. Im Kalender-Plan zeigt eine Spalte „Essen“ das Gericht des Tages.

Umsetzung Phase 4: Wer dran ist, wird aus dem Datum berechnet (`src/lib/chores/periods.ts`), es läuft kein Job im Hintergrund. Zeiträume beginnen bei Wochen am Montag, bei Monaten am 1. und werden ab einem Anker gezählt, damit „alle 2 Wochen“ eindeutig ist. Bei „reihum“ ist im Zeitraum ab `rotation_anchor` die Person an Stelle `rotation_anchor_index` dran, danach je Wechsel die nächste. Der Wechsel darf nicht öfter sein als die Aufgabe anfällt. Beim Speichern beginnen Zählung und Rotation nur neu, wenn sich Häufigkeit bzw. Personen, Reihenfolge, Wechsel oder „jetzt dran“ ändern; Umbenennen verschiebt nichts. Übernehmen gilt nur für ein Mal (`chore_occurrence.taken_by`). Live-Topic `chores`. Ein Tipp auf eine Aufgabe öffnet die Übersicht (Notiz zeilenweise als Aufzählung, aktuelles Mal, Einteilung, die nächsten Male); Bearbeiten unter `/aufgaben/[id]/bearbeiten`. Reihenfolge per Ziehen innerhalb der Gruppen Täglich / Wöchentlich / Monatlich (`chore.position`).

Umsetzung Startseite offline (#32): Offline-Seiten im Service Worker sind `/`, `/einkauf` und `/einkauf/<id>`; die Startseite schickt beim Öffnen (online) `cache-pages` mit allen Listen. Daten (`__data.json`) werden nur vollständig gespeichert (ohne `0` in `x-sveltekit-invalidated`), sonst fehlt offline nach einem Seitenwechsel das Layout; gespeicherte Daten haben Vorrang vor „nichts geändert“, weil `client.url` nach Seitenwechseln innerhalb der App nicht verlässlich ist. Andere Seiten bekommen ohne Netz 503 → Fehlerseite „Offline nicht verfügbar“; Direktaufrufe die statische `offline.html` mit „Zur Startseite“. Die Erreichbarkeit prüft `src/lib/connection.svelte.ts` über `/healthz` (auch wenn nur der Pi nicht antwortet; offline alle 15 s erneut); offline sind auf der Startseite alle Bereiche außer Einkauf und in der Navigation alle Punkte außer Start und Einkauf (`offline` in `nav.ts`) ausgegraut und per `inert` gesperrt.

Umsetzung Familiengerät (#12): Tabelle `device` mit eigenem Cookie `device` (Token nur als SHA-256-Hash, 400 Tage, bei Nutzung verlängert); eine Personen-Sitzung im selben Browser hat Vorrang. Ohne Auswahl ist `locals.person` ein Platzhalter mit der Geräte-ID (nichts ist „meins“), Änderungen weist `hooks.server.ts` mit 409 ab – außer dem Einkaufs-Abgleich, der dann ohne Person speichert. Seit #65 gilt das nur noch für Änderungen, bei denen die Person zählt (`ACTOR_ACTIONS` in `src/lib/kiosk.ts`); alles andere speichert ohne Person. „Wer bist du?“ gilt nur für eine Änderung und wird bewusst nicht gemerkt (sonst stünde nach dem Weggehen die falsche Person am Gerät): `KioskShell.svelte` fängt jedes Absenden ab, fragt nach, setzt das Cookie `fp_actor` (Personen-ID, 15 s als Absicherung) und schickt ab; der Server nutzt es nur bei Änderungen und löscht es sofort. Seitenabrufe sehen immer den Platzhalter. Einstellungen: Layout leitet um, Änderungen 403. Darstellung des Geräts (`device.theme`) über `/geraet?/theme` – außerhalb von (app), weil sie das Gerät und keine Person betrifft (kein „Wer bist du?“).

Umsetzung Familienwertung (#28): Erledigungen landen im Protokoll `activity` (`src/lib/server/score/log.ts`), geschrieben in derselben Transaktion wie das Abhaken; Zurücknehmen löscht die Zeile wieder. Punkte werden nur beim Lesen berechnet (`POINTS` in `src/lib/server/score/index.ts`), Regeländerungen gelten also rückwirkend. Löschen von Todo, Aufgabe, Liste oder Rezept lässt das Protokoll stehen (Titel als Kopie, keine Fremdschlüssel). Ein Einkauf zählt beim Tipp auf „Einkauf abschließen“ für die Person, die abschließt. Die Migration `0011_wertung` trägt bisherige Erledigungen nach (Einkäufe: Käufe einer Liste pro Tag, Punkte für die Person mit den meisten Haken). Wochen laufen Montag–Sonntag in Berliner Zeit, bei Gleichstand gibt es mehrere Sieger.

Umsetzung Statistiken (#28): Alle Statistiken liegen unter dem Menüpunkt „Statistik“ (`/statistik`, Tabs Wertung · Einkauf · Todos · Aufgaben · Essen in `statistik/+layout.svelte`; die Tabs behalten `?zeitraum=`). `/einkauf/statistik` leitet auf `/statistik/einkauf` um. Gemeinsame Bausteine: Zeiträume und Wochen-/Monatsabschnitte in `src/lib/server/stats/common.ts`, Oberfläche `StatsPeriodNav`, `BucketChart`, `PersonBars`. Todos: Erledigtes aus dem Protokoll (bleibt nach „Erledigte löschen“), „pünktlich“ = spätestens am Fälligkeitstag abgehakt, offener Bestand aus den Listen. Aufgaben: fällig sind alle Male, die im Zeitraum beginnen und vorbei sind, plus das laufende, wenn es schon erledigt ist; gezählt ab `start_date` der Aufgabe (beginnt bei geänderter Häufigkeit neu). Essen: vergangene Plan-Tage bis heute; „Mal wieder kochen?“ zeigt Gerichte mit positiver Bewertungssumme, die seit mindestens 14 Tagen nicht im Plan waren.

Umsetzung Einkaufsbetrag (#30): Der Betrag steht in Cent am Protokolleintrag des Einkaufs (`activity.amount_cents`, Migration `0013_einkaufsbetrag`). `parseAmount` (`src/lib/server/shopping/spending.ts`) nimmt „42,50“, „42.5“, „1.234,56“ und „42 €“; leer = ohne Betrag. Nachtragen in „Letzte Einkäufe“ inline (Stift → Feld, Enter speichert, Esc bzw. ✕ bricht ab); ohne JavaScript öffnet `?betrag=<id>` das Feld. Ausgaben zählen nur Einkäufe mit Betrag; der Zeitraum beginnt frühestens beim ersten Einkauf mit Betrag.

## Quellen

- [TRMNL – 139 $ WLAN-E-Ink-Display (Liliputing)](https://liliputing.com/trmnl-is-a-139-wifi-enabled-e-ink-display-with-open-source-firmware-you-can-also-make-one-from-a-jailbroken-kindle/)
- [TRMNL BYOD/BYOS-Dokumentation](https://docs.trmnl.com/go/diy/byod)
- [TRMNL X (Notebookcheck)](https://www.notebookcheck.net/New-TRMNL-X-larger-waterproof-smart-e-ink-display-launches.1077594.0.html)
- [Claude Code mit Pro- oder Max-Plan (Anthropic-Hilfeartikel)](https://support.claude.com/en/articles/11145838-using-claude-code-with-your-pro-or-max-plan)
- [Seeed reTerminal E1001/E1002 (CNX Software)](https://www.cnx-software.com/2025/09/06/reterminal-e1001-e1002-esp32-s3-monochrome-color-epaper-displays/)

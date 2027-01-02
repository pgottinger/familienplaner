# Familienplaner – Bedrohungsmodell

Dieses Dokument ist das Ergebnis eines Threat Modellings (STRIDE) des aktuellen Stands der App, ihres Betriebs auf dem Raspberry Pi und der Entwicklung (Issue #49). Es ergänzt das [Sicherheitskonzept](sicherheit.md): Dort stehen Schutzbedarf, Maßnahmen und Regeln; hier steht, **wo** diese Maßnahmen heute Lücken haben, belegt mit Datei und Zeile, und als Vorschlag für GitHub-Issues aufbereitet.

## Inhalt

1. [Kurzfazit](#1-kurzfazit)
2. [Umfang und Stand](#2-umfang-und-stand)
3. [Systemüberblick, Vertrauensgrenzen und Datenflüsse](#3-systemüberblick-vertrauensgrenzen-und-datenflüsse)
4. [Werte und Schutzbedarf](#4-werte-und-schutzbedarf)
5. [Angreifermodell](#5-angreifermodell)
6. [STRIDE-Analyse je Vertrauensgrenze](#6-stride-analyse-je-vertrauensgrenze)
7. [Befundliste](#7-befundliste)
8. [Issue-Vorschläge](#8-issue-vorschläge)
9. [Restrisiken und akzeptierte Risiken](#9-restrisiken-und-akzeptierte-risiken)
10. [Das Modell aktuell halten](#10-das-modell-aktuell-halten)

## 1. Kurzfazit

Die Grundarchitektur ist für eine Familien-App solide: kein Port im Internet, Zugang nur über Tailscale (optional Heimnetz), zentrale Anmeldeprüfung in `hooks.server.ts`, gehashte Tokens und PINs, strenge CSP, gehärteter Container, kaum Laufzeit-Abhängigkeiten, Actions per SHA, Geheimnissuche in der CI. Die meisten Bedrohungen aus dem [Sicherheitskonzept](sicherheit.md#2-bedrohungen-und-maßnahmen) sind wirksam abgedeckt.

Es gab aber **einen Befund mit hohem Schweregrad**: Die Sperre nach 5 falschen PINs ließ sich mit **gleichzeitigen Anfragen umgehen** (TM-01, im Test nachgewiesen: 200 parallele Versuche → 161 geprüft, die richtige PIN wurde gefunden). Damit war jede 4-stellige PIN – auch die eines Admins – für jemanden im Tailnet oder (mit Heimnetz-Zugang) im WLAN in kurzer Zeit zu erraten. **Behoben in #93:** Der Versuch wird jetzt vor dem scrypt-Vergleich synchron verbucht, dazu kommt ein globales Limit; die Annahme „im Mittel etwa 10 Tage“ aus dem Sicherheitskonzept gilt wieder.

Dazu kommen **zwei mittlere Befunde** rund um Admin-Rechte: Eine persönliche Anmeldung am Familiengerät bleibt 30 Tage bestehen (TM-02), und Admin-Aktionen brauchen keine erneute PIN, sodass eine übernommene Admin-Sitzung sich dauerhaft festsetzen kann (TM-03). Die übrigen acht Befunde sind niedrig: Härtungen, Abweichungen zwischen Doku und Code, Betrieb.

| Schweregrad | Anzahl | Befunde |
| --- | --- | --- |
| hoch | 1 | TM-01 (behoben in #93) |
| mittel | 2 | TM-02 (behoben in #94), TM-03 (behoben in #95) |
| niedrig | 8 | TM-04 bis TM-11 (TM-04 behoben in #96, TM-05 in #97, TM-06 in #98, TM-07 in #99, TM-08 in #100, TM-10 in #102, TM-11 in #103) |

Empfohlene Reihenfolge: TM-01 sofort (kleine Änderung in `checkPersonPin`, dazu Issue #58; erledigt), dann TM-02 und TM-03, danach die niedrigen nach Gelegenheit.

## 2. Umfang und Stand

- **Datum:** 17.12.2026
- **Stand:** `origin/main`, Commit `337c0a5fc3dcffd884c7bb629367426c7744eba53605be68df6dc04254a9fd27` (SHA-256-Repository; kurz `337c0a5fc3dc`)
- **Geprüft:** `src/hooks.server.ts`, `src/lib/server/auth/**`, `src/lib/kiosk.ts`, alle Form Actions und `+server.ts`-Endpunkte unter `src/routes`, Live-Abgleich (`src/lib/server/events.ts`, `/api/events`), Offline-Abgleich (`/api/einkauf/sync`, `src/lib/server/shopping/sync.ts`), Google-Kalender (`src/lib/server/calendar/`), Service Worker, CSP (`vite.config.ts`), `Dockerfile`, `docker-compose.yml`, `caddy/Caddyfile`, `scripts/` (`update.sh`, `backup.sh`, `status.sh`, `lan-cert.sh`), `.github/` (Workflow, Dependabot), `package.json`, die Dokumente unter `docs/`.
- **Nachtrag 17.12.2026 (Issue #57):** Mit dem Einstellungsmenü liegen Kalender-ID und Schlüssel des Google-Dienstkontos nicht mehr in `.env`/`secrets/`, sondern in der Datenbank (`app_setting`); Admins laden die JSON-Datei in der App hoch. Diagramm, TB4–TB6 und TM-08 sind darauf angepasst; die übrigen Befunde ändern sich dadurch nicht.
- **Issues:** Alle Befunde sind als #93–#103 angelegt (Label `security`), siehe Befundliste.
- **Nachtrag 18.12.2026 (Issue #93):** TM-01 behoben; der Nachweis ist jetzt als Regressionstest eingecheckt (`src/lib/server/auth/login.spec.ts`, „bei gleichzeitigen Anfragen“).
- **Nachtrag 24.12.2026 (Issue #114, Stufe 4):** Der Finanzbereich umfasst jetzt auch Fördermodelle und Vorsorgeverträge (`finanzen/foerdermodelle`, `finanzen/konten/[id]/vorsorge`). Gleiche Schutzschichten wie der übrige Finanzbereich (Hook, Layout, `requireFinance` je Route, Guard-Test, Smoke-Test); neu sind Geburtsdaten und Parameter als JSON, siehe TB1a. Keine neuen Befunde.
- **Nachtrag 26.12.2026 (Issue #153, Stufe 1):** Neu im Finanzbereich ist die Rentenrechnung (`finanzen/rente`) mit Geburtsdaten der Eltern, Art der Krankenversicherung und Nettogehalt. Gleiche Schutzschichten wie der übrige Finanzbereich, keine neuen Schnittstellen nach außen, siehe TB1a. Keine neuen Befunde.
- **Nachtrag 26.12.2026 (Issue #153, Stufe 2):** Szenarien, Vermögensverlauf und Ausprobieren in der Rentenrechnung. Keine neuen personenbezogenen Daten, keine neuen Endpunkte; die Adresse nimmt nur Rentenalter und Sparbetrag aus einer festen Auswahl an. Keine neuen Befunde.
- **Nachtrag 26.12.2026 (Issue #153, Stufe 3):** Steuern und Kassenbeiträge in der Rentenrechnung, dazu Regelwerte je Jahr (öffentliche Zahlen, keine personenbezogenen Daten) und die Angabe, ob die Steuererklärung gemeinsam ist. Die Quellen sind reine Links, die App ruft nichts ab. Gleiche Schutzschichten wie der übrige Finanzbereich, keine neuen Befunde.
- **Nachtrag 30.12.2026 (Issue #222):** Demo-Modus mit eigener Datenbank im Arbeitsspeicher desselben Prozesses. Neue Grenze TB1b zwischen Demo und echten Daten, neue Route `/demo` außerhalb von `(app)`. Keine neuen Befunde.
- **Nicht geprüft:** Tailscale-Admin-Konsole und tatsächliche Zugriffsregeln, Zustand des Pi (Dateirechte, Crontabs, sudoers), Google-Cloud-Projekt, NAS. Diese Punkte stehen als „zu prüfen“ bei den Befunden.
- **Methode:** STRIDE (Spoofing, Tampering, Repudiation, Information Disclosure, Denial of Service, Elevation of Privilege) je Vertrauensgrenze. Befunde nur mit Beleg im Code und nachvollziehbarem Szenario. Schweregrad = Eintrittswahrscheinlichkeit × Auswirkung, jeweils niedrig/mittel/hoch, im Familienkontext bewertet.
- **Nachweis:** TM-01 wurde mit einem kurzen Vitest-Test gegen `createTestDb()` nachgestellt (damals nicht eingecheckt; seit #93 als Regressionstest in `src/lib/server/auth/login.spec.ts` eingecheckt). TM-05 wurde am Quelltext von SvelteKit 3.5 nachvollzogen (`node_modules/@sveltejs/kit/src/runtime/server/respond.js`, Zeilen 304–306), nicht gegen den laufenden Server.

## 3. Systemüberblick, Vertrauensgrenzen und Datenflüsse

```mermaid
flowchart LR
  subgraph Geraete["Geräte der Familie"]
    H["Handy / Laptop<br/>Browser, PWA, Service Worker,<br/>IndexedDB (Einkauf)"]
    K["Familiengerät (Kiosk)<br/>Cookie device, fp_actor"]
  end
  subgraph LAN["Heimnetz (optional)"]
    W["WLAN-Geräte<br/>Gäste, IoT"]
    C["Caddy :443<br/>(Profil lan)"]
  end
  subgraph Tailnet["Tailnet"]
    TS["tailscale serve :443<br/>HTTPS, Zertifikat"]
  end
  subgraph Pi["Raspberry Pi 5"]
    subgraph Ctr["Container familienplaner (read-only, node)"]
      APP["SvelteKit-App :3000<br/>hooks.server.ts, Form Actions,<br/>/api/events (SSE), /api/einkauf/sync"]
    end
    DB[("SQLite /data<br/>Personen, PIN-Hashes,<br/>Sitzungen, Familiendaten,<br/>Google-Schlüssel")]
    SEC[".env"]
    OPS["scripts/ (update, backup,<br/>status, lan-cert), Cron,<br/>backups/, .restic-password"]
  end
  G["Google Calendar API"]
  P["Push-Dienste<br/>Apple, Google, Mozilla, Microsoft"]
  NAS[("NAS<br/>restic-Repository")]
  GH["GitHub<br/>Repository, Actions, Dependabot"]
  NPM["npm-Registry,<br/>Docker Hub, ghcr.io"]

  H -- "HTTPS (TB1/TB3)" --> TS
  K -- "HTTPS (TB2/TB3)" --> TS
  W -- "HTTPS (TB3b)" --> C
  TS -- "HTTP 127.0.0.1:3000" --> APP
  C -- "HTTP Docker-Netz" --> APP
  APP -- "TB4" --> DB
  APP -- "Umgebung" --> SEC
  APP -- "HTTPS, JWT (TB5)" --> G
  APP -- "HTTPS, verschlüsselte Nachricht (TB5b)" --> P
  P -- "Push" --> H
  OPS -- "sqlite3 .backup" --> DB
  OPS -- "restic (TB6)" --> NAS
  GH -- "git fetch (Deploy-Key, TB7)" --> OPS
  NPM -- "npm ci, Basis-Images (TB7)" --> OPS
```

| Grenze | Zwischen | Was fließt | Wer prüft |
| --- | --- | --- | --- |
| TB1 Browser ↔ App | Handy/Laptop einer Person und der App | Login (Person + PIN), Cookie `session`, Form Actions, SSE, Offline-Abgleich | `hooks.server.ts` (Sitzung, zentrale Anmeldeprüfung), SvelteKit (Origin-Prüfung), Fachmodule (Eingaben) |
| TB2 Familiengerät ↔ App | Gemeinsames Gerät und der App | Cookie `device` (400 Tage), `fp_actor` (Personen-ID, vom Client gesetzt) | `hooks.server.ts` Zeilen 75–112, `src/lib/kiosk.ts` |
| TB3 Netz | Tailnet bzw. Heimnetz und dem Pi | HTTPS, terminiert von `tailscale serve` bzw. Caddy | Tailscale-Zugriffsregeln, Gerätesperre; im Heimnetz niemand außer der PIN |
| TB4 App ↔ Datenbank/Dateisystem | Node-Prozess und `/data` | SQL über Drizzle (parametrisiert), Migrationen | Container-Härtung, Dateirechte |
| TB5 App ↔ Google | App und Google Calendar API | Dienstkonto-JWT, Termine lesen/schreiben | Scope `calendar.events`, nur freigegebener Kalender |
| TB5b App ↔ Push-Dienste | App und Push-Dienst des Browsers | verschlüsselte Nachrichten, VAPID-Ausweis | `isPushEndpoint` (nur bekannte Hosts), RFC 8291 |
| TB6 Betrieb | Pi-Nutzer, Cron, sudo, Backups | Updates, Sicherungen, Zertifikate, Geheimnisse | Betriebsskripte, Dateirechte, restic-Verschlüsselung |
| TB7 Lieferkette | GitHub (mit ghcr.io), npm, Docker Hub und dem Pi | Code, Image der App, Abhängigkeiten, Basis-Images | PR + grüne CI, Lockfile, `allowScripts`, Dependabot mit Wartezeit, Actions per SHA |

Wie eine Anfrage im Detail läuft, steht in der [Architektur, Abschnitt 4](architektur.md#4-ablauf-einer-anfrage) und [Abschnitt 10](architektur.md#10-anmeldung-familiengerät-und-sicherheit).

## 4. Werte und Schutzbedarf

Schutzbedarf und Begründung stehen im [Sicherheitskonzept, Abschnitt 1](sicherheit.md#1-schutzbedarf) und werden hier nicht wiederholt. Für dieses Modell besonders wichtig:

- **Zugangsdaten** (PINs, Sitzungs- und Geräte-Tokens) und **Admin-Rechte** – wer Admin ist, kann Personen anlegen, PINs zurücksetzen und Familiengeräte einrichten.
- **Termine** (Vertraulichkeit hoch: wann ist das Haus leer) und der **Google-Schlüssel** (darf Termine schreiben).
- **PINs als Geheimnis außerhalb der App:** Familienmitglieder nutzen erfahrungsgemäß dieselbe PIN auch für Handy oder Karte. Eine erratene oder geknackte PIN schadet also auch außerhalb der App.
- **Stundenpläne und Noten der Kinder** (Issue #66, Vertraulichkeit hoch): Der Plan verrät, wann ein minderjähriges Kind wo und allein unterwegs ist. Gespeichert werden weder Schule noch Lehrkräfte noch Räume.
- **Wertung und Statistik** sind kein Sicherheitswert, aber in der Familie emotional wichtig (Gamification); Manipulation sorgt für Streit.

## 5. Angreifermodell

| Akteur | Zugang | Fähigkeiten | Motiv |
| --- | --- | --- | --- |
| A1 Neugieriges Kind am Familiengerät | Familiengerät, ohne eigene PIN der Eltern | Bedient die Oberfläche, probiert aus | Punkte, Neugier, Eltern-Einstellungen |
| A2 Technisch versiertes Kind/Jugendlicher | eigenes Handy im Tailnet (nur `tcp:443` auf den Pi) bzw. im WLAN | Browser-Entwicklertools, kleine Skripte, `curl` | Admin-Rechte, Eltern-PIN, Punkte |
| A3 Gast im Heimnetz | WLAN (nur mit Heimnetz-Zugang über Caddy) | Browser, ggf. Skripte | Neugier |
| A4 Finder/Dieb eines Handys | entsperrtes oder später entsperrtes Gerät mit Sitzung, solange es im Tailnet ist | Bedienung der App | Daten, Zugang behalten |
| A5 Kompromittiertes Gerät im Tailnet/WLAN | Schadsoftware auf einem Gerät der Familie, IoT-Gerät im WLAN | automatisierte Anfragen | Zugangsdaten, Daten |
| A6 Bösartige Abhängigkeit oder Action | Code im Build, in der CI oder zur Laufzeit | alles, was der Prozess darf | Geheimnisse, Daten, Fuß fassen |
| A7 Fehlbedienung im Betrieb | Pi-Nutzer mit sudo | Konfiguration, Cron, Skripte | keines (Versehen) |
| A8 Angreifer im Internet | keiner (kein offener Port, kein Funnel) | – | – |

Bewusst nicht betrachtet: staatliche Angreifer, Angriffe auf Tailscale oder Google selbst, physische Angriffe auf den Pi im Haus (außer Diebstahl der SD-Karte, siehe TM-08).

## 6. STRIDE-Analyse je Vertrauensgrenze

Legende: ✅ wirksam umgesetzt · ⚠️ Befund (siehe Abschnitt 7) · ➖ akzeptiert (siehe Abschnitt 9)

### TB1 Browser ↔ App

| STRIDE | Bedrohung | Bewertung |
| --- | --- | --- |
| S | PIN einer anderen Person erraten | ✅ Sperre atomar vor dem scrypt-Vergleich, globales Limit 20/min (TM-01, behoben in #93, mit Regressionstest); ➖ kurze PINs (Issue #58) |
| S | Sitzungs-Token stehlen oder erraten | ✅ 24 Byte Zufall, nur SHA-256 in der DB, `httpOnly`, `secure`, `sameSite=lax` (`session.ts`) |
| S | Open Redirect nach dem Login | ✅ `safeRedirectTarget` (`login.ts`) mit Test |
| T | CSRF von fremden Seiten | ✅ Origin-Prüfung von SvelteKit für Formular-Content-Types; JSON-Endpunkt braucht Preflight; `sameSite=lax`; `form-action 'self'` |
| T | Daten anderer Personen ändern (IDOR) | ✅ in der Familie bewusst keine privaten Daten; eigene Einstellungen (Theme, PIN) nutzen `locals.person.id`; ✅ Wertung: fremde Erledigungen nur die Person selbst oder Eltern zurücknehmen (TM-06, #98) |
| T | SQL-Injection | ✅ ausschließlich Drizzle bzw. `sql`-Template |
| R | Abstreiten, wer etwas abgehakt/zurückgenommen hat | ✅ fremde Erledigungen nehmen nur die Person selbst oder Eltern zurück, Offline-Zeitpunkte höchstens 14 Tage zurück (TM-06, #98); ➖ Rücknahme selbst wird nicht protokolliert |
| I | XSS über Inhalte (Rezepte, Google-Termine) | ✅ kein `{@html}`, CSP mit Nonce; Rezept- und Google-Links mit `isWebUrl` (`src/lib/url.ts`; TM-07, behoben in #99) |
| I | Personenliste auf der Login-Seite ohne Anmeldung | ➖ im Tailnet gewollt; im Heimnetz nur mit getrenntem Gäste-/IoT-WLAN, optional nur bekannte Geräte (**TM-10**, #102) |
| I | Persönliche Seiten im HTTP-Cache | ✅ `cache-control: private, no-store`, `Clear-Site-Data` beim Abmelden |
| D | Große Anfragen | ✅ Body-Limit 512 KB, höchstens 500 Sync-Operationen |
| D | Viele SSE-Verbindungen eines angemeldeten Geräts | ➖ (nur angemeldet, Familie) |
| E | Admin-Funktionen ohne Admin | ✅ `requireAdmin()` in jedem `load` und jeder Action unter `einstellungen/personen` und `einstellungen/geraete` |
| E | Übernommene Admin-Sitzung setzt sich dauerhaft fest | ✅ **TM-03** behoben in #95: kritische Admin-Aktionen nur mit eigener PIN, eigene PIN nur mit alter PIN, „Alle abmelden“, Vorfall-Ablauf ergänzt |

### TB1a Kind ↔ Finanzbereich (Issue #114)

Neuer Akteur für diese Grenze: ein neugieriges Kind **mit eigener Anmeldung** (kennt Adressen, probiert URLs, hat ggf. Zugriff auf das Familiengerät und auf ein entsperrtes Eltern-Handy).

| STRIDE | Bedrohung | Bewertung |
| --- | --- | --- |
| S | PIN eines Elternteils raten | ✅ Sperre und globales Limit (TM-01, #93); ✅ zusätzliche Freigabe mit der eigenen PIN (E-3), Fehlversuche zählen zur Sperre; ➖ kurze PINs (#58) |
| S | Entsperrtes Eltern-Handy in Kinderhand | ✅ Freigabe an der Sitzung endet nach 30 Minuten ohne Bedienung (Live-Nachladen zählt nicht); die Seite wechselt dann selbst zur PIN-Abfrage; „Finanzen sperren“ |
| T | Gesperrte Version über einen Umweg ändern (Beginn verschieben, andere Version löschen) | ✅ gesperrte Versionen unveränderlich; Änderungen, die eine andere gesperrte Version entsperren würden, werden abgewiesen |
| T | Kind macht sich zu Eltern | ✅ nur Admin (`requireAdmin`), Rollenwechsel im Protokoll und nur mit der PIN des Admins (TM-03, #95) |
| R | Wer hat exportiert oder geändert | ✅ `fin_audit` ohne Beträge, Anzeige für Eltern |
| I | URL raten, `__data.json`, Actions, Export | ✅ drei Schichten (Hook, Layout, jede Route) mit `finance-guard.spec.ts` und Smoke-Test |
| I | Live-Ereignisse | ✅ `finance` nur an Eltern (`PARENT_ONLY_TOPICS`), Ereignis ohne Daten |
| I | Browser-Cache, Service Worker, Logs | ✅ `no-store`, Finanzseiten nie im Cache (Test), keine Werte in Logs (Test) |
| I | Datenbank-Kopien und lokale Sicherungen | ✅ `backups/` nur für den Nutzer (700/600), Doku korrigiert (**TM-08**, #100); ➖ die Kopien selbst bleiben unverschlüsselt |
| D | Viele Posten oder Versionen | ✅ Obergrenzen im Fachmodul (auch Kredite, Fördermodelle, Fassungen, Kinder je Vertrag) |
| T | Manipulierte Parameter eines Fördermodells (JSON) | ✅ strenge Prüfung beim Speichern und Lesen (`parseSubsidyParams`); ungültige Werte rechnen nicht |
| I | Geburtsdaten (Altersvorsorge, Stufe 4) | ✅ nur am Vertrag im Finanzbereich, nicht an `person`; nicht im Protokoll, nicht in Logs |
| I | Geburtsdaten, Krankenversicherung, Gehalt (Rente, Issue #153) | ✅ nur in `fin_retirement*`, nicht an `person`; nicht im Protokoll (Test), nicht in Logs |
| E | „Wer bist du?“ mit Elternteil am Gerät | ✅ Gerät immer gesperrt (TM-04, #96), auch bei persönlicher Anmeldung dort |

### TB1b Demo ↔ echte Daten (Issue #222)

Akteur: jemand, dem ein Elternteil die Demo zeigt, oder ein Kind an einem Gerät mit offener Demo.

| STRIDE | Bedrohung | Bewertung |
| --- | --- | --- |
| I | Eine Demo-Seite zeigt echte Daten | ✅ Datenbank je Anfrage über `AsyncLocalStorage`, ohne Kontext ein Fehler; Smoke-Test sucht auf jeder Demo-Seite nach echten Namen |
| I | Demo endet unbemerkt, der Browser zeigt wieder echte Daten | ✅ Cookie bleibt, Hinweisseite ohne Datenbank; zurück erst mit Knopf |
| I | Fotos, Live-Ereignisse, „Rückgängig“ der anderen Seite | ✅ eigener Ordner und Bus, Schlüssel je Datenbank |
| I | Echte Seiten aus dem Offline-Speicher | ✅ beim Umschalten gelöscht (`Clear-Site-Data`), Demo-Antworten nie gespeichert |
| T | Änderung landet nach dem Umschalten auf der falschen Seite (zweiter Tab, Offline-Warteschlange) | ✅ andere Tabs laden neu; Wartendes wird vor dem Start übertragen, sonst kein Start |
| E | Kind startet die Demo und kommt an Elternrechte | ✅ Start nur für Eltern, nicht am Familiengerät; Rechte gelten nur in der Demo-Datenbank |
| E | Über „Beenden“ zur echten Sitzung des Elternteils | ➖ wie bei jedem entsperrten Eltern-Handy; die Finanzen sind gesperrt |
| D | Speicher voll durch die Demo | ✅ eine gemeinsame Demo, Grenze für Fotos, Ende nach 4 Stunden ohne Nutzung |

### TB2 Familiengerät ↔ App

| STRIDE | Bedrohung | Bewertung |
| --- | --- | --- |
| S | Am Gerät als jemand anderes handeln („Wer bist du?“ ohne PIN) | ➖ bewusste Entscheidung (#12, #65) |
| S/E | Persönliche Anmeldung eines Elternteils bleibt am Gerät aktiv | ✅ **TM-02** behoben in #94: 15 min ohne Aktivität, höchstens 1 h, Hinweis in der Kopfzeile |
| E | Gewählte Person ist Admin → Admin-Rechte am Gerät | ✅ `actorPerson` liefert immer `isAdmin: false` und Rolle Kind (TM-04, behoben in #96); dazu Sperre von `einstellungen` und `finanzen` am Gerät (403) |
| T | Änderungen, bei denen die Person zählt, ohne Auswahl | ✅ 409 in `hooks.server.ts`, Entscheidung über Route-ID und Action (TM-05, behoben in #97, mit Smoke-Test für kodierte Pfade) |
| I | Einstellungen am Gerät lesen | ✅ Layout leitet um, Schreiben 403 |
| D | Gerät durch „Gerät abmelden“ entfernen | ✅ nur mit PIN einer Admin-Person, Fehlversuche zählen zur Sperre (TM-11, behoben in #103) |
| S | Geräte-Token stehlen | ✅ nur Hash gespeichert, `httpOnly`; Admin kann Geräte entfernen |

### TB3 Netz (Tailnet, Heimnetz)

| STRIDE | Bedrohung | Bewertung |
| --- | --- | --- |
| S | Fremdes Gerät im Tailnet | ✅ Zugriffsregeln (Kinder nur `tcp:443`), 2FA der Konten, Geräteliste prüfen; Device Approval/Tailnet Lock optional ([setup.md 2.5](setup.md#25-zusätzliche-absicherung-falls-im-plan-enthalten)) |
| I | Mitlesen | ✅ HTTPS bis zum Pi, HSTS; App nur an `127.0.0.1` |
| I/E | Öffentliche Freigabe per Funnel | ✅ ausdrücklich verboten, `tailscale serve status` prüfen |
| S/I | Jedes WLAN-Gerät erreicht die App (Caddy) | ✅ Voraussetzung getrenntes Gäste-/IoT-WLAN, optional `LAN_ALLOWED_IPS` (**TM-10**, #102) |

### TB4 App ↔ Datenbank und Dateisystem

| STRIDE | Bedrohung | Bewertung |
| --- | --- | --- |
| T | Code im Container verändern | ✅ `read_only`, Code root-eigen, Nutzer `node`, `cap_drop: ALL`, `no-new-privileges` |
| I | Google-Schlüssel aus dem Container | ✅ nur lesend gemountet, nicht im Image (`.dockerignore`); lesbar für den App-Prozess (nötig) |
| I | PINs aus einer Kopie der Datenbank | ➖ kurze PINs aus einer Kopie in Minuten herauszufinden – Hinweis gegen Wiederverwendung an der PIN-Eingabe und in der Hilfe (**TM-08**, #100); Pepper offen |
| T | Fehlerhafte Migration | ✅ Backup vor Update, automatisches Zurückrollen (`update.sh`) |
| D | Speicher voll durch Foto-Uploads (Anhänge, Issue #67) | ✅ nur angemeldet; 5 MB je Datei (`BODY_SIZE_LIMIT` 6 MB), 10 je Ziel, 2 GB insgesamt; Löschfristen und täglicher Aufräumjob; `status.sh` warnt ab 1 GB |
| T/E | Untergeschobene Datei (HTML, SVG mit Skript) als „Foto“; Pfad aus der Anfrage | ✅ Typ an den ersten Bytes, nur JPEG/PNG/WebP; Auslieferung mit gespeichertem Typ, `nosniff` und CSP `sandbox`; Dateiname nur aus der UUID der Datenbank |
| I | Fotos von Schreiben in Backups und im Browser-Cache | ✅ restic verschlüsselt; `private, no-store`; ohne JavaScript bleiben EXIF-Daten (z. B. GPS) in der Datei – akzeptiert (Familie) |

### TB5 App ↔ Google

| STRIDE | Bedrohung | Bewertung |
| --- | --- | --- |
| S | Fremder nutzt den Dienstkonto-Schlüssel | ✅ Schlüssel nur in der Datenbank auf dem Pi (und im verschlüsselten Backup), hochladen nur Admins, nie an den Browser; Scope `calendar.events`, nur ein freigegebener Kalender; Vorfall-Ablauf vorhanden |
| T | Manipulierte Termine (z. B. von anderen Kalender-Berechtigten) | ✅ Ausgabe maskiert, Termin-IDs per `encodeURIComponent`; `htmlLink` nur http(s) (TM-07, behoben in #99) |
| I | Schlüssel in Logs/Fehlermeldungen | ✅ `google.ts` übernimmt den Inhalt nie in Meldungen |
| D | Google nicht erreichbar | ✅ Zeitlimit 15 s, Fehlerstatus in der App, Cache in SQLite |
| – | SSRF über Nutzereingaben | ✅ der Server ruft nur Google und die Push-Dienste (TB5b) auf; Rezept-Links werden nicht abgerufen |

### TB5b App ↔ Push-Dienste (Issue #234)

| STRIDE | Bedrohung | Bewertung |
| --- | --- | --- |
| S | Fremder schickt Nachrichten im Namen der App | ✅ braucht Adresse und Schlüssel des Geräts **und** `push.vapidKey`; alles nur in der Datenbank |
| S | Nachrichten gehen nach einem Personenwechsel an das falsche Gerät | ✅ Anmeldung hängt an der Sitzung (`cascade`), jede Adresse gehört höchstens einer |
| T | Nachricht führt beim Antippen auf eine fremde Seite | ✅ der Service Worker öffnet nur Pfade der App (`appPath`) |
| I | Push-Dienst liest mit | ✅ Ende-zu-Ende verschlüsselt; sichtbar bleiben Zeitpunkt und Empfängergerät |
| I | Titel auf dem Sperrbildschirm, auch auf einem verlorenen Handy | akzeptiert; PIN zurücksetzen beendet die Nachrichten |
| I | Adressen, Titel oder Namen in Logs | ✅ nur die Art des Fehlers (Test) |
| D | Push-Dienst nicht erreichbar | ✅ Zeitlimit 10 s, Speichern wartet nie darauf, Warnung auf der Statusseite |
| – | SSRF über die vom Browser gemeldete Adresse | ✅ nur `https` und bekannte Hosts, keine Weiterleitungen |

### TB6 Betrieb auf dem Pi, Backups, Geheimnisse

| STRIDE | Bedrohung | Bewertung |
| --- | --- | --- |
| E | Vom Nutzer änderbares Skript läuft als root | ⚠️ **TM-09** (`lan-cert.sh` per root-Crontab) |
| I | Unverschlüsselte Datenbank-Kopien | ✅ `backups/` mit 700, Sicherungen mit 600 (`update.sh`), `backup.sh` mit `umask 077` (**TM-08**, #100) |
| I | Geheimnisse im Container oder Image | ✅ `backup.env`, `.restic-password` bewusst außerhalb von `.env`; `.dockerignore` |
| T/D | Kompromittierter Pi löscht auch die Backups | ➖ Issue #73 (zweite Kopie außer Haus) |
| E | Docker-Gruppe = root | ✅ Nutzer nicht in `docker`, Skripte brechen mit sudo ab (`update.sh`, `backup.sh`) |
| D | Update bricht die App | ✅ Healthcheck und Zurückrollen in `update.sh` |

### TB7 CI/CD und Abhängigkeiten

| STRIDE | Bedrohung | Bewertung |
| --- | --- | --- |
| T | Kompromittiertes npm-Paket | ✅ eine Laufzeit-Abhängigkeit, Lockfile, `npm ci`, `allowScripts`, `--ignore-scripts` im Image, Dependabot-Wartezeit, `npm audit` |
| T | Verschobener Action-Tag | ✅ Actions per Commit-SHA, Anbieter-Allowlist, `permissions: contents: read` (Ausnahmen: Job „Release“, führt keinen Code aus dem Repository aus; Job „Image veröffentlichen“, nur `packages: write` auf `main`) |
| I | Geheimnisse in CI oder Repository | ✅ keine Repository-Secrets, Geheimnissuche in jeder CI |
| T | Manipulierter Stand auf `main` kommt als Image auf den Pi | ➖ keine Signaturprüfung in `update.sh` (siehe [sicherheit.md, Abschnitt 6](sicherheit.md#6-github-repository)) |
| T | Basis-Image ändert sich | ➖ schwebende Tags bewusst (Sicherheitsupdates), offizielle Images |

## 7. Befundliste

| ID | Titel | STRIDE | Schweregrad | Beleg | Empfehlung |
| --- | --- | --- | --- | --- | --- |
| TM-01 (#93) | PIN-Sperre lässt sich mit gleichzeitigen Anfragen umgehen – **behoben in #93** | S, E | **hoch** | `src/lib/server/auth/login.ts:50-69`, `src/routes/login/+page.server.ts:44` | Fehlversuch vor dem scrypt-Vergleich synchron verbuchen bzw. Prüfungen je Person serialisieren; Regressionstest |
| TM-02 (#94) | Persönliche Anmeldung am Familiengerät bleibt 30 Tage aktiv – **behoben in #94** | S, E | **mittel** | `src/hooks.server.ts:75`, `src/routes/login/+page.server.ts:17-18, 52-53`, `src/lib/server/auth/session.ts:10`, `src/lib/components/KioskShell.svelte:190-196` | Sitzungen am Familiengerät kurz und ohne Verlängerung, automatisch zurück in den Kioskmodus |
| TM-03 (#95) | Admin-Aktionen ohne erneute PIN; übernommene Sitzung kann sich festsetzen – **behoben in #95** | E, S | **mittel** | `src/routes/(app)/einstellungen/geraete/+page.server.ts:27-36`, `.../personen/[id]/+page.server.ts:67-80`, `.../personen/neu/+page.server.ts:14-27`, `docs/sicherheit.md` Abschnitt 8 | PIN der handelnden Admin-Person für kritische Aktionen; Vorfall-Ablauf ergänzen |
| TM-04 (#96) | „Wer bist du?“ übernimmt das Admin-Flag der gewählten Person – **behoben in #96** | E | niedrig | `src/lib/server/auth/devices.ts:113-116`, `src/hooks.server.ts:85, 96-98` | `actorPerson` liefert immer `isAdmin: false`; Test |
| TM-05 (#97) | Kiosk-Regel prüft den rohen statt den dekodierten Pfad – **behoben in #97** | T | niedrig | `src/lib/kiosk.ts:62-64`, `src/hooks.server.ts:106` | Entscheidung über `event.route.id` statt `url.pathname`; Test mit kodiertem Pfad |
| TM-06 (#98) | Wertung: fremde Erledigungen spurlos zurücknehmbar, Zeitpunkte rückdatierbar – **behoben in #98** | T, R | niedrig | `src/lib/server/chores/index.ts:591-594, 622-626`, `src/lib/server/todos/items.ts:193-194`, `src/lib/server/shopping/sync.ts:114, 167` | Rücknahme protokollieren oder einschränken; Untergrenze für `at` |
| TM-07 (#99) | Google-Link (`htmlLink`) ohne Protokollprüfung – **behoben in #99** | T, I | niedrig | `src/lib/server/calendar/sync.ts:104`, `src/lib/components/CalendarEventDetails.svelte:150`, `src/routes/(app)/kalender/termin/[id]/bearbeiten/+page.svelte:99` | Beim Abgleich mit `isWebUrl` prüfen (Regel aus sicherheit.md) |
| TM-08 (#100) | PIN-Hashes in Datenbank-Kopien in Minuten knackbar; lokale Sicherungen offen lesbar – **behoben in #100** (ohne Pepper) | I | niedrig | `src/lib/server/auth/pin.ts:4, 11`, `scripts/update.sh:121-126`, `docs/sicherheit.md` Abschnitt 2 | Doku korrigieren, `backups/` nur für den Nutzer, optional Pepper aus `.env` |
| TM-09 (#101) | `lan-cert.sh` per root-Crontab führt vom Nutzer änderbaren Code als root aus | E | niedrig | `docs/setup.md:299`, `scripts/lan-cert.sh:18-21, 25-27` | Keine Repo-Skripte als root; sudoers-Regel nur für genau `tailscale cert` oder root-eigenes Skript |
| TM-10 (#102) | Heimnetz-Zugang macht Login und Personenliste für jedes WLAN-Gerät erreichbar – **behoben in #102** | S, I | niedrig | `docker-compose.yml:55`, `docs/setup.md:245, 308`, `src/routes/login/+page.server.ts:21-26` | Nur mit getrenntem Gäste-/IoT-WLAN nutzen; erst nach TM-01; ggf. Caddy auf bekannte Adressen begrenzen |
| TM-11 (#103) | Jeder am Familiengerät kann das Gerät abmelden (= löschen) – **behoben in #103** | D | niedrig | `src/routes/logout/+page.server.ts:26-30`, `src/lib/components/KioskShell.svelte:197-209` | Gerät nur mit Admin-PIN abmelden |

### TM-01 PIN-Sperre lässt sich mit gleichzeitigen Anfragen umgehen (hoch) – #93

**Beleg:** `checkPersonPin` (`src/lib/server/auth/login.ts`) prüft die Sperre in Zeile 50–51 **vor** dem asynchronen scrypt-Vergleich (Zeile 53) und verbucht den Fehlversuch erst danach (Zeile 62–69). Alle Anfragen, die vor dem Verbuchen des fünften Fehlversuchs eintreffen, passieren die Sperrprüfung. Der Kommentar „Zähler frisch lesen, falls parallel ein anderer Versuch lief“ behebt nur das Zählen, nicht die Prüfung.

**Nachweis:** Test mit `createTestDb()`: 200 gleichzeitige Aufrufe mit den PINs 4600–4799 (richtig: 4711). Ergebnis: 1× `ok`, 160× `wrong`, 39× `locked` – 161 PINs wurden tatsächlich geprüft statt 5, die richtige wurde gefunden. Über HTTP hängt die Zahl der durchgelassenen Versuche je Sperrfenster davon ab, wie viele Anfragen der Angreifer gleichzeitig ins Fenster bekommt (scrypt läuft im libuv-Threadpool mit 4 Threads, also dauert schon das Verbuchen der ersten 5 Fehlversuche ca. 100 ms und mehr). **Zu prüfen:** genaue Rate über `tailscale serve`.

**Szenario:** A2 (Jugendlicher im Tailnet, `tcp:443` auf den Pi erlaubt) oder A3/A5 im WLAN (mit Heimnetz-Zugang) schickt je Person ein paar hundert gleichzeitige Login-Anfragen, alle 15 Minuten wiederholt. Eine 4-stellige PIN (10 000 Möglichkeiten) fällt so in Minuten bis wenigen Stunden statt in den angenommenen ~10 Tagen – auch die eines Admins. Die Sperre zeigt dem Opfer erst danach etwas an.

**Schweregrad hoch:** Wahrscheinlichkeit mittel (braucht Tailnet- oder WLAN-Zugang und ein kleines Skript; Motiv bei Jugendlichen realistisch), Auswirkung hoch (Admin-Übernahme; PIN oft auch anderswo genutzt). Der Befund hebelt die wichtigste Schutzmaßnahme der App aus.

**Empfehlung:**
1. Den Fehlversuch **vor** dem scrypt-Vergleich synchron reservieren (in einer Transaktion: Sperre prüfen, `failedAttempts + 1` schreiben, bei Erreichen des Limits `lockedUntil` setzen) und bei richtiger PIN zurücksetzen. Da `better-sqlite3` synchron ist, ist das ohne Sperren atomar. Alternativ je Person höchstens eine laufende Prüfung (Map von Promises).
2. Zusätzlich ein globales Limit für Login-Versuche (z. B. höchstens 20 je Minute für alle Personen zusammen), damit auch verteilte Versuche über mehrere Personen begrenzt sind.
3. Regressionstest: viele gleichzeitige Versuche → höchstens 5 werden geprüft.
4. Danach die Rechnung in [sicherheit.md, Abschnitt 9](sicherheit.md#9-restrisiken-und-offene-punkte) und Issue #58 (längere Admin-PINs, wachsende Sperrzeit) neu bewerten. #58 behebt TM-01 **nicht**.

**Behoben in #93 (18.12.2026):**
- `checkPersonPin` prüft die Sperre und verbucht den Versuch als Fehlversuch synchron in einer Transaktion **vor** dem scrypt-Vergleich (`reserveAttempt` in `login.ts`); der fünfte reservierte Versuch setzt sofort `lockedUntil`. Bei richtiger PIN werden Zähler und Sperre zurückgesetzt. Damit werden je Sperrfenster höchstens 5 PINs geprüft, egal wie viele Anfragen gleichzeitig kommen.
- Globales Limit: höchstens 20 PIN-Prüfungen je Minute für alle Personen zusammen (gleitendes Fenster im Speicher); darüber `reason: 'locked'` und HTTP 429, ohne den Zähler der Person zu erhöhen.
- Regressionstest: 200 gleichzeitige Versuche (4600–4799, richtig 4711) → 4× `wrong`, 196× `locked`, keine Anmeldung; dazu Tests für die richtige PIN unter den ersten 5 und für das globale Limit.
- Neubewertung: Die Rechnung „im Mittel etwa 10 Tage je 4-stelliger PIN“ gilt wieder (sicherheit.md, Abschnitt 9). #58 bleibt sinnvoll, weil die Sperrzeit nicht wächst und das Raten über mehrere Personen verteilt schneller zu irgendeiner PIN führt (5 Personen: im Mittel ~3,5 Tage; das globale Limit ist unterhalb von ~60 Personen nur eine Zusatzsicherung); mit dem Rollenmodell aus #114 sollte die Mindestlänge 6 für Eltern statt nur für Admins gelten. Aussperren: Das globale Limit wird nur von Prüfungen bei existierenden, nicht gesperrten Personen verbraucht; ein Angreifer belegt höchstens 5 × Personenzahl Plätze je 15 Minuten und blockiert andere Anmeldungen so höchstens etwa 1 Minute je 15 Minuten, während die angegriffenen Personen ohnehin gesperrt sind. Unterhalb von ~60 Personen verschlimmert das Limit das Aussperren also praktisch nicht (siehe Abschnitt 9).

### TM-02 Persönliche Anmeldung am Familiengerät bleibt 30 Tage aktiv (mittel) – #94

**Behoben in #94:** Login mit gültigem Geräte-Cookie legt eine an das Gerät gebundene Sitzung an (`session.device_id`, `max_expires_at`): 15 Minuten ohne Aktivität, höchstens 1 Stunde. Als Aktivität zählen nur Änderungen, echte Seitenaufrufe und ein ausdrücklicher Touch bei Bedienung (`POST /api/sitzung`), nicht das Neuladen nach Live-Ereignissen. Ältere normale Sitzungen werden beim ersten Aufruf mit Geräte-Cookie ebenfalls gebunden, und eine gebundene Sitzung gilt nur zusammen mit dem Cookie ihres Geräts. Danach greift wieder der Kioskmodus. Unter der Kopfzeile steht „Am Familiengerät persönlich angemeldet als … – Abmelden“; mit JavaScript meldet die Seite nach 15 Minuten ohne Bedienung selbst ab. Tests in `session.spec.ts`, Smoke-Test „Familiengerät“. Der Befund bleibt zur Nachvollziehbarkeit stehen.

**Beleg:** Am Familiengerät gibt es „Persönlich anmelden“ (`KioskShell.svelte:190-196`). Die Login-Action legt eine ganz normale Sitzung an (`login/+page.server.ts:52-53`, Laufzeit 30 Tage gleitend, `session.ts:10`). Sobald eine Personen-Sitzung besteht, wird das Geräte-Cookie gar nicht mehr ausgewertet (`hooks.server.ts:75`): keine Kiosk-Regeln, Einstellungen offen, bei Eltern die Admin-Funktionen.

**Szenario:** Ein Elternteil meldet sich am Küchentablet persönlich an (z. B. um eine Person anzulegen) und vergisst das Abmelden. A1 (Kind) hat danach bis zu 30 Tage – bei Nutzung unbegrenzt – die Rechte des Elternteils: Personen anlegen/löschen, PINs zurücksetzen, Familiengeräte verwalten, alles „als Mama“ abhaken.

**Schweregrad mittel:** Wahrscheinlichkeit mittel (Vergessen ist alltäglich, es gibt keine Erinnerung), Auswirkung mittel (Admin-Rechte innerhalb der Familie; keine zusätzlichen Daten, da ohnehin alles sichtbar ist).

**Empfehlung:** Wird beim Login ein gültiges Geräte-Cookie mitgeschickt, die Sitzung als „am Familiengerät“ markieren: kurze Laufzeit (z. B. 15 Minuten Inaktivität, höchstens 1 Stunde), keine gleitende Verlängerung über diese Grenze, danach automatisch zurück in den Kioskmodus; deutlicher Hinweis „Persönlich angemeldet als … – Abmelden“ in der Kopfzeile.

### TM-03 Admin-Aktionen ohne erneute PIN; übernommene Sitzung kann sich festsetzen (mittel) – #95, behoben

**Beleg:** Wer eine Admin-Sitzung hat, kann ohne PIN-Eingabe
- diesen Browser als Familiengerät einrichten (`einstellungen/geraete/+page.server.ts:27-36`) – das Geräte-Token gilt 400 Tage und ist von Personen-Sitzungen unabhängig,
- neue Personen mit Admin-Recht anlegen (`einstellungen/personen/neu/+page.server.ts:14-27`),
- die PIN jeder Person, **auch die eigene**, ohne alte PIN zurücksetzen (`einstellungen/personen/[id]/+page.server.ts:67-80`); dabei werden alle anderen Sitzungen beendet, die eigene bleibt.

Der Vorfall-Ablauf „Handy verloren“ ([sicherheit.md, Abschnitt 8](sicherheit.md#8-vorfälle)) sieht nur „Gerät aus Tailscale entfernen, PIN zurücksetzen“ vor. Ein PIN-Reset beendet weder Familiengeräte noch entfernt er neu angelegte Personen.

**Szenario:** A4 findet ein entsperrtes Eltern-Handy (oder A1/A2 nutzt TM-02 bzw. TM-01). In einer Minute: Familiengerät auf dem eigenen Browser einrichten, zweite Admin-Person anlegen, PIN des echten Admins zurücksetzen – der Eigentümer ist ausgesperrt, der Angreifer behält Zugang, solange er das Netz erreicht. Der Ablauf aus Abschnitt 8 räumt das nicht auf. Entfernen des Handys aus Tailscale schneidet ihn ab, nicht aber ein Familiengerät oder eine Person, die er auf einem anderen Gerät im Tailnet/WLAN eingerichtet hat.

**Schweregrad mittel:** Wahrscheinlichkeit niedrig bis mittel (braucht eine Admin-Sitzung, siehe TM-01/TM-02), Auswirkung hoch (dauerhafte Admin-Übernahme).

**Empfehlung:**
1. Für kritische Admin-Aktionen (Person anlegen, Admin-Recht ändern, PIN zurücksetzen, Person löschen, Familiengerät einrichten) die PIN der handelnden Person abfragen (mit derselben Sperrlogik wie beim Login); die eigene PIN nur über „PIN ändern“ mit alter PIN.
2. Vorfall-Ablauf ergänzen: Personen- und Geräteliste prüfen, unbekannte Familiengeräte und Personen entfernen; optional eine Admin-Aktion „Alle Sitzungen und Geräte abmelden“.

**Behoben in #95:** Person anlegen, Rolle oder Admin-Recht ändern, PIN einer anderen Person zurücksetzen, Person löschen und Familiengerät einrichten verlangen die PIN der handelnden Person (Feld `adminPin`, `confirmAdminPin()` in `src/lib/server/auth/persons.ts` über `checkPersonPin`, Fehlversuche zählen zur Sperre). Rolle und Admin-Recht stehen in einem eigenen Formular (`?/rights`); „Daten speichern“ (`?/update`) lässt die Rechte immer unverändert, auch wenn die Felder mitgeschickt werden (Smoke-Test). Die eigene PIN lässt sich in der Personenverwaltung nicht mehr zurücksetzen, nur unter „Mein Konto“ mit der alten PIN. Neu ist „Alle abmelden“ unter Einstellungen → Familiengeräte (mit PIN): entfernt alle Familiengeräte und beendet alle Sitzungen außer der eigenen (`signOutEverywhere` in `devices.ts`). Der Vorfall-Ablauf in [sicherheit.md, Abschnitt 8](sicherheit.md#8-vorfälle) nennt jetzt Personen- und Geräteliste und „Alle abmelden“. Tests in `persons.spec.ts`, Smoke-Test für fehlende und falsche PIN.

### TM-04 „Wer bist du?“ übernimmt das Admin-Flag der gewählten Person (niedrig) – #96

**Beleg:** `actorPerson` (`devices.ts:113-116`) gibt die volle Person inkl. `isAdmin` zurück; `hooks.server.ts:96-98` setzt sie als `locals.person`. Dass am Familiengerät trotzdem keine Admin-Funktion erreichbar ist, hängt allein an der Präfix-Prüfung `routeId.startsWith('/(app)/einstellungen')` (`hooks.server.ts:85`) und daran, dass `requireAdmin` heute nur unter `einstellungen` vorkommt.

**Szenario:** Eine künftige Admin-Funktion außerhalb von `/einstellungen` (z. B. „Wertung zurücksetzen“ unter `/statistik` oder Wochenaufgaben-Verwaltung nur für Eltern) wäre am Familiengerät für jeden nutzbar, der im „Wer bist du?“-Dialog einen Elternteil wählt – ohne PIN.

**Schweregrad niedrig:** heute nicht ausnutzbar (Wahrscheinlichkeit niedrig), Auswirkung mittel. Es ist eine fragile Invariante.

**Empfehlung:** In `actorPerson` immer `isAdmin: false` setzen (gewählt ist nicht angemeldet) und mit einem Test absichern; in den [Sicherheitsregeln](sicherheit.md#7-sicherheitsregeln-für-neue-features) festhalten.

**Behoben in #96** (mit Stufe 0 von #114, Rollen Eltern/Kind): `actorPerson` liefert immer `isAdmin: false` und `role: 'child'` (Test in `devices.spec.ts`). Zusätzlich sperrt `hooks.server.ts` den Finanzbereich am Familiengerät unabhängig von der Auswahl (403, auch für einen gewählten Elternteil; Smoke-Test). Die Regel steht in den Sicherheitsregeln für neue Features.

### TM-05 Kiosk-Regel prüft den rohen statt den dekodierten Pfad (niedrig) – #97

**Beleg:** `needsActor` (`kiosk.ts:62-64`) vergleicht `url.pathname` mit Mustern wie `^\/todos(\/[^/]+){0,2}$`. SvelteKit wählt die Route dagegen anhand des **dekodierten** Pfads (`respond.js:304-306` in `@sveltejs/kit` 3.5); `event.url.pathname` bleibt kodiert. Eine Anfrage an `/to%64os/<id>?/toggle` trifft die Route `/(app)/todos/[id]`, aber nicht das Muster – `hooks.server.ts:106` verlangt dann keine Auswahl.

**Wirkung heute:** Die Action läuft mit dem Platzhalter (Geräte-ID als Personen-ID). Bei `toggle`, `done`, `take` und `rate` schlägt das Schreiben an den Fremdschlüsseln auf `person` fehl (500, Transaktion zurückgerollt). `finish` speichert ohne Person – das erlaubt der Offline-Abgleich am Gerät ohnehin. Es entsteht also heute kein Schaden, die Schutzregel ist aber umgehbar. **Zu prüfen:** ob `tailscale serve` und Caddy kodierte Pfade unverändert weitergeben.

**Schweregrad niedrig:** Wahrscheinlichkeit niedrig (braucht Handarbeit am Familiengerät), Auswirkung niedrig (fail-safe durch Fremdschlüssel).

**Empfehlung:** Die Entscheidung auf `event.route.id` plus Action-Namen stützen (statt auf den URL-Pfad), die Liste in `kiosk.ts` entsprechend auf Route-IDs umstellen; Test mit kodiertem Pfad und mit Schrägstrich am Ende.

**Behoben in #97:** `ACTOR_ACTIONS` in `src/lib/kiosk.ts` ist nach Route-IDs geordnet (`/(app)/todos/[id]` → `toggle` …); der Hook entscheidet mit `routeNeedsActor(event.route.id, formActionName(event.url))`, also über die Route, die SvelteKit aus dem dekodierten Pfad gewählt hat. Den Action-Namen liest SvelteKit selbst aus `url.searchParams` (dekodiert), der Hook ebenso. `needsActor(url)` gibt es nur noch für `KioskShell` (Nachfrage vor dem Absenden); es bildet die Route-IDs auf den dekodierten Pfad ab. Beim Umbau wurden alle bisherigen Muster mit den Routen abgeglichen (auch Schule und Finanzen): Die neun Route-IDs decken genau die Routen ab, die die bisherigen Muster mit diesen Actions trafen. Tests in `kiosk.spec.ts`: alle bisherigen Fälle über Route-ID und URL, kodierter Pfad, kodierte Action, Schrägstrich am Ende; jede gelistete Route und Action existiert, und jede Route unter `(app)` mit einer Action dieser Namen steht in der Liste. Smoke-Test „Familiengerät“: `/to%64os/<liste>/<eintrag>?/toggle` und `?/%74oggle` ohne Auswahl → 409, mit Schrägstrich am Ende → 308 (SvelteKit leitet vor dem Hook um, die Action läuft nicht). Der Befund bleibt zur Nachvollziehbarkeit stehen.

### TM-06 Wertung: fremde Erledigungen spurlos zurücknehmbar, Zeitpunkte rückdatierbar (niedrig) – #98

**Beleg:**
- Jede Person (und das Familiengerät mit beliebiger Auswahl) kann eine von jemand anderem erledigte Wochenaufgabe wieder öffnen; dabei wird der Wertungseintrag gelöscht (`chores/index.ts:591-594` → `unlogChoreDone`). Ebenso Todos (`todos/items.ts:193-194`). „Abgeben“ entfernt die Übernahme unabhängig davon, wer übernommen hat (`chores/index.ts:622-626`).
- Der Offline-Abgleich übernimmt den Zeitpunkt vom Gerät, begrenzt ihn aber nur nach oben (`shopping/sync.ts:114, 167`); ein Einkaufsabschluss lässt sich so beliebig weit zurückdatieren (Punkte und Ausgaben in alten Zeiträumen).

**Szenario:** A2 nimmt die erledigten Aufgaben des Geschwisterkinds zurück und hakt sie selbst ab; die Statistik zeigt keine Spur davon.

**Schweregrad niedrig:** Wahrscheinlichkeit mittel, Auswirkung niedrig (kein Sicherheitswert, aber Vertrauen in die Wertung).

**Empfehlung:** Zurücknehmen fremder Erledigungen entweder nur der Person selbst und Admins erlauben oder als eigenes Ereignis protokollieren („von X zurückgenommen“); `at` im Abgleich auf z. B. höchstens 14 Tage zurück begrenzen.

**Behoben in #98:**
- **Einschränken statt protokollieren** (Entscheidung des Nutzers): Eine von jemand anderem erledigte Wochenaufgabe bzw. ein erledigtes Todo darf nur die Person selbst oder ein Elternteil wieder öffnen (`mayUndoFor` in `src/lib/score/undo.ts`; Eltern = Rolle `parent`, Admin setzt sie voraus). Ebenso darf eine Übernahme nur abgeben, wer übernommen hat, oder ein Elternteil. Geprüft wird im Fachmodul in derselben Transaktion (`setOccurrenceDone`, `setOccurrenceTaken`, `setDone` liefern `forbidden`), die Actions antworten mit 403 und einer deutschen Meldung. Erledigungen ohne Person (z. B. Person gelöscht) darf jeder zurücknehmen. Am Familiengerät liefert `actorPerson` immer die Rolle Kind (TM-04): Dort nimmt nur die Person selbst zurück; Eltern nach persönlicher Anmeldung. Die Oberfläche sperrt den Abhak-Kreis für Unberechtigte (blass, Grund im `title`) bzw. blendet „Wieder öffnen“ auf der Aufgabenseite aus; am Familiengerät entscheidet der Server nach „Wer bist du?“.
- **Rückdatierung:** Der Offline-Abgleich übernimmt Zeitpunkte vom Gerät höchstens `MAX_BACKDATE_DAYS` = 14 Tage zurück (`clampClientTime`); ältere Werte werden auf die Grenze gesetzt statt verworfen, damit ein lange offline gewesenes Handy nichts verliert. Die Konfliktregel beim Zurücknehmen eines Hakens vergleicht weiter mit dem ungekürzten Zeitpunkt. Andere Stellen, an denen die Wertung einen Zeitpunkt vom Gerät übernimmt, gibt es nicht.
- Tests in `undo.spec.ts`, `chores.spec.ts`, `todos.spec.ts` und `sync.spec.ts`. Der Befund bleibt zur Nachvollziehbarkeit stehen.

### TM-07 Google-Link (`htmlLink`) ohne Protokollprüfung (niedrig) – #99

**Beleg:** `htmlLink` aus der Google-Antwort wird ungeprüft gespeichert (`calendar/sync.ts:104`) und als `href` ausgegeben (`CalendarEventDetails.svelte:150`, `kalender/termin/[id]/bearbeiten/+page.svelte:99`). Das [Sicherheitskonzept](sicherheit.md#eingaben-und-ausgaben) sagt: „Links aus Daten (Rezept-Quelle, Google-Termin) nur mit `http:`/`https:`“ – für Rezepte ist das umgesetzt (`meals/validate.ts`, `isWebUrl`), für Google nicht.

**Szenario:** Google setzt `htmlLink` selbst; Kalender-Berechtigte können ihn nicht ändern. Relevant wird die fehlende Prüfung nur, wenn die Antwort nicht von Google stammt (z. B. künftig ein anderer Kalender-Anbieter oder eine manipulierte Schlüsseldatei mit fremder `token_uri`, über die aber nur das Token, nicht die Termine kommen). Ein `javascript:`-Link würde zusätzlich von der CSP (`script-src` ohne `unsafe-inline`) blockiert.

**Schweregrad niedrig:** Wahrscheinlichkeit sehr niedrig, Auswirkung niedrig (CSP als zweite Linie). Abweichung zwischen Regel und Code.

**Empfehlung:** `isWebUrl` in ein gemeinsames Modul verschieben und beim Kalender-Abgleich anwenden (sonst `null`); Test.

**Behoben in #99:** `isWebUrl` und `webUrlOrNull` liegen jetzt in `src/lib/url.ts` (rein, auf Client und Server nutzbar; Tests in `url.spec.ts`). Der Abgleich übernimmt `htmlLink` nur als http(s)-Adresse, sonst `null` (`toRow` in `calendar/sync.ts`; Test in `sync.spec.ts`). Zusätzlich prüfen die Ausgabestellen selbst, damit auch ältere Cache-Zeilen und der live aus Google gelesene Termin abgedeckt sind: `CalendarEventDetails.svelte`, `kalender/termin/[id]/bearbeiten/+page.server.ts` (Link aus dem Cache und aus `getEditableEvent`) und die Rezeptquelle in `essen/rezepte/[id]/+page.svelte`. Der Befund bleibt zur Nachvollziehbarkeit stehen.

### TM-08 PIN-Hashes in Datenbank-Kopien in Minuten knackbar; lokale Sicherungen offen lesbar (niedrig) – #100

**Beleg:** PINs haben 4–8 Ziffern (`pin.ts:4`), gehasht mit scrypt N=2^14 (`pin.ts:11`, auf dem Pi unter 100 ms). 10 000 vierstellige PINs sind auf einem Laptop in wenigen Minuten durchprobiert, auch 8 Ziffern in Tagen. Das Sicherheitskonzept nennt bei „Diebstahl von SD-Karte oder Backup“ als Maßnahme „nur Hashes von PINs und Tokens in der DB“ – für Tokens stimmt das (192 Bit), für PINs nicht. Dazu legt `update.sh:121-126` bis zu 10 unverschlüsselte Kopien in `backups/` an, mit Standardrechten (Ordner 755, Dateien 644 bei üblicher umask). Kopien entstehen auch auf dem Entwicklungsrechner (Browser-Tests gegen DB-Kopien).

**Szenario:** Jemand kommt an eine Datenbank-Kopie (SD-Karte, vergessene Testkopie, anderer Nutzer auf dem Pi) und hat damit nicht nur die Daten, sondern auch alle PINs – die oft auch Handy- oder Karten-PIN sind.

**Schweregrad niedrig:** Wahrscheinlichkeit niedrig, Auswirkung mittel (PIN-Wiederverwendung außerhalb der App).

**Empfehlung:** Doku korrigieren (PIN-Hashes schützen kurze PINs nicht) und in der Hilfe raten, keine anderswo genutzte PIN zu wählen; `backups/` mit `chmod 700` anlegen (`umask 077` in `update.sh`); optional ein geheimer Pepper aus `.env` (HMAC vor scrypt), dann reicht die Datenbank allein nicht; seit #57 steckt in jeder Datenbank-Kopie auch der Google-Schlüssel; Testkopien nach Gebrauch löschen (steht schon in sicherheit.md, Abschnitt 5).

**Behoben in #100 (ohne Pepper):** Das Sicherheitskonzept sagt jetzt, dass PIN-Hashes kurze PINs nicht schützen und jede Datenbank-Kopie den Google-Schlüssel (`app_setting`) enthält. An der PIN-Eingabe (Mein Konto, Person anlegen/bearbeiten, Einrichtung) steht „keine anderswo genutzte PIN (Handy, Bankkarte)“, die Hilfe zu Mein Konto und Personen erklärt den Grund. `update.sh` legt `backups/` mit 700 an und setzt alle Sicherungen auf 600 (auch ältere); die `umask 077` gilt dort nur für die Sicherung, weil Dateien aus `git merge` sonst 600 würden und im Image für den Nutzer `node` unlesbar wären. `backup.sh` läuft ganz mit `umask 077`. Der optionale Pepper (HMAC mit einem Geheimnis aus `.env` vor scrypt) ist **nicht** umgesetzt: Er bräuchte eine Umstellung aller bestehenden Hashes (beim nächsten Login oder per PIN-Reset) und ginge mit `.env` im restic-Backup ohnehin zusammen mit der Datenbank verloren – offen als Entscheidung. Der Befund bleibt zur Nachvollziehbarkeit stehen.

### TM-09 `lan-cert.sh` per root-Crontab führt vom Nutzer änderbaren Code als root aus (niedrig) – #101

**Beleg:** `docs/setup.md:299` empfiehlt, `scripts/lan-cert.sh` in der Crontab von **root** laufen zu lassen. Das Skript liegt im Repo-Verzeichnis, gehört dem Nutzer und wird von jedem Update (`git merge` in `update.sh`) ersetzt. Es ruft selbst `sudo` auf (`lan-cert.sh:18-21, 25-27`), sodass auch die Alternative „sudoers-Regel nur für `tailscale cert`“ nicht reicht (es braucht zusätzlich `chown`, `chmod`, `docker`). Anders als `update.sh` und `backup.sh` bricht es unter root nicht ab.

**Szenario:** A6 (manipulierter Commit auf `main`) oder Schadcode unter dem Pi-Nutzer ändert `lan-cert.sh`; am nächsten Montag um 4 Uhr läuft er als root auf dem Host – außerhalb des gehärteten Containers.

**Schweregrad niedrig:** Wahrscheinlichkeit niedrig (nur mit Heimnetz-Zugang eingerichtet, braucht vorherige Kompromittierung), Auswirkung hoch (root auf dem Pi, auf dem auch Home Assistant und Portainer laufen).

**Empfehlung:** Keine Repo-Dateien als root ausführen. Entweder eine sudoers-Regel genau für die nötigen Befehle mit festen Pfaden und das Skript als Nutzer im Nutzer-Cron, oder ein root-eigenes Skript außerhalb des Repos (z. B. `/usr/local/sbin/familienplaner-lan-cert`), das nur Zertifikate schreibt. Zu prüfen auf dem Pi: `sudo crontab -l`.

### TM-10 Heimnetz-Zugang macht Login und Personenliste für jedes WLAN-Gerät erreichbar (niedrig) – #102

**Beleg:** Mit dem Profil `lan` bindet Caddy an die LAN-IP (`docker-compose.yml:55`). Ausdrücklich gedacht „für Geräte ohne Tailscale (Gäste, Wandtablet)“ (`setup.md:245`); „Jedes Gerät im WLAN erreicht jetzt die Anmeldeseite. Die PIN schützt weiterhin“ (`setup.md:308`). Die Login-Seite zeigt ohne Anmeldung alle Personen mit Namen (`login/+page.server.ts:21-26`).

**Szenario:** Ein Gast oder ein kompromittiertes IoT-Gerät (A3, A5) im Heimnetz sieht die Namen aller Familienmitglieder und kann TM-01 ausnutzen – ohne Tailscale-Konto und ohne die Zugriffsregeln, die Kinder im Tailnet begrenzen.

**Schweregrad niedrig:** Wahrscheinlichkeit niedrig (optional, nur zu Hause), Auswirkung mittel – nach Behebung von TM-01 nur noch niedrig.

**Empfehlung:** In `setup.md` 5a festhalten: Heimnetz-Zugang nur mit getrenntem Gäste- und IoT-WLAN; TM-01 vorher beheben; optional in Caddy per `remote_ip` auf bekannte Geräte (feste DHCP-Adressen) begrenzen. Zu prüfen: ob das Profil `lan` auf dem Pi aktiv ist.

**Behoben in #102:** `setup.md` 5a nennt das getrennte Gäste-/IoT-WLAN und die Behebung von TM-01 (#93) als Voraussetzungen. Neu ist 5a.6: `caddy/Caddyfile` lässt mit `LAN_ALLOWED_IPS` in `.env` nur bekannte Adressen durch (Matcher `remote_ip`, andere bekommen 403 ohne Anmeldeseite und Namen); ohne die Variable sind wie bisher alle erlaubt. Das ist ein zusätzlicher Riegel, keine Anmeldung – Adressen lassen sich im Heimnetz übernehmen. Ob das Profil `lan` auf dem Pi aktiv ist, bleibt dort zu prüfen (`grep COMPOSE_PROFILES .env`, `sudo docker compose ps`). Der Befund bleibt zur Nachvollziehbarkeit stehen.

### TM-11 Jeder am Familiengerät kann das Gerät abmelden (niedrig) – #103

**Beleg:** „Gerät abmelden“ steht im Kiosk-Menü und fragt nur per `confirm()` nach (`KioskShell.svelte:197-209`); die Logout-Action löscht das Gerät dann endgültig (`logout/+page.server.ts:26-30`).

**Szenario:** A1 tippt sich durch das Menü und bestätigt; das Küchentablet zeigt den Login, bis ein Elternteil es neu einrichtet (mit Admin-PIN).

**Schweregrad niedrig:** Wahrscheinlichkeit mittel, Auswirkung niedrig (nur Verfügbarkeit, schnell behoben).

**Empfehlung:** Abmelden des Familiengeräts nur nach Eingabe einer Admin-PIN (gleiche Sperrlogik), oder den Punkt hinter „Persönlich anmelden“ (Admin) verschieben.

**Behoben in #103:** „Gerät abmelden“ im Gerätemenü führt auf die Seite `/geraet/abmelden` (außerhalb von `(app)`, nur im Kioskmodus): Eltern mit Admin-Recht wählen sich aus und geben ihre PIN ein (ohne JavaScript bedienbar). `logoutDeviceWithAdminPin` (`src/lib/server/auth/device-logout.ts`) weist Personen ohne Admin-Recht ab, **bevor** eine PIN geprüft wird (so lassen sich hier keine Kinder-PINs ausprobieren), und prüft die PIN mit `checkPersonPin` – gleiche Sperre und gleiches globales Limit wie die Anmeldung, Fehlversuche zählen mit. `/logout` entfernt das Gerät gar nicht mehr (auch nicht mit `scope=device`). Modultests in `device-logout.spec.ts` (falsche PIN, Kind-PIN, Eltern ohne Admin-Recht, gesperrte Person, Erfolg löscht nur dieses Gerät), Smoke-Test „Familiengerät“ (`scope=device` wirkungslos, ohne gültige Admin-PIN 400, mit Admin-PIN 303 und Geräte-Cookie gelöscht). Der Befund bleibt zur Nachvollziehbarkeit stehen.

## 8. Issue-Vorschläge

Am 17.12.2026 als Issues #93–#103 angelegt (Label `security`, Titel mit Präfix „TM-xx:“). Titel und Text sind bewusst knapp; Details stehen im jeweiligen Abschnitt oben.

**TM-01 (#93) – „Sicherheit: PIN-Sperre per gleichzeitige Anfragen umgehbar“**
> `checkPersonPin` prüft die Sperre vor dem scrypt-Vergleich und verbucht Fehlversuche erst danach. Gleichzeitige Login-Anfragen passieren alle die Sperre (Test: 200 parallele Versuche → 161 geprüft, richtige PIN gefunden). Fehlversuch vor dem Vergleich synchron reservieren, globales Login-Limit, Regressionstest. Danach Rechnung in sicherheit.md und #58 neu bewerten. Details: docs/bedrohungsmodell.md, TM-01.

**TM-02 (#94) – „Sicherheit: Persönliche Anmeldung am Familiengerät läuft automatisch ab“**
> „Persönlich anmelden“ am Familiengerät erzeugt eine normale 30-Tage-Sitzung; vergessen, haben Kinder dort Eltern- bzw. Admin-Rechte. Sitzungen mit gültigem Geräte-Cookie kurz halten (z. B. 15 min Inaktivität, max. 1 h), danach zurück in den Kioskmodus, Hinweis in der Kopfzeile. Details: TM-02.

**TM-03 (#95) – „Sicherheit: Kritische Admin-Aktionen mit PIN bestätigen, Vorfall-Ablauf ergänzen“**
> Familiengerät einrichten, Personen/Admins anlegen, PINs zurücksetzen (auch die eigene) gehen ohne PIN. Eine übernommene Admin-Sitzung kann sich so dauerhaft festsetzen; der Vorfall-Ablauf „Handy verloren“ räumt Geräte und neue Personen nicht auf. PIN-Abfrage für diese Aktionen, eigene PIN nur mit alter PIN, Vorfall-Ablauf um Geräte-/Personenliste ergänzen. Details: TM-03.

**TM-04 (#96) – „Härtung: Auswahl ‚Wer bist du?‘ nie mit Admin-Rechten“**
> `actorPerson` übernimmt `isAdmin` der gewählten Person. Heute fängt die Sperre von /einstellungen das ab; jede künftige Admin-Funktion außerhalb davon wäre am Familiengerät ohne PIN nutzbar. `isAdmin: false` setzen, Test, Regel in sicherheit.md. Details: TM-04.

**TM-05 (#97) – „Härtung: Kiosk-Regel (409 ohne Auswahl) über Route-ID statt URL-Pfad“**
> `needsActor` prüft den kodierten `url.pathname`, SvelteKit wählt die Route nach dem dekodierten Pfad (`/to%64os/...`). Heute fail-safe durch Fremdschlüssel, Regel aber umgehbar. Auf `event.route.id` + Action umstellen, Test mit kodiertem Pfad. Details: TM-05.

**TM-06 (#98) – „Wertung: Zurücknehmen fremder Erledigungen nachvollziehbar machen, Rückdatierung begrenzen“**
> Wiederöffnen fremder Aufgaben/Todos löscht deren Wertungseintrag spurlos; der Offline-Abgleich erlaubt beliebig alte Zeitpunkte. Rücknahme protokollieren oder einschränken, `at` auf z. B. 14 Tage begrenzen. Details: TM-06.

**TM-07 (#99) – „Härtung: Google-Termin-Link nur mit http(s) übernehmen“**
> `htmlLink` wird ungeprüft gespeichert und verlinkt, entgegen der Regel in sicherheit.md. `isWebUrl` gemeinsam nutzen und beim Abgleich anwenden, Test. Details: TM-07.

**TM-08 (#100) – „Sicherheit: PIN-Hashes und lokale DB-Sicherungen besser schützen“**
> Kurze PINs sind aus einer DB-Kopie in Minuten zu knacken; `backups/` ist mit Standardrechten lesbar. Doku korrigieren, Hinweis gegen PIN-Wiederverwendung, `umask 077` in update.sh, optional Pepper aus `.env`. Details: TM-08.

**TM-09 (#101) – „Betrieb: lan-cert.sh nicht als root aus dem Repo ausführen“**
> setup.md empfiehlt die root-Crontab für ein vom Nutzer (und von jedem Update) änderbares Skript. Auf sudoers-Regel mit festen Befehlen oder root-eigenes Skript außerhalb des Repos umstellen, setup.md anpassen, auf dem Pi `sudo crontab -l` prüfen. Details: TM-09.

**TM-10 (#102) – „Betrieb: Heimnetz-Zugang nur mit getrenntem Gäste-/IoT-WLAN“**
> Mit Caddy erreicht jedes WLAN-Gerät Login und Personenliste und kann TM-01 ausnutzen. Voraussetzungen in setup.md 5a ergänzen, optional `remote_ip`-Beschränkung, erst nach TM-01. Details: TM-10.

**TM-11 (#103) – „Familiengerät nur mit Admin-PIN abmelden“**
> „Gerät abmelden“ im Kiosk-Menü löscht das Gerät nach einem `confirm()`; Kinder können es versehentlich oder absichtlich entfernen. Admin-PIN verlangen. Details: TM-11.

## 9. Restrisiken und akzeptierte Risiken

Diese Punkte sind bekannt und bewusst so entschieden (oder schon als Issue erfasst); sie sind keine Befunde.

| Punkt | Warum akzeptiert | Verweis |
| --- | --- | --- |
| Am Familiengerät kann jeder für jede Person handeln | Entscheidung #12/#65; Gerät steht in privaten Räumen | sicherheit.md, Abschnitt 3 |
| Innerhalb der Familie keine privaten Daten (alle sehen und ändern alles, auch Google-Termine; Kinder sehen Ausgaben und Google-Adressen) | Familien-App; gelöschte Termine liegen 30 Tage im Google-Papierkorb | sicherheit.md, Abschnitt 3 |
| Kurze PINs, Sperre (und seit #93 das globale Limit) missbrauchbar zum Aussperren | Issue #58; nach TM-01 neu bewertet (im Mittel ~10 Tage je 4-stelliger PIN) | sicherheit.md, Abschnitt 9 |
| Offline-Daten (Startseite samt Schule der nächsten drei Schultage, Einkauf) unverschlüsselt; bleiben auf einem verlorenen Handy auch nach PIN-Reset im Cache | Gerätesperre; geringer Umfang | sicherheit.md, Abschnitt 9 |
| Viele SSE-Verbindungen eines angemeldeten Geräts belasten den Pi | nur nach Anmeldung, Familie | – |
| `style-src 'unsafe-inline'` | nötig für Svelte, Skripte bleiben streng | sicherheit.md, Abschnitt 9 |
| Kein Branch-Schutz, `update.sh` baut ungeprüft, was auf `main` liegt | ein Entwickler, 2FA mit Passkey, PR + grüne CI als Ablauf | sicherheit.md, Abschnitt 6 |
| Schwebende Basis-Images (`node:24-slim`, `caddy:2-alpine`) | holt Sicherheitsupdates; offizielle Images | sicherheit.md, Abschnitt 5 |
| Der Pi kann mit dem restic-Passwort auch alle Backups löschen | zweite Kopie außer Haus geplant | Issue #73 |
| Portainer und Home Assistant auf demselben Pi (Portainer = Vollzugriff auf Docker) | nur für Eltern per Zugriffsregeln, eigene starke Passwörter | setup.md 2.4, sicherheit.md, Abschnitt 4 |
| Tailscale ist der Vertrauensanker des Netzzugangs | 2FA aller Konten; Device Approval/Tailnet Lock, falls verfügbar | setup.md 2.3–2.5 |
| Familiengerät zeigt Stundenpläne und Noten der Kinder; jeder davor kann sie ansehen und ändern, ohne „Wer bist du?“ | Entscheidung 25.12.2026 (ersetzt E-5 aus #66); Gerät steht in privaten Räumen; Änderungen sieht die Familie sofort | sicherheit.md, Abschnitt 3 |
| Ein Kind trägt „schulfrei“ oder einen früheren Schluss ein | sichtbar für die ganze Familie, `created_by` zeigt, wer es war (am Gerät leer) | Issue #66 |
| Jede angemeldete Person (auch am Familiengerät ohne Auswahl) darf jedes Foto löschen | Entscheidung #67; Löschen mit „Rückgängig“, gelöschte Fotos bleiben bis zum Aufräumen noch eine Stunde | sicherheit.md, Abschnitt 3 |

## 10. Das Modell aktuell halten

- **Wann überarbeiten:** bei jeder neuen Vertrauensgrenze oder Rolle (z. B. Claude-API in Phase 6, E-Ink-Display in Phase 5, weitere Admin-Funktionen), bei neuen Endpunkten außerhalb von `(app)`/`/api`, bei Änderungen an `hooks.server.ts`, `src/lib/server/auth/`, `src/lib/kiosk.ts`, Netz- oder Betriebsweg; nach jedem Sicherheitsvorfall; sonst einmal im Jahr zusammen mit der GitHub-Prüfung aus [sicherheit.md, Abschnitt 6](sicherheit.md#6-github-repository).
- **Wie:** Abschnitt 6 je Grenze durchgehen, neue Befunde mit fortlaufender ID (TM-12 …) und Beleg ergänzen. Erledigte Befunde nicht löschen, sondern in der Befundliste mit „behoben in #<Issue>“ kennzeichnen, damit die IDs stabil bleiben; Stand und Commit in Abschnitt 2 aktualisieren.
- **Zusammenspiel:** Neue Maßnahmen und Regeln gehören ins [Sicherheitskonzept](sicherheit.md) (dort ist die Definition of Done verankert), dieses Dokument verweist darauf. Die [Sicherheitsregeln für neue Features](sicherheit.md#7-sicherheitsregeln-für-neue-features) sollten nach TM-01, TM-04 und TM-05 um je einen Punkt ergänzt werden (Sperren atomar – mit #93 ergänzt –, Auswahl nie Admin, Zugriffsentscheidungen über Route-IDs).

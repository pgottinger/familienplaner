# Dokumentation des Familienplaners

Hier steht alles, was über den Familienplaner aufgeschrieben ist, und für wen es gedacht ist. Einen Überblick, was die App kann, gibt die [README im Hauptverzeichnis](../README.md).

## Welches Dokument für welche Frage?

| Frage | Dokument |
| --- | --- |
| Was kann die App, wie sieht sie aus? | [README](../README.md) |
| Wie bediene ich eine Seite? | Hilfe in der App (Fragezeichen oben rechts) |
| Wie richte ich die App auf dem Raspberry Pi ein? | [Einrichtung](setup.md) |
| Wie betreibe ich sie im Alltag: Updates, Backups, Überwachung, Störungen? | [Betriebskonzept](betrieb.md) |
| Wie ist der Code aufgebaut, wie fließen die Daten? | [Architektur](architektur.md) |
| Wie sollen Seiten und Listen bedient werden? | [UX-Richtlinien](ux-richtlinien.md) |
| Wie wird getestet, wann ist ein Feature fertig? | [Qualität und Tests](qualitaet.md) |
| Wovor wird die App geschützt, welche Sicherheitsregeln gelten? | [Sicherheitskonzept](sicherheit.md) |
| Wo hat der Schutz heute Lücken, welche Sicherheits-Issues stehen an? | [Bedrohungsmodell](bedrohungsmodell.md) |
| Welche Befehle und Code-Konventionen gelten? | [CLAUDE.md](../CLAUDE.md) |
| Warum wurde etwas so entschieden, was kommt als Nächstes? | [Umsetzungsplan](umsetzungsplan.md) |

## Die Dokumente

### Betrieb

**[Einrichtung](setup.md)** – Schritt für Schritt vom Raspberry Pi bis zur installierten App auf den Handys: Tailscale mit Zugriffsregeln, App im Docker-Container, HTTPS, optionaler Zugang im Heimnetz (Caddy, Pi-hole, WireGuard der FRITZ!Box), Familiengerät, Backups mit restic, Google-Kalender, Updates, Sicherheit und Fehlersuche.
*Für:* wer den Pi betreibt. *Pflegen bei:* allem, was außerhalb des Codes eingerichtet werden muss.

**[Betriebskonzept](betrieb.md)** – der laufende Betrieb: Ziele (Verfügbarkeit, Datenverlust, Wiederherstellungszeit), regelmäßige Aufgaben, Updates mit `scripts/update.sh` und Zurückrollen, Überwachung mit `scripts/status.sh`, Backup und Wiederherstellung, Störungen, Kapazität und Lebenszyklus, **Betriebsregeln für neue Features**.
*Für:* wer den Pi betreibt und wer Features baut. *Pflegen bei:* neuen Aufgaben, Störungsbildern, Konfiguration oder Daten außerhalb der Datenbank.

### Entwicklung

**[Architektur](architektur.md)** – wie die App heute gebaut ist: Systemkontext, Bausteine und Fachmodule, Ablauf einer Anfrage, Datenmodell, Live-Abgleich, Google-Kalender, Offline-Einkauf und Service Worker, Anmeldung und Familiengerät, Betrieb, Architekturentscheidungen und eine Anleitung für neue Bereiche.
*Für:* alle, die am Code arbeiten. *Pflegen bei:* neuen Fachmodulen, Tabellen, Endpunkten oder Änderungen am Betrieb.

**[Qualität und Tests](qualitaet.md)** – Qualitätsziele, die sechs Testebenen vom Lint bis zur Abnahme, Regeln für Tests, Mindestwerte der Testabdeckung, der Qualitätsbericht der CI und die **Definition of Done** für jedes Feature.
*Für:* jede Änderung, vor allem vor dem Pull Request. *Pflegen bei:* neuen Testarten, geänderten Mindestwerten, neuen Checklisten.

**[Sicherheitskonzept](sicherheit.md)** – Schutzbedarf und Bedrohungen, Sicherheit von Anwendung (Anmeldung, Rechte, Header, CSP), Betrieb (Container-Härtung, Updates, Backups) und Entwicklung (Lieferkette, Actions, Geheimnisse), Befund der GitHub-Einstellungen, **Sicherheitsregeln für neue Features** und Vorgehen bei Vorfällen.
*Für:* jede Änderung und den Betrieb. *Pflegen bei:* neuen Daten, Diensten, Endpunkten, Rollen oder Abhängigkeiten; nach Vorfällen.

**[Bedrohungsmodell](bedrohungsmodell.md)** – Threat Modelling nach STRIDE (Issue #49): Vertrauensgrenzen und Datenflüsse, Angreifermodell, Analyse je Grenze, **Befundliste** mit Schweregrad und Beleg (TM-01 …), vorbereitete Issue-Vorschläge, akzeptierte Restrisiken.
*Für:* Sicherheitsarbeit und Planung von Sicherheits-Issues. *Pflegen bei:* neuen Vertrauensgrenzen oder Rollen, Änderungen an Anmeldung, Familiengerät oder Betriebsweg; behobenen Befunden; einmal im Jahr.

**[UX-Richtlinien](ux-richtlinien.md)** – verbindliche Bedienmuster: Aufbau von Listen und Zeilen, Sortieren per Ziehen, Bearbeiten, Anlegen, Löschen mit Rückgängig, Seitenkopf, Rückmeldungen, Hilfe, Filter.
*Für:* jede neue oder geänderte Seite. *Pflegen bei:* neuen Bedienmustern, nachdem sie abgestimmt sind.

**[CLAUDE.md](../CLAUDE.md)** – Kurzreferenz für die Arbeit am Code: Umgebung (Node 24), Befehle, Code-Konventionen, Verweise auf die Dokumente oben. Wird von Claude Code automatisch gelesen.
*Für:* tägliche Arbeit am Code. *Pflegen bei:* neuen Befehlen und Konventionen.

**[Code Review 12/2026](code-review-2026-12.md)** – Durchsicht des gesamten Codes (Issue #55): Befunde nach Priorität mit Datei und Zeile, was direkt behoben wurde und welche Issues daraus entstanden sind.
*Für:* Planung von Aufräum- und Qualitätsarbeit. *Pflegen bei:* erledigten Befunden (abhaken); ein neues Review bekommt ein eigenes Dokument.

### Planung

**[Umsetzungsplan](umsetzungsplan.md)** – wie das Projekt geplant wurde und weitergeht: Funktionsumfang, Hosting-Optionen, Technologie-Entscheidungen, geplantes Datenmodell, Konzepte für E-Ink-Display und KI-Essensvorschläge, Phasen mit Abnahmekriterien, Arbeitsweise mit Claude Code, offene Entscheidungen.
*Für:* Hintergrund und nächste Schritte. *Pflegen bei:* abgeschlossenen Phasen und neuen Entscheidungen. Wie die App tatsächlich gebaut ist, steht in der Architektur.

### Website und Bilder

**[website/](../website/README.md)** – statische Werbeseite für die App mit Screenshots aller Bereiche, veröffentlicht auf https://pgottinger.github.io/familienplaner/ (Workflow `pages.yml`); die README nutzt dieselben Bilder aus `website/img/`. Die Bilder entstehen automatisch mit einer Demo-Familie (`npm run website:screenshots`, Skripte in `scripts/demo/`, Beispieldaten wie im Demo-Modus der App).
*Für:* alle, die die App vorstellen wollen. *Pflegen bei:* neuen Bereichen oder sichtbaren Änderungen (Screenshots neu aufnehmen, Texte anpassen).

## Lesepfade

**Neu im Projekt:** [README](../README.md) → [Architektur](architektur.md) (Abschnitte 1–4) → [CLAUDE.md](../CLAUDE.md) → [Qualität und Tests](qualitaet.md#8-definition-of-done) (Definition of Done).

**Ein Feature bauen:** Issue lesen → [Architektur](architektur.md#15-einen-neuen-bereich-hinzufügen) (neuer Bereich) → [UX-Richtlinien](ux-richtlinien.md) → [Sicherheitsregeln](sicherheit.md#7-sicherheitsregeln-für-neue-features) → [Regeln für Tests](qualitaet.md#5-regeln-für-tests) → [Definition of Done](qualitaet.md#8-definition-of-done) abhaken.

**Den Pi einrichten:** [Einrichtung](setup.md). **Updates, Backups, Alltag:** [Betriebskonzept](betrieb.md).

**Etwas funktioniert im Betrieb nicht:** `scripts/status.sh` → [Störungen](betrieb.md#7-störungen) → [Fehlersuche bei der Einrichtung](setup.md#fehlersuche).

**Sicherheitsvorfall (Handy verloren, Schlüssel bekannt geworden):** [Vorfälle](sicherheit.md#8-vorfälle).

## Wo was hingehört

- **Einmalige Einrichtung** (alles außerhalb des Codes) → [Einrichtung](setup.md); **laufender Betrieb** → [Betriebskonzept](betrieb.md).
- **Tatsächlicher Aufbau des Codes** → [Architektur](architektur.md); **Planung und Entscheidungen** → [Umsetzungsplan](umsetzungsplan.md).
- **Bedienung durch die Familie** → Hilfe in der App (`src/lib/help/`), nicht in diese Dokumente.
- **Erklärungen zu einzelnen Funktionen im Code** → Kommentare im Code (z. B. Dateiköpfe von `sync.ts` oder `service-worker/index.ts`); die Dokumente verweisen darauf statt sie zu wiederholen.
- Markdown wird von Hand formatiert (Prettier lässt es aus), Diagramme als Mermaid, Sprache Deutsch.

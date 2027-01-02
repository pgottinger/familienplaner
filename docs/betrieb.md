# Familienplaner – Betriebskonzept

Dieses Dokument beschreibt, wie der Familienplaner **im Alltag betrieben** wird: Ziele, regelmäßige Aufgaben, Updates und Zurückrollen, Überwachung, Backups und Wiederherstellung, Störungen und Kapazität. Die einmalige Einrichtung steht in der [Einrichtung](setup.md), die Sicherheitsmaßnahmen im [Sicherheitskonzept](sicherheit.md). Die [Betriebsregeln für neue Features](#10-betriebsregeln-für-neue-features) sind Teil der [Definition of Done](qualitaet.md#8-definition-of-done).

Stand: 14.12.2026 (Issue #25).

## Inhalt

1. [Ziele](#1-ziele)
2. [Betriebsumgebung](#2-betriebsumgebung)
3. [Regelmäßige Aufgaben](#3-regelmäßige-aufgaben)
4. [Updates einspielen und zurückrollen](#4-updates-einspielen-und-zurückrollen)
5. [Überwachung](#5-überwachung)
6. [Backup und Wiederherstellung](#6-backup-und-wiederherstellung)
7. [Störungen](#7-störungen)
8. [Kapazität und Lebenszyklus](#8-kapazität-und-lebenszyklus)
9. [Sicherheit im Betrieb](#9-sicherheit-im-betrieb)
10. [Betriebsregeln für neue Features](#10-betriebsregeln-für-neue-features)
11. [Offene Punkte](#11-offene-punkte)

## 1. Ziele

Der Familienplaner ist ein Familiendienst auf einem Raspberry Pi, betrieben von einer Person nebenher. Die Ziele sind entsprechend bescheiden, aber verbindlich:

| Ziel | Wert | Wie erreicht |
| --- | --- | --- |
| **Verfügbarkeit** | im Alltag erreichbar (morgens, nachmittags, abends); Ausfälle von einigen Stunden sind verkraftbar | Docker-Neustart, Healthcheck, Zurückrollen bei Updates; Einkauf funktioniert auch offline |
| **Datenverlust höchstens** (RPO) | 24 Stunden; bei Updates 0 | tägliches Backup, Sicherung bei angehaltener App direkt vor dem Neustart jedes Updates; Offline-Änderungen bleiben auf den Handys, bis sie übertragen sind |
| **Wiederherstellung** (RTO) | fehlerhaftes Update: 15 Minuten · defekte Datenbank: 1 Stunde · defekter Pi: 1 Tag | `scripts/update.sh` rollt automatisch zurück · Wiederherstellung aus Backup · Neuaufbau nach [Einrichtung](setup.md) |
| **Aktualität** | Sicherheitsupdates spätestens nach einem Monat eingespielt | monatliches Update mit neuem Basis-Image, automatische OS-Updates |
| **Aufwand** | unter einer Stunde im Monat | Skripte für Update und Status, feste Termine (Abschnitt 3) |

**Wartungsfenster:** Updates abends oder am Wochenende, nicht kurz vor dem Einkauf. Ein Update dauert auf dem Pi einige Minuten; währenddessen ist die App kurz nicht erreichbar.

## 2. Betriebsumgebung

| Komponente | Aufgabe | Wartung |
| --- | --- | --- |
| Raspberry Pi 5, Raspberry Pi OS (64 bit), SD-Karte | Host | automatische Sicherheitsupdates; SD-Karte schonen (log2ram) |
| Docker mit Compose | Container `familienplaner` (App) und optional `familienplaner-caddy` | Images per `scripts/update.sh` |
| Tailscale (`tailscale serve`) | HTTPS-Zugang im Tailnet, Zertifikat | `--auto-update` |
| Pi-hole, Caddy (optional) | Zugang im Heimnetz unter demselben Namen | Zertifikat wöchentlich per Cron (`scripts/lan-cert.sh`) |
| NAS | Ziel des täglichen Backups (restic) | – |
| Google Kalender | Quelle der Termine (Dienstkonto) | Schlüssel bei Bedarf tauschen |
| Push-Dienste (Apple, Google, Mozilla, Microsoft) | Benachrichtigungen auf die Handys; der Pi braucht ausgehendes HTTPS zu `fcm.googleapis.com`, `*.push.apple.com`, `*.push.services.mozilla.com`, `*.notify.windows.com` | – |
| GitHub | Code, CI, Dependabot | Updates wöchentlich prüfen |

Auf demselben Pi laufen weitere Dienste (Pi-hole, Home Assistant, evcc, Portainer). Sie teilen sich Speicher, Rechenzeit und SD-Karte – der Familienplaner braucht im Betrieb etwa 50–100 MB Arbeitsspeicher und wenig Rechenzeit; Builds bei Updates sind kurz rechenintensiv.

**Verzeichnisse auf dem Pi** (`~/apps/familienplaner`) – alles für den Betrieb liegt hier, nichts verstreut im Home-Verzeichnis:

| Pfad | Inhalt | Im Backup |
| --- | --- | --- |
| `data/` | SQLite-Datenbank (`familienplaner.db`, dazu `-wal`/`-shm`), enthält auch Kalender-ID und Schlüssel des Google-Dienstkontos | ja (konsistente Kopie) |
| `data/host-status.json` | letztes Ergebnis von `scripts/status.sh` für die Statusseite der App (Issue #125) | nein (entsteht beim nächsten Lauf neu) |
| `.env` | Konfiguration | ja |
| `backups/` | Sicherungen vor Updates (die letzten 10); `backups/restic/` kurz während des Backups. Nur für den Nutzer lesbar (Ordner `700`, Dateien `600`): enthält PIN-Hashes und den Google-Schlüssel | nein (lokal, für schnelles Zurückrollen) |
| `logs/` | Logs von Backup, Status und Zertifikat (`backup.log`, `status.log`, `lan-cert.log`) | nein |
| `backup.env`, `.restic-password` | Ziel und Passwort des restic-Backups (Rechte `600`, nicht im Container) | `backup.env` ja; das Passwort nur im Passwort-Manager |
| `caddy/certs/` | Zertifikat für den Heimnetz-Zugang | nein (wird neu geholt) |

## 3. Regelmäßige Aufgaben

| Wann | Was | Wie | Automatisch |
| --- | --- | --- | --- |
| alle 5 Minuten | Kalender abgleichen | App | ✅ |
| jede Minute | Prüfen, ob eine Erinnerung an fällige Todos ansteht (Issue #234) | App (`push/service.ts`), Log `[push]` | ✅ |
| alle 30 Minuten | Betriebsstatus auswerten, neue Warnungen an Admins schicken (Issue #61) | App (`push/warnings.ts`), Log `[push]` | ✅ (Benachrichtigungen unter Mein Konto einschalten) |
| täglich (5 Minuten nach dem Start, dann alle 24 Stunden) | Anhänge aufräumen: abgelaufene Fotos, gelöschte nach der Zeit für „Rückgängig“, verwaiste Dateien, Zeilen ohne Datei (Issue #67) | App (`attachments/cleanup.ts`), Log `[anhaenge]` | ✅ |
| täglich 03:30 | Backup auf das NAS | Cron, [setup.md 7.2](setup.md#72-tägliches-backup-mit-restic) | ✅ |
| täglich | Betriebsstatus prüfen, bei Warnung melden | Cron mit `scripts/status.sh --quiet` ([Abschnitt 5](#5-überwachung)) | ✅ (nach Einrichtung) |
| täglich | Sicherheitsupdates des Betriebssystems | unattended-upgrades ([setup.md, Schritt 1](setup.md#1-pi-prüfen-und-vorbereiten)); `status.sh` warnt, wenn sie fehlen oder ausgeschaltet sind | ✅ (nach Einrichtung) |
| wöchentlich (Mo) | Zertifikat für den Heimnetz-Zugang erneuern | Cron, `scripts/lan-cert.sh` | ✅ |
| wöchentlich (Mo) | Dependabot-PRs prüfen und mergen | GitHub, nach [Qualität](qualitaet.md#9-checklisten-für-typische-änderungen) | – |
| nach jedem Merge, mindestens monatlich | Update einspielen, auch das Basis-Image | `scripts/update.sh` bzw. `scripts/update.sh --rebuild` | – |
| wöchentlich (Mo) | Image mit aktuellem Basis-Image neu bauen und nach ghcr.io hochladen | GitHub Actions (`ci.yml`, Zeitplan); von Hand: Actions → CI → „Run workflow“ | ✅ |
| monatlich | Status ansehen, Caddy-Image aktualisieren | `scripts/status.sh`; `sudo docker compose pull caddy && sudo docker compose up -d` | – |
| halbjährlich | Wiederherstellung üben, Geräte prüfen | [Abschnitt 6](#wiederherstellung-üben); Tailscale-Geräteliste, Familiengeräte in der App, Zugriffsregeln | – |
| jährlich | Konzepte und GitHub-Einstellungen prüfen, Node-Version planen | [Sicherheitskonzept](sicherheit.md#6-github-repository), [Abschnitt 8](#8-kapazität-und-lebenszyklus) | – |
| jährlich (Dezember) | Fördermodelle der Altersvorsorge prüfen (Issue #114): Grund- und Kinderzulage, Mindesteigenbeitrag, Frühstart-Rente | Finanzen → Konten → Fördermodelle: je Modell Quelle öffnen, bei Änderungen „Fassung ab <Jahr>“ anlegen, sonst Prüfdatum setzen. Erhaltene Zulagen des Vorjahres eintragen | – |
| jährlich | Rente aktualisieren (Issue #153) | Finanzen → Rente → Einnahmen: neue Renteninformation und Standmitteilungen eintragen, offene Posten im Bedarf zuordnen, Annahmen prüfen; unter Abzüge → Regelwerte Quellen vergleichen, „Heute geprüft“ setzen oder „Fassung ab <Jahr>“ anlegen, Stand der Rentenreform nachsehen | – |
| jährlich (Herbst) | Schulferien des nächsten Schuljahrs nachtragen, sobald veröffentlicht (hinterlegt bis Sommerferien 2030); wirkt auch auf die Stundenpläne – fehlt ein Jahr, zeigt die Schule in den Ferien Unterricht | Tabelle `src/lib/calendar/school-holidays.ts` nach [km.baden-wuerttemberg.de/de/service/ferien](https://km.baden-wuerttemberg.de/de/service/ferien) ergänzen, PR | – |

Die manuellen Termine am besten als wiederkehrende Termine in den Familienkalender eintragen – dann erinnert die App selbst daran.

## 4. Updates einspielen und zurückrollen

### Weg einer Änderung

```mermaid
flowchart LR
    pr["Pull Request<br/>CI grün"] --> main["main auf GitHub"]
    main --> ci["CI: prüfen, Image bauen,<br/>nach ghcr.io hochladen"]
    ci --> upd["Pi: scripts/update.sh"]
    upd --> build["Image zum Commit<br/>laden"]
    build --> backup["App anhalten,<br/>DB sichern nach backups/"]
    backup --> start["Starten,<br/>/healthz abwarten"]
    start -- "gesund" --> ok["fertig,<br/>am Handy prüfen"]
    start -- "nicht gesund" --> rb["automatisch zurück:<br/>Code, Image, Datenbank"]
```

Das Skript wird **ohne `sudo`** gestartet: Git, Sicherung und Prüfungen laufen als eigener Nutzer, nur die Docker-Befehle mit `sudo` (einmal Passwort eingeben). Mit `sudo` gestartet, bricht es ab – sonst gehörten Dateien im Repository root.

Auf dem Pi wird **nie von Hand am Code geändert**; der Stand kommt ausschließlich aus `main`. Das Skript bricht ab, wenn der Arbeitsstand lokale Änderungen hat.

### Update

```bash
cd ~/apps/familienplaner
scripts/update.sh             # neuer Stand von main
scripts/update.sh --rebuild   # ohne neuen Code: Sicherheitsupdates des Basis-Images (monatlich)
```

Das Skript

1. prüft Voraussetzungen und den Arbeitsstand, holt `origin/main` und zeigt die neuen Commits,
2. lädt das fertige Image zu genau diesem Commit von `ghcr.io/pgottinger/familienplaner` – die bisherige Version läuft währenddessen weiter,
3. merkt sich das laufende Image als `familienplaner:vorher` und aktualisiert den Code (nur Fast-Forward),
4. hält die App an und sichert die Datenbank nach `backups/` (geprüft mit `integrity_check`, die letzten 10 bleiben),
5. startet die neue Version und wartet bis zu 2 Minuten auf `/healthz`,
6. **rollt automatisch zurück**, wenn die App nicht gesund wird: alter Code, altes Image, Datenbank aus der Sicherung. Ein Image, das sich nicht laden lässt, ändert nichts an der laufenden Version; schlägt die Sicherung fehl, startet wieder die bisherige Version.

**Reihenfolge und Verlustfenster (Issue #110):** Gesichert wird erst nach dem Laden des Images und bei angehaltener App. Was währenddessen geändert wird, steckt damit in der Sicherung und übersteht ein Zurückrollen. Die App wird angehalten, weil die Sicherung sonst nur der Stand einige Sekunden vor dem Neustart wäre – Änderungen dazwischen gingen beim Zurückrollen verloren; angehalten wird der Container beim Neustart ohnehin, die Auszeit wächst nur um die Sicherung selbst (wenige Sekunden). Verloren gehen beim Zurückrollen nur noch Änderungen, die die **neue Version** zwischen Start und Zurückrollen angenommen hat (höchstens die 2 Minuten bis zum Abbruch, praktisch nichts, weil sie nicht gesund ist). Während der Auszeit schlagen Anfragen fehl; der Einkauf hält Änderungen offline fest und überträgt sie später.

**Image:** Gebaut wird nicht mehr auf dem Pi, sondern in der CI (Job „Image veröffentlichen“, nur auf `main` und nur nach grünen Prüfungen). Direkt nach einem Merge gibt es das Image deshalb erst, wenn die CI durch ist; vorher bricht `update.sh` ab, ohne etwas zu ändern. Das Package auf GitHub muss **öffentlich** sein (einmalig: GitHub → Profil → Packages → familienplaner → Package settings → Change visibility), dann braucht der Pi keine Anmeldung. Das Image enthält nur den ohnehin öffentlichen Code, keine Daten und keine Geheimnisse.

Danach die App am Handy öffnen und kurz prüfen. Neue Migrationen laufen beim Start automatisch.

**Release-Notiz Rollen (Issue #114, Stufe 0):** Das erste Update mit Migration `0017_rollen` macht alle Admins zu **Eltern** und alle anderen zu **Kind**. Danach prüft ein Admin einmal unter Einstellungen → Personen, ob die Rollen stimmen (Unterzeile „Eltern · Admin“, „Eltern“, „Kind“). Nur Eltern sehen den Bereich Finanzen. Ein Zurückrollen ohne Datenbank ist ungefährlich: Der alte Code ignoriert die neue Spalte und die Tabelle `fin_audit` (geprüft: alter Stand gegen die neue Datenbank). Personen, die der alte Code in dieser Zeit anlegt, bekommen die Rolle Kind, und Admin-Rechte, die er vergibt, setzen die Rolle nicht. **Nach einem Zurückrollen und erneutem Update deshalb die Rollen nochmals prüfen.**

**Release-Notiz mehrere Hauptkonten (Issue #114, Migration `0020_finanzen_hauptkonten`):** Die Migration legt `fin_plan_main_account` an, übernimmt je Version das bisherige Hauptkonto und entfernt den eindeutigen Index auf `fin_account.is_main`. Die Spalte `fin_plan.main_account_id` bleibt stehen; beim Speichern der Hauptkonten einer Version steht dort **ein** Hauptkonto dieser Version (das erste in Spaltenreihenfolge zu diesem Zeitpunkt; späteres Sortieren der Konten zieht es nicht nach). Ein Zurückrollen ohne Datenbank rechnet also weiter, aber nur mit diesem einen Hauptkonto je Version. Was der alte Code in dieser Zeit tut: Markiert er ein Hauptkonto, nimmt er allen anderen das Kennzeichen; Versionen, die er anlegt, haben nur `main_account_id` – beim erneuten Update ergänzt der Start (`repairVersionMains`, Log `[db] Hauptkonten von n Finanzplan-Versionen ergänzt`) für jede Version ohne Eintrag das Konto aus `main_account_id`; löscht man mit dem alten Code ein Konto, das nur in `fin_plan_main_account` als Hauptkonto steht, zeigt er einen Fehler 500 (der Fremdschlüssel verhindert das Löschen, nichts geht verloren). **Nach Zurückrollen und erneutem Update deshalb die Hauptkonten unter Konten und bei jeder Version prüfen.** Die Spalte fällt in einem späteren Release weg.

**Release-Notiz Sparkonten (Issue #114, Stufe 2, Migration `0021_finanzen_sparkonten`):** Additiv: neue Tabellen `fin_balance` und `fin_savings_plan`, neue Spalte `fin_account.start_from_balance`. Die Migration schaltet sie für bestehende Konten **mit Liquiditätsverlauf** ein (Entscheidung E3); solange dort noch kein Monatsstand steht, rechnet der Verlauf unverändert mit dem Startstand von Hand. **Nach dem Update:** Sobald der erste Stand eingetragen ist, beginnt der Verlauf mit ihm – einmal unter Finanzen → Plan → Verlauf ansehen. Ein Zurückrollen ohne Datenbank ist ungefährlich: Der alte Code ignoriert Tabellen und Spalte; ein Konto mit Monatsständen kann er nicht löschen (Fremdschlüssel `restrict`). **Nach einem Rückfall auf das alte Image** bricht das Löschen eines solchen Kontos deshalb mit einem Fehler 500 ab, ohne Datenverlust – dort stattdessen archivieren. Kapazität: 15 Konten × 12 Monate = 180 Zeilen im Jahr, kein Aufräumen nötig.

**Release-Notiz Kredite (Issue #114, Stufe 3, Migration `0022_finanzen_kredite`):** Additiv: neue Tabellen `fin_loan`, `fin_loan_period`, `fin_loan_special`, `fin_loan_actual` und die Spalten `fin_plan_item.loan_id` (Fremdschlüssel `set null`) und `loan_part`; bestehende Posten bleiben ohne Verweis. Ein Zurückrollen ohne Datenbank ist ungefährlich: Der alte Code ignoriert Tabellen und Spalten; kopiert er eine Version, gehen die Verweise der Kopie verloren (der Kredit selbst nicht) – nach dem erneuten Update die Posten mit Kreditrate und Sondertilgung in der neuen Version wieder dem Kredit zuordnen. Kapazität: höchstens 20 Kredite mit je 100 Sondertilgungen und 100 Bankständen; der Tilgungsplan wird bei jedem Aufruf berechnet (wenige Millisekunden je Kredit), nichts wird gespeichert.

**Release-Notiz Altersvorsorge (Issue #114, Stufe 4, Migration `0023_finanzen_altersvorsorge`):** Additiv: neue Tabellen `fin_subsidy_model`, `fin_subsidy_rule`, `fin_pension`, `fin_pension_child`, `fin_pension_year`; bestehende Tabellen bleiben unverändert. **Nach dem Update:** unter Finanzen → Konten → Fördermodelle die passenden Vorlagen übernehmen und die Werte gegen die Quelle prüfen, dann bei jedem Konto der Art Altersvorsorge den Vertrag einrichten. Ein Zurückrollen ohne Datenbank ist ungefährlich: Der alte Code ignoriert die Tabellen; löscht er ein Konto mit Vertrag, gehen Vertrag und Beitragsjahre mit (`cascade`) – mit dem alten Code deshalb Vorsorgekonten nur archivieren. Kapazität: höchstens 20 Fördermodelle mit je 20 Fassungen, je Vertrag 10 Kinder und eine Zeile je Beitragsjahr; die Zulagen werden bei jedem Aufruf berechnet (Bruchteile einer Millisekunde), nichts wird gespeichert.

**Release-Notiz Schule (Issue #66, Migration `0025_schule`):** Additiv: nur neue Tabellen `school_plan`, `school_period`, `school_subject`, `school_lesson`, `school_block`, `school_day_change`, `school_grade`; bestehende Tabellen bleiben unverändert. **Nach dem Update:** Personen, die Kinder sind, unter Einstellungen → Personen auf die Rolle „Kind“ prüfen, dann unter Schule → Bearbeiten die Pläne anlegen. Ein Zurückrollen ohne Datenbank ist ungefährlich: Der alte Code fasst die Tabellen nicht an; nur ein Löschen einer Person entfernt dann deren Pläne und Noten mit (`cascade`). Kein Hintergrundjob, keine neue Umgebungsvariable, kein neuer Check in `status.sh`. Die Ferientabelle `school-holidays.ts` wirkt auch auf die Stundenpläne (jährliche Nachpflege, Abschnitt 3).

**Release-Notiz Kindersparplan (Issue #157, Migration `0027_kindersparplan`):** Additiv: nur neue Tabellen `kid_savings_account`, `kid_savings_rule`, `kid_savings_entry`; bestehende Tabellen bleiben unverändert. **Nach dem Update:** unter Sparen → Sparkonto anlegen für jedes Kind den Sparplan eintragen (Beginn, Sparrate, Zinssatz, Rhythmus); ein Beginn in der Vergangenheit rechnet Sparraten und Zinsen rückwirkend. Ein Zurückrollen ohne Datenbank ist ungefährlich: Der alte Code fasst die Tabellen nicht an; nur ein Löschen einer Person entfernt dann deren Sparkonto mit (`cascade`). Kein Hintergrundjob (Sparraten und Zinsen werden beim Aufruf berechnet), keine neue Umgebungsvariable, kein neuer Check in `status.sh`.

**Release-Notiz Rente (Issue #153, Stufe 1, Migration `0028_rente`):** Additiv: nur neue Tabellen `fin_retirement`, `fin_retirement_person`, `fin_retirement_income`, `fin_retirement_item`, `fin_retirement_extra`, `fin_retirement_account`; bestehende Tabellen bleiben unverändert. **Nach dem Update:** unter Finanzen → Rente → Einrichten Geburtsdaten und Annahmen eintragen, danach die Renteninformationen und den Bedarf prüfen. Ein Zurückrollen ohne Datenbank ist ungefährlich: Der alte Code fasst die Tabellen nicht an; nur ein Löschen einer Person oder eines Kontos entfernt die zugehörigen Zeilen mit (`cascade`). Kein Hintergrundjob (alles wird beim Aufruf berechnet), keine neue Umgebungsvariable, kein neuer Check in `status.sh`.

**Release-Notiz Entnahme je Konto (Issue #153, Migration `0029_rente_entnahme`):** Additiv: zwei neue Spalten in `fin_retirement`. Die bisherige Einstellung bleibt, Altersvorsorgekonten rechnen zunächst weiter mit Verzehr bis zum selben Alter. **Das Ergebnis kann sich ändern:** Depots und Altersvorsorge wachsen jetzt mit der Rendite aus ihrem Sparplan statt mit der gemeinsamen Annahme.

**Release-Notiz Entnahmeplan wie in der Rente (ohne Migration):** Der Entnahmeplan der Depots rechnet jetzt wie die Rente: heutige Kaufkraft, mit der Inflation steigende Entnahme, Rendite und Inflation aus den Einstellungen der Rente. **Die Beträge auf der Kontoseite sind dadurch meist niedriger als vorher;** der gleichbleibende Betrag steht als „ohne Inflationsausgleich“ dabei. Das Ergebnis der Rente ändert sich nicht.

**Release-Notiz Vermögenswirksame Leistungen (Issue #175, Migration `0030_vermoegenswirksame_leistungen`):** Additiv: neue Spalten `fin_account.vl_start_month` und `vl_available_from` (leer), bestehende Konten bleiben unverändert. **Nach dem Update:** bei VL-Konten unter Bearbeiten die Art „Vermögenswirksame Leistungen“ wählen und den Monat der ersten Rate eintragen. Ein Zurückrollen ohne Datenbank ist ungefährlich: Der alte Code zeigt solche Konten als „Sonstiges“; speichert man sie dort, geht die Art verloren. Kein Hintergrundjob, keine neue Umgebungsvariable, kein neuer Check in `status.sh`.

**Release-Notiz Szenarien der Rente (Issue #153, Stufe 2, Migration `0031_rente_szenarien`):** Additiv: acht leere Spalten in `fin_retirement`. Bestehende Einstellungen sind das mittlere Szenario, das Ergebnis oben bleibt gleich. **Nach dem Update:** unter Finanzen → Rente → Einstellungen die vorgeschlagenen Annahmen für „vorsichtig“ und „optimistisch“ prüfen. Ein Zurückrollen ohne Datenbank ist ungefährlich: Der alte Code ignoriert die Spalten. Kein Hintergrundjob, keine neue Umgebungsvariable, kein neuer Check in `status.sh`.

**Release-Notiz Steuern und Kassenbeiträge (Issue #153, Stufe 3, Migration `0032_rente_regelwerte`):** Additiv: neue Tabelle `fin_retirement_rule`, neue Spalten `fin_retirement.joint_tax` (Standard: gemeinsam) und `reform` (aus) sowie `fin_retirement_income.tax` (leer). **Das Ergebnis ändert sich:** Statt der pauschalen Prozentsätze rechnet die App Steuern und Beiträge je Einnahme; die alten Prozentsätze bleiben gespeichert, zählen aber nicht mehr. **Nach dem Update:** unter Finanzen → Rente → Einstellungen Krankenversicherung und Steuererklärung prüfen, bei privaten Renten die Besteuerung, unter Abzüge → Regelwerte den Zusatzbeitrag der eigenen Kasse eintragen. Ein Zurückrollen ohne Datenbank ist ungefährlich: Der alte Code rechnet wieder pauschal. Kein Hintergrundjob, keine neue Umgebungsvariable, kein neuer Check in `status.sh`.

**Release-Notiz Einmalzahlungen in Depots (Migration `0033_depot_einmalzahlungen`):** Additiv: neue Tabelle `fin_savings_deposit`. Nach einem Zurückrollen ohne Datenbank fehlen die Einmalzahlungen im Soll, die Daten bleiben erhalten.

**Release-Notiz Wiederkehrende Einmalzahlungen (Migration `0034_depot_wiederkehrend`):** Additiv: Spalten `every_months` (Standard 0 = einmalig) und `to_month` in `fin_savings_deposit`; bestehende Zahlungen bleiben einmalig. Nach einem Zurückrollen ohne Datenbank zählt von wiederkehrenden Zahlungen nur die erste.

**Release-Notiz Vertragsdaten (Issue #185, Migration `0035_vertragsdaten`):** Additiv: Spalten `provider` und `contract_number` in `fin_plan_item`, `power_of_attorney` in `fin_account`, alle zunächst leer. **Nach dem Update:** Anbieter und Nummern in der geltenden Version eintragen (gibt es schon eine Version für das nächste Jahr, auch dort), Vollmachten unter Konten → Bearbeiten. Nach einem Zurückrollen ohne Datenbank bleiben die Angaben erhalten; Versionen, die der alte Code kopiert, haben sie nicht.

**Release-Notiz Stichtag der Stände (Issue #224, Migration `0036_staende_stichtag`):** Additiv: Spalte `date` in `fin_balance`, zunächst leer = Monatsletzter; bestehende Stände rechnen unverändert. **Nach dem Update:** Stände, die mitten im Monat abgelesen wurden, auf der Seite des Monats mit dem richtigen Stichtag versehen, vor allem im laufenden Monat. Nach einem Zurückrollen ohne Datenbank rechnet der alte Code wieder mit dem Monatsletzten; ändert er einen Stand, bleibt dessen alter Stichtag stehen und ist nach dem nächsten Update zu prüfen.

**Release-Notiz Einkommensteuer (Issue #219, Migration `0037_einkommensteuer`):** Additiv: Spalte `tax_relevant` in `fin_plan_item`, zunächst aus. **Nach dem Update:** unter Finanzen → Plan → Einkommensteuer → Posten auswählen die relevanten Posten markieren (gibt es schon eine Version für das nächste Jahr, auch dort). Nach einem Zurückrollen ohne Datenbank bleiben die Haken erhalten; Versionen, die der alte Code kopiert, haben sie nicht.

### Versionen und Releases

Die Version steht in `package.json` und folgt SemVer, bezogen auf den Betrieb der App:

| Stelle | steigt, wenn | Beispiel |
| --- | --- | --- |
| Major (`2.0.0`) | das Update Handarbeit auf dem Pi braucht | neue Pflichtangabe in `.env`, Umbau der Docker-Konfiguration |
| Minor (`1.1.0`) | es neue Funktionen oder sichtbare Änderungen gibt | neuer Bereich, neue Seite |
| Patch (`1.0.1`) | nur etwas korrigiert wird | Fehlerbehebung, Abhängigkeiten, Texte |

- **Erhöhen:** im Pull Request mit `npm version minor --no-git-tag-version` (bzw. `major`, `patch`); das ändert `package.json` und `package-lock.json`. Nicht nötig, wenn sich an der App nichts ändert (nur Doku, CI, Website), und bei Pull Requests von Dependabot: Sie stehen in der Liste des nächsten Releases.
- **Release:** Landet eine neue Version auf `main`, legt die CI nach grünen Prüfungen den Tag `v1.1.0` und ein GitHub-Release an. Die Liste der Änderungen besteht aus den Titeln der Pull Requests – sie sollen also verständlich sein. Bei einem Major-Release die Handarbeit von Hand im Release ergänzen.
- **Anzeige:** Einstellungen → Über die App zeigt Version und Commit des Images, `scripts/status.sh` beides unter „Version“. Zwei parallele Pull Requests können dieselbe Nummer tragen; eindeutig ist der Commit.
- Der Pi folgt weiter `main`, nicht den Releases.

### Von Hand zurückrollen

Fällt ein Fehler erst später auf (die App ist gesund, aber eine Funktion falsch):

```bash
cd ~/apps/familienplaner
git log --oneline -5                       # Stand vor dem Update finden
ls -t backups/                             # Sicherung vor dem Update (Name enthält den alten Commit)
sudo docker compose stop familienplaner
git reset --hard <alter-commit>
sudo docker tag familienplaner:vorher familienplaner:latest
# Nur wenn das Update die Datenbank geändert hat (neue Migration) – Änderungen seit dem Update gehen verloren:
cp backups/<sicherung>.db data/familienplaner.db && rm -f data/familienplaner.db-wal data/familienplaner.db-shm
sudo docker compose up -d && scripts/status.sh
```

Danach den Fehler als Issue erfassen und über einen normalen PR beheben; das nächste `scripts/update.sh` bringt den Pi wieder auf `main`.

### Migrationen

- Migrationen laufen beim Start und lassen sich nicht automatisch rückgängig machen – deshalb die Sicherung vor jedem Update.
- Neue Migrationen sollen **additiv** sein (neue Tabellen und Spalten mit Standardwert). Umbenennen oder Löschen nur in zwei Schritten (erst nicht mehr benutzen, in einem späteren Release entfernen).

## 5. Überwachung

### Status auf einen Blick

```bash
scripts/status.sh
```

prüft: App antwortet (`/healthz`), Container läuft und ist gesund, Neustarts, Code- und Image-Stand (neue Commits auf `main`, Image älter als 35 Tage), Größe der Datenbank, Anhänge (Anzahl und Platz, Warnung ab 1 GB, `ATTACHMENTS_WARN_MB`), Kalender-Abgleich (Fehler, älter als 30 Minuten), Push-Benachrichtigungen (letzter Versand fehlgeschlagen), letztes Backup (älter als 26 Stunden oder Fehler im Log), Speicherplatz (ab 85 %), automatische Sicherheitsupdates des Betriebssystems (`unattended-upgrades` installiert und eingeschaltet), Ablauf des Heimnetz-Zertifikats (unter 14 Tagen). Warnungen erscheinen mit ⚠️ und einem Hinweis, was zu tun ist; das Skript endet dann mit 1.

### Statusseite in der App

Dieselben Punkte zeigt die App Admins unter **Einstellungen → Status** (Issue #125), auch vom Handy aus. Was der Container selbst sieht, prüft die Seite bei jedem Öffnen: App (Laufzeit, Arbeitsspeicher), Größe der Datenbank, Kalender-Abgleich, Anhänge (Anzahl und Platz, Warnung ab 1 GB), Speicherplatz im Datenordner, Push-Benachrichtigungen. Was nur auf dem Pi sichtbar ist (Container und Neustarts, Version und Updates, Alter des Images, Backup, automatische Sicherheitsupdates, Heimnetz-Zertifikat), schreibt `status.sh` bei **jedem** Lauf nach `data/host-status.json`; die Seite zeigt diesen Stand mit Zeitpunkt. Der Container bekommt dafür keine zusätzlichen Rechte (kein Docker-Socket, kein Zugriff auf Repo oder Logs). Ist der Stand älter als 26 Stunden, warnt die Seite – dann läuft der Status-Cron nicht. Kann `status.sh` die Datei nicht schreiben, warnt es selbst („Statusseite“). Die Übersicht der Einstellungen zeigt die Zahl der Warnungen.

### Täglich automatisch

```bash
crontab -e
# täglich 07:00: nur bei Warnungen eine Zeile ins Log
0 7 * * * cd $HOME/apps/familienplaner && scripts/status.sh --quiet >> logs/status.log 2>&1
```

Im Cron kann `sudo` kein Passwort abfragen: `status.sh --quiet` nutzt dann `sudo -n` und lässt die Container-Prüfungen weg, wenn das nicht geht – die Prüfung der App über `/healthz` und alle übrigen Punkte laufen trotzdem.

### Benachrichtigung aufs Handy

Admins bekommen neue Warnungen als Push-Nachricht (Issue #61), wenn sie unter **Mein Konto → Benachrichtigungen** das Gerät eingeschaltet und „Betriebswarnungen“ angehakt haben (Standard).

- Die App wertet alle 30 Minuten dieselben Punkte aus wie die Statusseite. Punkte vom Pi sind so aktuell wie der letzte Lauf von `status.sh`; läuft der Status-Cron nicht, ist auch das eine Warnung.
- Gemeldet wird, was bei zwei Prüfungen nacheinander auffällt, zwischen 8 und 21 Uhr, je Warnung einmal. Bleibt sie bestehen, kommt nach einer Woche eine Erinnerung. Ist alles in Ordnung, kommt nichts.
- Nicht gemeldet werden „Updates“ (neue Commits auf `main` sind keine Störung; ein altes Image wird gemeldet) und „Push“ selbst.
- **Grenze:** Ist die App, der Pi oder das Internet zu Hause aus, kann niemand etwas senden. Dafür bräuchte es eine Prüfung von außen ([offene Punkte](#11-offene-punkte)).

### Weitere Quellen

- `sudo docker compose logs --tail 100 familienplaner` – Fehler der App (Präfixe wie `[kalender]`).
- Kalender-Status in der App (Kalenderseite zeigt den letzten Fehler).
- `sudo docker compose ps` – Healthcheck alle 30 s. **Hinweis:** Docker startet einen als „unhealthy“ markierten Container nicht von selbst neu, nur einen beendeten. Deshalb prüft `status.sh` den Gesundheitszustand.

## 6. Backup und Wiederherstellung

### Was gesichert wird

| Sicherung | Inhalt | Wann | Aufbewahrung | Wo |
| --- | --- | --- | --- | --- |
| restic (verschlüsselt, `scripts/backup.sh`) | konsistente Kopie der Datenbank, `.env`, `backup.env`, Fotos aus `data/anhaenge/` (Issue #67) | täglich 03:30 | 14 täglich, 8 wöchentlich, 12 monatlich | NAS |
| Vor dem Update | Kopie der Datenbank (ohne Anhänge: das Zurückrollen fasst die Fotos nicht an, neue Dateien ohne Zeile räumt die App auf) | bei jedem `scripts/update.sh` | die letzten 10 | `backups/` auf dem Pi |
| Passwort-Manager | restic-Passwort, Google-Schlüssel (JSON), PIN des ersten Admins | bei Änderung | – | außerhalb des Pi |

Ohne das restic-Passwort ist das Backup wertlos – es gehört zusätzlich offline aufbewahrt.

**Anhänge (Issue #67):** Die Fotos liegen als Dateien in `data/anhaenge/` (im Container `/data/anhaenge`, Nutzer `node` mit UID 1000, Rechte `600`). `scripts/backup.sh` sichert den Ordner direkt; der Nutzer, der das Backup startet, muss deshalb die UID 1000 haben (auf dem Pi der erste Nutzer). Dateien werden nur einmal geschrieben (temporär, dann umbenannt) und nie geändert, daher ist keine Kopie nötig. Passen Datenbank und Ordner nach dem Zurückspielen nicht genau zusammen, räumt die App beim nächsten Aufräumen auf (Datei ohne Zeile, Zeile ohne Datei).

**Finanzdaten (Issue #114):** Seit Stufe 1 enthält die Datenbank die Familienfinanzen, seit Stufe 2 auch die Kontostände, seit Stufe 3 die Kredite, seit Stufe 4 die Altersvorsorge mit Geburtsdaten, seit Issue #153 die Rentenrechnung mit Geburtsdaten der Eltern. Jede Kopie (`backups/`, `data/`, DB-Kopien für Tests) ist deshalb vertraulich. Browser-Tests von Finanzseiten laufen nur mit der Test-Datenbank aus `scripts/finance-fixture.mjs` (erfundene Daten), nie mit einer Kopie der echten Datenbank. Der Excel-Export (Finanzen → Export) ist eine zusätzliche, von App und Pi unabhängig lesbare Sicherung – sinnvoll einmal im Jahr offline aufbewahren, aber kein Ersatz für das Backup. Er entsteht beim Herunterladen im Speicher; bei der größten erlaubten Datenmenge (30 Versionen à 300 Posten, 50 Konten) blockiert er die App auf dem Pi etwa 1–2 Sekunden. Bei üblichen Mengen sind es wenige hundert Millisekunden.

### Datenbank wiederherstellen

Bei defekter Datenbank (`integrity_check` meldet Fehler, App startet mit Datenbankfehlern) oder versehentlich gelöschten Daten:

```bash
cd ~/apps/familienplaner
scripts/backup.sh restic snapshots                 # passenden Stand wählen
scripts/backup.sh restic restore <snapshot-id> --target backups/restore
DB_NEU=$(find backups/restore -name familienplaner.db) && sqlite3 "$DB_NEU" 'pragma integrity_check'   # erwartet: ok

sudo docker compose stop familienplaner
mv data/familienplaner.db data/familienplaner.db.defekt-$(date +%Y%m%d)   # zur Analyse behalten
rm -f data/familienplaner.db-wal data/familienplaner.db-shm
cp "$DB_NEU" data/familienplaner.db && sudo chown 1000:1000 data/familienplaner.db
# Fotos (Issue #67), falls auch sie verloren sind: fehlende Dateien aus dem Backup ergänzen
ANH=$(find backups/restore -type d -name anhaenge) && [ -n "$ANH" ] && cp -an "$ANH"/. data/anhaenge/ && sudo chown -R 1000:1000 data/anhaenge
sudo docker compose up -d && scripts/status.sh
rm -rf backups/restore
```

Für einen Stand von kurz vor einem Update statt restic die passende Datei aus `backups/` nehmen.

Was seit dem Backup geändert wurde, ist verloren – außer Einkaufs-Änderungen, die noch offline auf einem Handy warten; sie werden beim nächsten Abgleich übertragen.

### Pi komplett ersetzen

1. Neuen Pi bzw. neue SD-Karte nach [Einrichtung](setup.md) Schritte 1–5 aufsetzen (Tailscale: altes Gerät in der Admin-Konsole entfernen, neues mit `tag:server`).
2. Vor dem ersten Start ins Repo-Verzeichnis legen: `.restic-password` aus dem Passwort-Manager, `backup.env` aus `backup.env.example` mit dem Ziel des Backups; dann `.env`, `backup.env` und die Datenbank aus dem restic-Backup zurückspielen (wie oben). Der Google-Schlüssel steckt in der Datenbank und ist damit wieder da.
3. `mkdir -p logs`, `sudo docker compose up -d --build`, `scripts/status.sh`, Backup-Cron und Status-Cron wieder einrichten.
4. Familiengeräte bleiben angemeldet (ihre Tokens stehen in der Datenbank); Handys ebenso.

### Wiederherstellung üben

Halbjährlich, ohne die laufende App anzufassen:

```bash
cd ~/apps/familienplaner
scripts/backup.sh restic restore latest --target backups/restore-test
DB=$(find backups/restore-test -name familienplaner.db)
sqlite3 "$DB" 'pragma integrity_check'                                            # ok
sqlite3 "$DB" 'select count(*) from person; select max(bought_at) from purchase'  # plausibel?
sqlite3 "$DB" 'select count(*) from fin_account; select count(*) from fin_plan_item'  # Finanzen da?
sqlite3 "$DB" 'select count(*) from attachment'; ls "$(find backups/restore-test -type d -name anhaenge)" | wc -l  # Fotos da?
rm -rf backups/restore-test
```

## 7. Störungen

Für Probleme bei der Einrichtung (DNS, Zertifikate, Tailscale) siehe [Fehlersuche](setup.md#fehlersuche). Für Sicherheitsvorfälle siehe [Vorfälle](sicherheit.md#8-vorfälle).

| Symptom | Prüfen | Beheben |
| --- | --- | --- |
| App nicht erreichbar | `scripts/status.sh`, `sudo docker compose ps`, `tailscale status` | `sudo docker compose up -d`; Logs lesen; Pi neu starten |
| Container „unhealthy“ oder startet immer wieder | `sudo docker compose logs --tail 100 familienplaner` | nach einem Update: [von Hand zurückrollen](#von-hand-zurückrollen); bei Datenbankfehlern: [wiederherstellen](#datenbank-wiederherstellen) |
| `scripts/update.sh` meldet „Image nicht ladbar“ | CI auf `main` (GitHub → Actions): läuft noch oder rot? `denied`/`unauthorized`: Package nicht öffentlich | CI abwarten bzw. reparieren, Package öffentlich schalten, dann erneut starten; die App läuft solange unverändert |
| `scripts/update.sh` meldet „alter Stand läuft wieder“ | Logs in der Ausgabe | Fehler als Issue erfassen, im Code beheben |
| `scripts/update.sh` meldet „alter Stand startet nicht“ | `sudo docker compose logs` | Datenbank aus `backups/` prüfen (`integrity_check`), sonst aus restic wiederherstellen |
| `database is locked` im Log | läuft ein zweiter Prozess auf der Datei (z. B. `sqlite3` ohne `.backup`)? | anderen Zugriff beenden; die App wartet bis zu 5 s |
| `SQLITE_CORRUPT`, `integrity_check` nicht `ok` | SD-Karte (`dmesg \| grep -i mmc`) | [Datenbank wiederherstellen](#datenbank-wiederherstellen); SD-Karte tauschen |
| Dateisystem plötzlich schreibgeschützt | `dmesg`, `mount \| grep ' / '` | SD-Karte stirbt: sofort Backup prüfen, Pi auf neuer Karte aufsetzen |
| Speicher voll | `df -h`, `sudo docker system df` | `sudo docker image prune -a` (nicht laufende Images), alte Sicherungen in `backups/` löschen, Logs prüfen |
| Kalender zeigt Fehler | Kalenderseite, `scripts/status.sh` | Fehlertext beachten: Freigabe des Kalenders, Schlüssel gültig?, Google erreichbar? |
| Benachrichtigungen kommen nicht an, Status warnt bei „Push“ | „Testnachricht senden“ unter Mein Konto; Logs `[push]`; blockiert Pi-hole einen Push-Dienst? | Erlaubnis in den Einstellungen des Handys prüfen, unter Mein Konto aus- und wieder einschalten. „Auf diesem Gerät nicht verfügbar“: `ORIGIN` in `.env` prüfen |
| Handy zeigt nach einem Update Fehler oder alte Seiten | – | App einmal schließen und neu öffnen bzw. Seite neu laden (Service Worker holt die neue Version) |
| Offline-Änderungen kommen nicht an | Einkaufsliste zeigt wartende Änderungen | App mit Verbindung öffnen; abgemeldet? Neu anmelden (die Warteschlange bleibt erhalten) |
| Backup schlägt fehl | `logs/backup.log`, `scripts/backup.sh restic snapshots` | NAS erreichbar? `backup.env` und `.restic-password` vorhanden? Meldung „data/anhaenge nicht lesbar“: Backup als Nutzer mit UID 1000 starten |
| Foto-Upload meldet „Die Datei ist zu groß“ oder bricht ab | `BODY_SIZE_LIMIT` im Container (`sudo docker compose exec familienplaner env`) | steht im `Dockerfile` (6M); nach einem eigenen Build fehlt er evtl. – Image neu bauen |
| Vorschaubilder fehlen, Logs zeigen `[anhaenge]`-Fehler | `ls -l data/anhaenge`, Rechte (UID 1000) | Rechte korrigieren (`sudo chown -R 1000:1000 data/anhaenge`); Zeilen ohne Datei entfernt das tägliche Aufräumen |
| `scripts/status.sh` warnt bei Anhängen (über 1 GB) | Einstellungen → Anhänge | Frist verkürzen; „Behalten“-Fotos prüfen. Hart begrenzt sind Anhänge auf 2 GB |
| `scripts/status.sh` warnt bei „OS-Updates“ | `apt-config dump \| grep Periodic` | `sudo apt install -y unattended-upgrades`, dann `sudo dpkg-reconfigure -plow unattended-upgrades` und „Ja“ wählen |

Nach jeder größeren Störung: kurz als Issue festhalten (Ursache, Behebung) und, wenn sinnvoll, dieses Dokument oder `status.sh` ergänzen.

## 8. Kapazität und Lebenszyklus

**Datenmengen** (eine Familie, grob geschätzt):

| Daten | Wachstum | Begrenzt durch |
| --- | --- | --- |
| Kalender-Cache | konstant (wenige hundert Termine) | Fenster −92 / +550 Tage |
| Sitzungen | konstant | abgelaufene werden beim Anmelden gelöscht |
| Offline-Abgleich (`shopping_sync_op`) | konstant | Aufräumen nach 60 Tagen |
| Kaufhistorie, Aktivitäten, Essensplan | einige tausend Zeilen pro Jahr | – (bleibt im Megabyte-Bereich; für Statistiken gewollt) |
| Finanzen: Posten, Buchungen, Protokoll (`fin_*`) | ~50 Posten und ~100 Buchungen je Version und Jahr; Protokoll vor allem durch die Freigaben (jede PIN-Freigabe und jeder Fehlversuch ein Eintrag): bei zwei Eltern und täglicher Nutzung etwa 1.000–2.000 Zeilen im Jahr | Obergrenzen im Fachmodul (30 Versionen, 300 Posten je Version); auch nach Jahren nur wenige hundert KB, kein Aufräumen nötig |
| Anhänge (Fotos, Issue #67) | je Foto 300–600 KB (im Browser verkleinert), ohne JavaScript bis 5 MB. Bei etwa fünf Fotos pro Woche bleiben durch die Frist einige 10 MB stehen; was „Behalten“ ist, wächst um etwa 100–150 MB im Jahr | Frist nach Erledigen bzw. Terminende (Standard 30 Tage, Einstellungen → Anhänge), höchstens 10 je Todo bzw. Termin, insgesamt höchstens 2 GB; „Behalten“-Fotos wachsen ohne Grenze bis dahin |
| Schule (Issue #66): Pläne, Änderungen, Noten (`school_*`) | je Kind und Halbjahr ein Plan mit wenigen hundert Zeilen; einige Dutzend Änderungen und Noten im Jahr | Obergrenzen im Fachmodul (10 Pläne, 400 Änderungen, 1.000 Noten je Kind); kein Aufräumen nötig, alte Pläne lassen sich von Hand löschen |
| Push (`push_subscription`, `push_setting`, Issue #234) | höchstens eine Zeile je Sitzung und eine je Person | verschwindet mit der Sitzung; kein Aufräumen nötig |
| Kindersparplan (Issue #157): Sparpläne und Buchungen (`kid_savings_*`) | je Kind wenige Versionen und einige Dutzend Buchungen im Jahr; Sparraten und Zinsen werden berechnet, nicht gespeichert | Obergrenzen im Fachmodul (120 Versionen, 5.000 Buchungen je Konto); die Rechnung läuft je Aufruf über alle Monate seit Beginn (Bruchteile einer Millisekunde), kein Aufräumen nötig |
| Docker-Logs | konstant | 3 × 10 MB je Container |
| Sicherungen vor Updates | konstant | die letzten 10 |

Die Datenbank bleibt über Jahre im niedrigen zweistelligen Megabyte-Bereich. Wächst sie deutlich schneller, zeigt `status.sh` das an – dann Ursache suchen.

**SD-Karte:** WAL-Modus, Kalender schreibt nur bei Änderungen, log2ram. Mittelfristig NVMe-SSD ([setup.md 7.3](setup.md#73-später-nvme-ssd)).

**Lebenszyklus der Plattform:**

| Komponente | Stand | Handlungsbedarf |
| --- | --- | --- |
| Node.js 24 LTS | Wartung bis April 2028 | 2027 auf das nächste LTS (Node 26) umstellen: `.nvmrc`, `Dockerfile`, `@types/node`, CI |
| Raspberry Pi OS | Debian-Version mit `cat /etc/os-release` prüfen; Sicherheitsupdates gibt es etwa drei Jahre je Version | rechtzeitig vor Ende auf die nächste Version wechseln (am einfachsten: neue SD-Karte nach [Pi komplett ersetzen](#pi-komplett-ersetzen)) |
| SvelteKit, Drizzle, Vite | über Dependabot | Major-Updates einzeln prüfen |
| Hardware Pi 5 | – | bei Defekt: [Pi komplett ersetzen](#pi-komplett-ersetzen) |

## 9. Sicherheit im Betrieb

Die Maßnahmen stehen im [Sicherheitskonzept](sicherheit.md#4-sicherheit-im-betrieb): Tailscale-Zugriffsregeln, Container-Härtung, Geheimnisse mit Rechten `600`, automatische Updates, verschlüsseltes Backup, Vorgehen bei Vorfällen. Für den laufenden Betrieb heißt das vor allem: Updates nicht liegen lassen (Abschnitt 3) und die halbjährliche Prüfung der Geräte und Zugänge.

## 10. Betriebsregeln für neue Features

Diese Regeln gelten für jede Änderung. Sie sind Teil der [Definition of Done](qualitaet.md#8-definition-of-done).

**Konfiguration**

- [ ] Neue Umgebungsvariablen in `src/env.ts` (mit Beschreibung und Standardwert), in `.env.example` und in der Tabelle in [setup.md, Schritt 4](setup.md#4-app-auf-dem-pi-starten). Die App startet auch ohne optionale Werte (Funktion dann „nicht eingerichtet“ statt Absturz).

**Daten**

- [ ] Persistente Daten nur in der Datenbank oder unter `/data` – das restliche Dateisystem des Containers ist schreibgeschützt.
- [ ] Migrationen additiv; nichts umbenennen oder löschen, was die vorige Version noch braucht.
- [ ] Wachsende Tabellen: Aufräumregel oder Begründung, warum das Wachstum klein bleibt; in [Abschnitt 8](#8-kapazität-und-lebenszyklus) eintragen.
- [ ] Neue Dateien außerhalb der Datenbank (Uploads, Schlüssel) ins Backup aufnehmen und hier dokumentieren.

**Laufzeit**

- [ ] Hintergrundaufgaben nur über `init` in `hooks.server.ts`, nicht beim Build, mit Sperre gegen doppelte Läufe (Muster: Kalender-Abgleich) und `unref()`.
- [ ] Externe Dienste mit Zeitlimit; Ausfälle führen zu einer deutschen Fehlermeldung und einem Status, nicht zum Absturz.
- [ ] Logs mit Präfix `[bereich]`, ohne Geheimnisse und ohne persönliche Daten; keine Logs bei jedem Seitenaufruf.
- [ ] Sparsam mit dem Pi: keine Abfragen in Schleifen, keine dauerhaft laufenden Timer pro Anfrage; Schreibzugriffe nur bei echten Änderungen.

**Überwachung und Doku**

- [ ] Kann die neue Funktion still ausfallen (z. B. ein externer Dienst), bekommt sie einen Status in der App und eine Prüfung in `scripts/status.sh`.
- [ ] Neue regelmäßige Aufgaben oder Störungsbilder in Abschnitt 3 bzw. 7 eintragen; Einrichtungsschritte in [setup.md](setup.md).

## 11. Offene Punkte

| Punkt | Vorschlag | Issue |
| --- | --- | --- |
| Lebenszeichen von außen | Warnungen kommen als Push aus der App; ist die App oder der Pi ganz aus, merkt es nur die Familie. Möglich wäre ein externer Dienst, der sich meldet, wenn der Pi sich nicht mehr meldet | #61 |
| Zweite Backup-Kopie außer Haus | NAS steht im selben Haus (Brand, Diebstahl): zweites restic-Ziel in der Cloud (verschlüsselt), z. B. wöchentlich | #73 |
| SD-Karte | NVMe-SSD nachrüsten, wenn die Karte Fehler zeigt oder spätestens nach 2–3 Jahren | #74 |
| Plattform-Lebenszyklus | Node 26 LTS 2027, Debian-Version des Pi festhalten ([Abschnitt 8](#8-kapazität-und-lebenszyklus)) | #75 |
| Bestehenden Pi nachrüsten | unattended-upgrades, sqlite3, erstes `scripts/update.sh`, Status-Cron | #76 |

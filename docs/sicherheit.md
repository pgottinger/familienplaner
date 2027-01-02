# Familienplaner – Sicherheitskonzept

Dieses Dokument beschreibt, **wovor** der Familienplaner geschützt wird, **wie** das in App, Betrieb und Entwicklung umgesetzt ist und **welche Regeln** für jede künftige Änderung gelten. Die verbindliche Kurzfassung für neue Features sind die [Sicherheitsregeln](#7-sicherheitsregeln-für-neue-features); sie sind Teil der [Definition of Done](qualitaet.md#8-definition-of-done).

Angrenzende Dokumente: [Architektur](architektur.md#10-anmeldung-familiengerät-und-sicherheit) (technische Umsetzung von Anmeldung und Familiengerät), [Einrichtung – Sicherheit](setup.md#sicherheit) (Tailscale, Zugriffsregeln, Geheimnisse auf dem Pi), [Qualität und Tests](qualitaet.md).

Stand: 14.12.2026 (Issue #24).

Wo diese Maßnahmen im aktuellen Stand Lücken haben, steht im [Bedrohungsmodell](bedrohungsmodell.md) (STRIDE-Analyse mit Befundliste und Issue-Vorschlägen, Issue #49).

## Inhalt

1. [Schutzbedarf](#1-schutzbedarf)
2. [Bedrohungen und Maßnahmen](#2-bedrohungen-und-maßnahmen)
3. [Sicherheit der Anwendung](#3-sicherheit-der-anwendung)
4. [Sicherheit im Betrieb](#4-sicherheit-im-betrieb)
5. [Sicherheit in der Entwicklung](#5-sicherheit-in-der-entwicklung)
6. [GitHub-Repository](#6-github-repository)
7. [Sicherheitsregeln für neue Features](#7-sicherheitsregeln-für-neue-features)
8. [Vorfälle](#8-vorfälle)
9. [Restrisiken und offene Punkte](#9-restrisiken-und-offene-punkte)

## 1. Schutzbedarf

| Was | Beispiele | Vertraulichkeit | Integrität | Verfügbarkeit |
| --- | --- | --- | --- | --- |
| Termine der Familie | Arzttermine, Schule, Urlaub, Orte | **hoch** (verrät, wann wer wo ist und wann das Haus leer ist) | mittel | mittel |
| Personen | Namen, Kürzel, Google-Adressen, Kinder | **hoch** | mittel | niedrig |
| Familienfinanzen (Issue #114, ab Stufe 1) | Einkommen, Kontostände, Kredite, Altersvorsorge; Protokoll `fin_audit` ohne Beträge | **sehr hoch**, auch gegenüber den Kindern | **hoch** | niedrig (Export als Rückfallebene) |
| Anhänge (Issue #67) | Fotos von Elternbriefen, Einladungen, Schreiben an Todos und Terminen | **hoch** (Namen, Adressen, Gesundheit, Schule) | mittel | niedrig (Backup; die meisten werden nach 30 Tagen ohnehin gelöscht) |
| Schule (Issue #66) | Stundenpläne der Kinder mit Betreuung, Noten | **hoch** (der Plan verrät, wann ein minderjähriges Kind wo und allein unterwegs ist; Noten sind persönlich) | mittel (ein falsches „aus um“ heißt: ein Kind wartet) | niedrig |
| Kindersparplan (Issue #157) | Kontostand, Sparrate, Ein- und Auszahlungen mit Text der Eltern | mittel (Geldbeträge der Kinder; innerhalb der Familie bewusst für alle sichtbar) | niedrig (virtuelles Konto, kein echtes Geld) | niedrig |
| Listen, Essensplan, Aufgaben, Statistik | Einkäufe, Ausgaben, wer was erledigt | mittel | mittel | mittel (Einkauf: hoch, offline abgesichert) |
| Zugangsdaten | PIN-Hashes (kurze PINs sind aus einer Kopie in Minuten herauszufinden), Sitzungs- und Geräte-Tokens | **hoch** | **hoch** | – |
| Schlüssel | Google-Dienstkonto (darf Termine schreiben), Push-Schlüssel der App, künftig Claude-API-Schlüssel, restic-Passwort | **sehr hoch** | **sehr hoch** | – |
| Code und Build | Repository, CI, Docker-Image | mittel | **hoch** (manipulierter Code läuft mit allen Daten) | niedrig |

Daraus folgt: Die App darf **nie öffentlich** erreichbar sein, Schlüssel und Tokens müssen besonders geschützt werden, und die **Lieferkette** (Abhängigkeiten, Actions, Images) ist so wichtig wie der eigene Code.

## 2. Bedrohungen und Maßnahmen

| Bedrohung | Wahrscheinlichkeit | Maßnahmen | Abschnitt |
| --- | --- | --- | --- |
| Angriff aus dem Internet | gering | App lauscht nur auf `127.0.0.1`; Zugang nur über Tailscale oder im Heimnetz; kein Port am Router | [4](#4-sicherheit-im-betrieb) |
| Fremdes oder verlorenes Gerät im Tailnet/WLAN | mittel | Tailscale-Zugriffsregeln, Geräte entfernen; Login mit PIN und Sperre; Sitzungen beenden | [3](#3-sicherheit-der-anwendung), [8](#8-vorfälle) |
| Familienmitglied oder Besuch handelt als jemand anderes | mittel | Login je Person; am Familiengerät bewusst offen („Wer bist du?“); Admin-Rechte nur für Eltern | [3](#3-sicherheit-der-anwendung) |
| Fremde Webseite lässt den Browser Aktionen ausführen (CSRF, Clickjacking) | gering | Origin-Prüfung von SvelteKit, `sameSite=lax`, `frame-ancestors 'none'` | [3](#3-sicherheit-der-anwendung) |
| Eingeschleuster Code über Inhalte (XSS), z. B. aus Google-Terminen oder Rezept-Links | gering | Svelte maskiert alle Ausgaben, kein `{@html}`, Links nur `http(s)`, Content Security Policy | [3](#3-sicherheit-der-anwendung) |
| Kompromittierte Abhängigkeit oder GitHub Action | mittel | wenige Abhängigkeiten, Lockfile, Install-Skripte nur freigegeben, Dependabot mit Wartezeit, `npm audit`, Actions per SHA | [5](#5-sicherheit-in-der-entwicklung) |
| Geheimnis landet im Repository | mittel | `.gitignore`, Geheimnissuche in der CI, Schlüssel nur auf dem Pi | [5](#5-sicherheit-in-der-entwicklung) |
| Ausbruch aus dem Container | gering | Nutzer `node`, schreibgeschütztes Dateisystem, keine Capabilities, `no-new-privileges` | [4](#4-sicherheit-im-betrieb) |
| Diebstahl von SD-Karte oder Backup | gering | Backup mit restic verschlüsselt; lokale Sicherungen nur für den Nutzer lesbar; Tokens nur als Hash in der DB. **Nicht geschützt:** PINs (4–8 Ziffern sind aus dem scrypt-Hash in Minuten bis Tagen durchprobiert) und der Google-Schlüssel in `app_setting` – wer eine Kopie der Datenbank hat, hat beides. Deshalb keine anderswo genutzten PINs (Hinweis an der Eingabe und in der Hilfe, TM-08) | [4](#4-sicherheit-im-betrieb) |
| Datenverlust (Defekt, Fehlbedienung, fehlerhafte Migration) | mittel | tägliches Backup, Backup vor Schemaänderungen, Rückgängig bei Löschungen | [4](#4-sicherheit-im-betrieb), [Qualität](qualitaet.md) |

## 3. Sicherheit der Anwendung

### Netz und Transport

- Die App bindet im Container an alle Schnittstellen, nach außen aber nur an `127.0.0.1:3000`. HTTPS terminieren `tailscale serve` bzw. Caddy mit dem Tailscale-Zertifikat.
- `ORIGIN` in `.env` muss die echte HTTPS-Adresse sein – SvelteKit prüft damit die Herkunft von Formularen.

### Anmeldung und Sitzungen

- Jede Person hat einen eigenen Login mit **PIN** (4–8 Ziffern), gespeichert als scrypt-Hash. Der Hash schützt eine kurze PIN nur gegen Raten über die Anmeldung, nicht gegen jemanden mit einer Kopie der Datenbank: Die wenigen möglichen PINs sind dort schnell durchprobiert. Die App rät deshalb an der PIN-Eingabe und in der Hilfe, keine anderswo genutzte PIN zu wählen (TM-08, #100). Nach **5 Fehlversuchen** ist die Person **15 Minuten** gesperrt. Jeder Versuch wird **vor** dem scrypt-Vergleich synchron als Fehlversuch verbucht und bei richtiger PIN zurückgenommen; so lässt sich die Sperre auch mit vielen gleichzeitigen Anfragen nicht umgehen (TM-01, #93).
- Zusätzlich gilt ein **globales Limit** von 20 PIN-Prüfungen je Minute für alle Personen zusammen (Login und „PIN ändern“); darüber antwortet die App mit 429. Abgelehnte Versuche zählen nicht zur Sperre der Person. Das Fenster liegt nur im Speicher und beginnt nach einem Neustart leer.
- Sitzungen: zufälliges Token (24 Byte) im Cookie `session` (`httpOnly`, `secure`, `sameSite=lax`); in der Datenbank steht nur der SHA-256-Hash. Laufzeit 30 Tage, gleitend verlängert. Persönliche Anmeldung am Familiengerät: 15 Minuten ohne Aktivität, höchstens 1 Stunde, danach Kioskmodus (#94).
- **PIN ändern** beendet alle anderen Sitzungen der Person; **PIN zurücksetzen** (Admin) beendet alle Sitzungen der betroffenen Person und hebt die Sperre auf.
- Abmelden löscht die Sitzung auf dem Server und schickt `Clear-Site-Data: "storage"` (Offline-Daten, Service Worker).
- Weiterleitungen nach dem Login nur auf eigene Pfade (`safeRedirectTarget`).

### Familiengerät

- Ein Admin richtet das Gerät ein; es bekommt ein eigenes Token (Cookie `device`, 400 Tage, nur Hash gespeichert). Admins können Geräte jederzeit entfernen.
- **Gerät abmelden** am Gerät selbst geht nur mit der PIN einer Admin-Person (`/geraet/abmelden`, TM-11/#103): Personen ohne Admin-Recht werden vor jeder PIN-Prüfung abgewiesen, die PIN prüft `checkPersonPin` (Sperre und globales Limit wie beim Login, Fehlversuche zählen mit). Das normale Abmelden (`/logout`) beendet nur Sitzungen und entfernt nie ein Gerät.
- Am Gerät ist **niemand angemeldet**. Änderungen, bei denen die Person zählt (Todo abhaken, Aufgabe erledigt oder übernommen, Einkauf abschließen, Gericht bewerten – Liste `ACTOR_ACTIONS` nach Route-ID in `src/lib/kiosk.ts`), brauchen die Auswahl „Wer bist du?“; sie gilt nur für genau diese Anfrage und wird sofort vergessen. Ohne Auswahl antwortet der Server dort mit 409; der Hook entscheidet über `event.route.id` und den Action-Namen, nicht über den (evtl. kodierten) Pfad (TM-05, #97). Alle anderen Änderungen speichert das Gerät ohne Person (Issue #65). Einstellungen sind gesperrt (403). Im Bereich Schule (Issue #66) darf das Gerät alles, auch Pläne bearbeiten und Noten ansehen und erfassen (Entscheidung 25.12.2026).
- Die Auswahl „Wer bist du?“ bringt **nie** Admin- oder Elternrechte mit: `actorPerson` liefert immer `isAdmin: false` und die Rolle Kind (gewählt ist nicht angemeldet, TM-04/#96). Der Finanzbereich ist am Gerät immer gesperrt (403), auch nach der Auswahl eines Elternteils.
- Bewusste Entscheidung: Wer vor dem Gerät steht, kann für jede Person abhaken. Das Gerät gehört an einen Ort, an dem nur die Familie ist.

### Rechte

Jede Person hat eine **Rolle** – **Eltern** oder **Kind** (Issue #114, `person.role`). **Admin** ist ein eigenes Recht daneben und setzt die Rolle Eltern voraus (E-1).

| Rolle | Darf |
| --- | --- |
| nicht angemeldet | Login, Ersteinrichtung (nur solange es keine Person gibt), `/healthz` |
| Kind | alle gemeinsamen Bereiche lesen und ändern, eigene Darstellung und PIN |
| Eltern | zusätzlich die **Finanzen** (`/finanzen`) und Buchungen und Sparpläne der Sparkonten der Kinder (`/sparen`, nicht am Familiengerät; lesen dürfen alle) |
| Admin (immer Eltern) | zusätzlich Personen anlegen, ändern (auch Rolle und Admin-Recht), löschen, PINs zurücksetzen, Familiengeräte und Google Kalender verwalten, Betriebsstatus sehen |
| Familiengerät | wie Kind; wo die Person zählt, nur mit Auswahl je Änderung; keine Einstellungen, keine Finanzen – auch nicht nach „Wer bist du?“; Schule wie Kind, auch Noten (Issue #66); Sparen nur lesen (Issue #157) |
| persönlich am Familiengerät angemeldet (#94) | Rechte der Person (Eltern, Admin) für höchstens 1 Stunde, aber **keine Finanzen** (403, kein Menüpunkt) |

Die zentrale Prüfung steht in `src/hooks.server.ts` (Anmeldung für alles unter `(app)` und `/api`); Admin-Rechte prüft `requireAdmin()` in jedem `load` und jeder Action unter `einstellungen/`. Der letzte Admin und die letzte Person mit Rolle Eltern können weder gelöscht noch herabgestuft werden. Die eigene Rolle und das eigene Admin-Recht kann nur ein anderer Admin ändern. **Kritische Admin-Aktionen verlangen die eigene PIN** (TM-03, #95): Person anlegen, Rolle oder Admin-Recht ändern (eigenes Formular, „Daten speichern“ lässt die Rechte immer unverändert), PIN einer anderen Person zurücksetzen, Person löschen, Familiengerät einrichten und „Alle abmelden“. Geprüft wird mit `confirmAdminPin()` über `checkPersonPin()` – Fehlversuche zählen zur Sperre wie bei der Anmeldung. Die eigene PIN lässt sich nur unter „Mein Konto“ mit der alten PIN ändern, nicht in der Personenverwaltung. „Alle abmelden“ (Einstellungen → Familiengeräte) entfernt alle Familiengeräte und beendet alle Sitzungen außer der eigenen. Ein Rollenwechsel wirkt sofort, auch für laufende Sitzungen (der Hook liest die Person bei jeder Anfrage). Wechsel von Rolle und Admin-Recht sowie das Löschen eines Elternteils werden in `fin_audit` protokolliert (ohne Beträge); Eltern sehen das Protokoll unter Finanzen → Übersicht → Protokoll.

**Bereich nur für Eltern (Finanzen)** – drei Schichten:

1. **Hook** (`hooks.server.ts`, Erkennung über `event.route.id`, nicht den rohen Pfad): Für Anfragen auf `/(app)/finanzen…` und `/api/finanzen…` weist er **alles außer Seitenaufrufen** ab, bevor Code der Route läuft – Schreiben, Endpunkte und `__data.json`; ohne Anmeldung mit 401, Kinder, Familiengeräte und persönliche Anmeldungen am Gerät (gerätegebundene Sitzung, `locals.deviceSessionEndsAt`) mit 403 („Nur für Eltern“, bei `__data.json` als JSON). Am Gerät schon vor „Wer bist du?“ (403, nicht 409). Endpunkte sind nur unter `/api/finanzen` erlaubt; ein `+server.ts` unter `(app)/finanzen` lässt `finance-guard.spec.ts` scheitern. **Seitenaufrufe** lässt der Hook rendern (Umleitung zum Login bzw. Fehlerseite „Nur für Eltern“) und ersetzt die fertige Antwort nur, falls sie nicht 403 bzw. eine Umleitung ist – für Seiten allein reicht der Hook also **nicht**, weil ein `load` vorher schon gelaufen sein kann.
2. **Layout:** `finanzen/+layout.server.ts` ruft `requireParent(locals)` (`src/lib/server/auth/roles.ts`). Allein reicht das ebenfalls nicht: SvelteKit führt Layout- und Seiten-`load` parallel aus.
3. **Jede Route:** jedes `load` und jede Action unter `finanzen/` und `api/finanzen/` ruft als erste Zeile `requireFinance(event)` (`finanzen/shared.server.ts`, darin `requireParent(locals)` und danach die Freigabe mit PIN) bzw. auf der Freigabe-Seite selbst `requireParent(locals)`. `finance-guard.spec.ts` **führt** jeden Export als Kind, Familiengerät (mit und ohne Auswahl) und ohne Anmeldung aus, bei gesperrter Datenbank, und erwartet die Abweisung.

Zusammen gilt: Schreiben, Endpunkte und Datenabrufe sperrt schon der Hook allein; Seitenaufrufe sind durch Schicht 3 geschützt, Hook und Layout sichern zusätzlich die Antwort.

Der Menüpunkt erscheint nur für Eltern (`parentOnly` in `nav.ts`), nie am Familiengerät, auch nicht bei persönlicher Anmeldung dort. Startseite, Statistik und Hilfe zeigen keine Finanzdaten.

**Freigabe mit PIN (E-3, Stufe 1):** Zusätzlich zur Rolle fragt der Bereich die eigene PIN. Die Freigabe ist ein Zeitstempel an der **Sitzung** (`session.finance_unlocked_at`, nichts Zusätzliches im Cookie) und gilt 30 Minuten ohne Nutzung des Bereichs. Als Nutzung zählen nur Änderungen, echte Seitenaufrufe und die Meldung `POST /api/finanzen/aktiv`, die der Browser bei Bedienung und Seitenwechsel höchstens einmal pro Minute schickt (`FinanceActivity.svelte`) – **nicht** `__data.json`, das auch nach Live-Meldungen geladen wird; sonst hielte ein offener Tab die Freigabe ewig am Leben. Nach 30 Minuten ohne Bedienung wechselt die Seite im Browser von selbst zur PIN-Abfrage, damit keine Beträge stehen bleiben. Ohne Freigabe leiten Seitenaufrufe auf `/finanzen/freigabe` um, Änderungen und Endpunkte bekommen 403 (Guard-Test „Eltern ohne Freigabe“). Die PIN prüft `checkPersonPin` mit derselben Sperre und demselben globalen Limit wie die Anmeldung (TM-01); Fehlversuche zählen mit und stehen im Protokoll (ohne die PIN). Abmelden beendet die Freigabe mit der Sitzung, „Finanzen sperren“ (Übersicht) sofort; **PIN ändern** beendet alle anderen Sitzungen der Person und damit auch deren Freigaben. Das Ziel nach der Freigabe ist auf `/finanzen…` beschränkt (kein Open Redirect; `safeRedirectTarget` lässt seit dem Review nur sichtbare ASCII-Zeichen zu: aus `/\t/evil` machte der Browser sonst `//evil`, ein Zero-Width-Space führte zu einem Serverfehler).

**Weitere Kanäle (Stufe 1):**

- **Live-Abgleich:** Das Topic `finance` steht in `PARENT_ONLY_TOPICS` (`src/lib/live-topics.ts`); `/api/events` liefert es nur, wenn `parentAccess` „ok“ ist – Kinder und Geräte bekommen es weder ohne Filter noch mit `?topic=finance`. Das Ereignis enthält nur `{ topic }`, keine IDs, Personen oder Beträge.
- **Export** (`GET /api/finanzen/export`): Datei im Speicher, `cache-control: private, no-store`, nichts auf der Platte; jeder Export steht im Protokoll. Nur aus der App: Schickt der Browser `Sec-Fetch-Site`, muss es `same-origin` oder `none` sein (sonst 403); fehlt der Header, gilt der übliche Schutz durch Anmeldung und `sameSite=lax`. Eigener XLSX-Schreiber ohne neue Abhängigkeit (Prüfliste: wenige hundert Zeilen statt `exceljs`/SheetJS mit Altlasten). **Formel-Injektion:** Texte immer als `inlineStr`, nie ein `<f>`-Element; ein Test prüft `=HYPERLINK(…)`, `+1`, `-1`, `@SUM(…)`. Alle Text-Stile (auch Kopfzellen wie Kontonamen) tragen zusätzlich `quotePrefix` – so bleiben Texte wie „=1+1“ auch beim späteren Bearbeiten in Excel Text. Steuerzeichen werden entfernt, XML maskiert. Es gibt bewusst keinen CSV-Export.
- **Vertragsdaten (Issue #185):** Anbieter, Vertragsnummern und Vollmachten stehen nur im Finanzbereich und im Excel-Export, nicht im Protokoll und nicht in Logs. IBAN, Kontonummern und Zugangsdaten bleiben draußen (E-8).
- **Service Worker:** cacht nur `/`, `/einkauf` und Einkaufslisten; ein Test (`finance-logs.spec.ts`) stellt sicher, dass `/finanzen` nie dazukommt.
- **Logs:** Das Fachmodul `src/lib/server/finance/` loggt nichts mit Werten; `finance-logs.spec.ts` lässt nur feste Texte mit Präfix `[finanzen]` zu.
- **Protokoll** (`fin_audit`): Konten, Kategorien, Versionen, Posten, Sperren und Entsperren einer Version, Export, Freigabe und fehlgeschlagene Freigaben – mit Person und Zeitpunkt, **ohne Beträge** (E-16, Test über alle Einträge) und ohne PIN. Der Export enthält das Protokoll vollständig.
- **Schreibschutz alter Versionen (E-4):** Eine gesperrte Version lässt sich weder ändern noch umbenennen, verschieben oder löschen. Auch der Umweg über eine **andere** Version ist zu: Eine Änderung des Beginns oder das Löschen, das eine gesperrte Version wieder bearbeitbar machen würde, wird abgewiesen (Zustände vorher/nachher werden verglichen). Ebenso abgewiesen wird jede neue, verschobene oder gelöschte Version, die den **Zeitraum** einer gesperrten Version ändern würde (z. B. ein Einschub ab Juni in ein abgeschlossenes Jahr); nur die neueste Version ohne Ende darf eine neue ablösen (Jahreswechsel). Entsperren und Wieder-Sperren stehen im Protokoll. **Ausnahme (Entscheidung des Nutzers, Stufe 3):** Wird ein Kredit gelöscht, verlieren auch Posten gesperrter Versionen ihren Verweis auf ihn (`loan_id`/`loan_part` → leer, Fremdschlüssel `set null`); Beträge, Namen und alles andere der gesperrten Version bleiben unverändert, und die Rückfrage beim Löschen nennt die Zahl der betroffenen Posten.
- **Rückgängig beim Löschen eines Postens:** Der Server merkt sich den gelöschten Posten kurz unter einem Zufallsschlüssel (im Speicher, 10 Minuten, einmal gültig); der Browser schickt nur den Schlüssel zurück, nie die Werte. Archivierte Konten sind dabei nur erlaubt, wenn sie schon im Posten waren.
- **Konten löschen:** nur ohne Buchungen und nicht, solange das Konto Hauptkonto ist oder eine Version es als Hauptkonto nutzt (`fin_plan_main_account`, Fremdschlüssel `restrict`). Ein Konto mit Monatsständen lässt sich nur archivieren (E1, Fremdschlüssel `restrict`); ein Sparplan geht mit (`cascade`), die Rückfrage nennt ihn.
- **Monatsstände und Sparpläne (Stufe 2):** Jede Route ruft `requireFinance` (Guard-Test deckt die neuen Seiten automatisch ab, Smoke-Test: Kind → 403 auf `POST /finanzen/konten/staende`). Konfliktprüfung statt stillem Überschreiben: Formulare schicken den Zeitpunkt der letzten Änderung (`updated_at`) mit, ist er veraltet, wird **nichts** gespeichert. Protokoll je geändertem Stand bzw. Abschnitt („Stand „ETF-Depot“ 11/2026 geändert“), ohne Beträge (Test über alle Einträge). Rückgängig beim Löschen von Ständen und Abschnitten wie bei Posten (Schlüssel im Speicher, nie Werte im Browser); der Schlüssel gilt nur für die Person, die gelöscht hat, und nur auf der Seite desselben Kontos. Löschen eines Stands nur mit dem Zeitpunkt beim Laden (sonst Ablehnung statt übersprungener Konfliktprüfung). Obergrenzen: Kommentar 500 Zeichen, 20 Abschnitte je Konto (auch beim Wiederherstellen), Rendite ±20 %, Soll ±10 Mrd. €, Monate und Stichtage nicht in der Zukunft.
- **Kredite (Stufe 3):** Nur Eltern; alle Seiten unter `finanzen/kredite` rufen `requireFinance` (Guard-Test automatisch, Smoke-Test: Kind → 403 auf Liste, `__data.json`, `POST …/neu?/save` und `…/[id]/bank/__data.json` ohne Beträge; Familiengerät wie überall ohne Finanzen). Kredite sind keine Konten und keine Spalten (E-23c); der Verweis eines Plan-Postens (`loan_id`, `set null`) wird beim Speichern gegen die vorhandenen Kredite geprüft. Konfliktprüfung über `updated_at` bei Kredit, Sondertilgung, Abschnitt und Bankstand – auch beim Löschen (ohne oder mit veraltetem `loaded` → 409, nichts gelöscht; Smoke-Test); Löschen von Sondertilgung, Abschnitt und Bankstand mit Rückgängig (Schlüssel nur für dieselbe Person und denselben Kredit, beim Wiederherstellen erneut Obergrenze und belegter Monat/Tag geprüft). Löschen eines Kredits nur nach Rückfrage, die die Folgen nennt (Sondertilgungen, Bankstände, Abschnitte, Verweise in Posten). Protokoll ohne Beträge („Kredit „Baudarlehen“ angelegt“, „Kredit „Baudarlehen“: Sondertilgung ab 01/2024 angelegt“). Obergrenzen: 20 Kredite, 100 Sondertilgungen, 20 Abschnitte, 100 Bankstände je Kredit, Sollzins ≤ 20 %, Sondertilgungsrecht ≤ 100 %, Name 40 Zeichen; eine Rate von 0 € wird abgewiesen; rechnet der Tilgungsplan nicht durch (Rate deckt die Zinsen nicht, auch erst nach einem Abschnitt, oder mehr als 600 Monate), werden Kredit bzw. Abschnitt gar nicht gespeichert. Nach dem Löschen leitet die Seite auf die Liste um (`?geloescht=<Schlüssel>`); der Schlüssel in der Adresse verrät nichts und taugt nur für die Person, die gelöscht hat.
- **Altersvorsorge (Stufe 4):** Nur Eltern; alle Seiten unter `finanzen/foerdermodelle` und `finanzen/konten/[id]/vorsorge` rufen `requireFinance` (Guard-Test automatisch, Smoke-Test: Kind → 403 auf Liste, `__data.json`, `POST ?/template` und `…/vorsorge/__data.json` ohne Beträge). Das **Geburtsdatum** der zulageberechtigten Person steht nur am Vertrag im Finanzbereich, nicht an `person` (T-5), und nur, wenn es für Einmalbonus oder Frühstart-Rente nötig ist; Kinder als Verweis auf die Person mit Geburtsjahr. Parameter der Fördermodelle sind JSON, werden beim Speichern **und** beim Lesen streng geprüft (unbekannte Felder, Bereiche, höchstens 20 Stufen); ungültige gespeicherte Werte rechnen nicht, die Seite zeigt einen Hinweis. Quelle als Link nur für `https://`-Adressen, mit `rel="noopener noreferrer"`; kein `{@html}`. Konfliktprüfung über `updated_at` bei Modell, Fassung, Vertrag und Beitragsjahr; Löschen von Fassung und Beitragsjahr mit Rückgängig (Schlüssel nur für dieselbe Person und dasselbe Modell bzw. Konto), Vertrag und Modell mit Rückfrage; ein Modell mit Vertrag lässt sich nicht löschen. Protokoll ohne Beträge („Beitragsjahr 2027 von „…“ geändert“). Obergrenzen: 20 Modelle, 20 Fassungen, 10 Kinder, Quelle 500 Zeichen. Die App ist ausdrücklich **keine Steuer- oder Finanzberatung** (Hinweis in der Hilfe); Steuern rechnet sie nicht (E-14).
- **Rente (Issue #153):** Nur Eltern; alle Seiten unter `finanzen/rente` rufen `requireFinance` (Guard-Test automatisch, Smoke-Test: Kind → 403 auf Seite, `__data.json` und Actions). **Geburtsdaten** der Eltern, Angaben zur Krankenversicherung und Gehälter stehen nur in den `fin_retirement*`-Tabellen, nicht an `person`; das Protokoll nennt weder Beträge noch Geburtsdaten (Test). Zuordnen lassen sich nur Posten, die es im geltenden Plan gibt. Konfliktprüfung über `updated_at` bei Einstellungen, Regelwerten und Einnahmen; Löschen von Einnahmen und zusätzlichem Bedarf mit Rückgängig (Schlüssel nur für dieselbe Person, Obergrenzen erneut geprüft). Obergrenzen: 30 Einnahmen, 50 zusätzliche Posten, Prozentwerte 0–15 %, Alter 55–75 bzw. 75–110. „Was wäre, wenn …?“ (Stufe 2) liest nur Rentenalter und Sparbetrag aus der Adresse, nur Werte aus der festen Auswahl, und schreibt nichts. Regelwerte (Stufe 3) sind JSON und werden beim Speichern **und** Lesen auf Vollständigkeit und Bereich geprüft; beschädigte rechnen nicht. Neue Fassungen gibt es nur für das Jahr nach der neuesten, Quellen nur als `https://`-Link mit `rel="noopener noreferrer"`. „Früher in Rente“ liest Person und Alter aus der Adresse nur gegen die feste Auswahl.
- **Hauptkonten und Versionssperre (E-4):** Markieren, Abwählen und Archivieren eines Hauptkontos ändern nur nicht gesperrte Versionen; die Hauptkonten einer gesperrten Version ändert nichts außer dem Entsperren (Tests in `finance.spec.ts`, „Mehrere Hauptkonten“). Ein veraltetes Formular „Version bearbeiten“ wird abgelehnt (geladene Hauptkonten als verstecktes Feld), statt Änderungen am Konto still zurückzusetzen.
- **Eingaben:** `src/lib/server/finance/parse.ts` prüft Beträge (±10 Mio. €), Monate (1990–2100), Textlängen, feste Werte und IDs; Obergrenzen 50 Konten, 30 Kategorien, 30 Versionen, 300 Posten je Version, 10 Zielkonten je Umbuchung.
- **Keine Verschlüsselung einzelner Spalten:** Der Schlüssel läge auf demselben Pi und hülfe gegen die realistischen Angreifer (Kind mit eigener Anmeldung, gestohlene SD-Karte mit Schlüssel daneben) nicht. Schutz kommt aus Zugriffskontrolle, verschlüsseltem restic-Backup und TM-08.
- **Testdaten:** Browser-Tests der Finanzseiten nur mit erfundenen Daten (`scripts/finance-fixture.mjs`), nie mit einer Kopie der echten Datenbank.

Innerhalb der Familie gibt es bewusst **keine privaten Daten**: Alle sehen alle Listen, Termine und Aufgaben. **Ausnahme: die Finanzen** – sie sehen nur Eltern.

**Wertung (TM-06, #98):** Eine von jemand anderem erledigte Wochenaufgabe bzw. ein erledigtes Todo darf nur die Person selbst oder ein Elternteil wieder öffnen (das löscht den Wertungseintrag); eine Übernahme darf nur abgeben, wer übernommen hat, oder ein Elternteil. Erledigungen ohne Person darf jeder zurücknehmen. Die Regel steht in `src/lib/score/undo.ts` (`mayUndoFor`) und wird im Fachmodul geprüft; am Familiengerät gilt die gewählte Person als Kind. Zeitpunkte vom Gerät (Offline-Abgleich) gelten höchstens 14 Tage zurück (`MAX_BACKDATE_DAYS`, ältere werden auf die Grenze gesetzt).

### Demo-Modus (Issue #222)

Die Demo zeigt eine erfundene Familie mit vollen Rechten, im selben Prozess wie die echten Daten. Entscheidend ist die Trennung ([Architektur](architektur.md#demo-modus-issue-222)):

- **Im Zweifel ein Fehler, nie echte Daten:** Die Datenbank gehört zur Anfrage; ohne Kontext wirft jeder Zugriff. Ein ungültiges oder abgelaufenes Demo-Cookie bekommt gar keine Datenbank, sondern „Die Demo ist beendet“.
- **Starten** dürfen nur Eltern (`requireParent`), nie am Familiengerät, auch nicht nach persönlicher Anmeldung dort. Das Demo-Cookie ist `httpOnly`, `sameSite=lax`, `secure`.
- **Kein Umweg an der Finanz-PIN vorbei:** Der Start sperrt die Finanzen der echten Sitzung. „Beenden“ fragt keine PIN, die echte Sitzung ist danach offen wie vorher – das Gerät also nicht unbeaufsichtigt aus der Hand geben.
- **Gesperrt** sind Status, Google-Zugang, Familiengeräte, An- und Abmelden und das Ändern der PIN. Google wird nie angesprochen.
- **Grenzen:** eine Demo gleichzeitig, Fotos höchstens 50 MB unter `/tmp`, Ende nach 4 Stunden ohne Nutzung.
- **Prüfungen:** Smoke-Test (kein echter Name auf irgendeiner Demo-Seite, Änderungen und Live-Ereignisse bleiben auf ihrer Seite, ungültiges Cookie, Kind und Gerät), `context.spec.ts`, `blocked.spec.ts`.

### Eingaben und Ausgaben

- Alle Eingaben werden im Fachmodul geprüft (Typ, Länge, Format; IDs als UUID). Datenbankzugriffe laufen über Drizzle mit Parametern; Roh-SQL nur mit dem `sql`-Template (parametrisiert).
- Svelte maskiert alle Ausgaben. **`{@html}` ist verboten.**
- Links aus Daten (Rezept-Quelle, Google-Termin) nur mit `http:`/`https:` und mit `rel="noopener noreferrer"`. Geprüft wird mit `isWebUrl` bzw. `webUrlOrNull` aus `src/lib/url.ts` – beim Speichern bzw. Abgleich und noch einmal bei der Ausgabe (TM-07, #99).
- Größe von Anfragen: Der Node-Adapter begrenzt Bodies auf 6 MB (`BODY_SIZE_LIMIT` im Dockerfile, für Fotos; Standard wären 512 KB); der Offline-Abgleich nimmt höchstens 500 Operationen.
- **Uploads (Anhänge, Issue #67):** Neue Angriffsfläche sind Speicher-Erschöpfung und untergeschobene Dateitypen. Dagegen: nur angemeldet; Dateityp an den ersten Bytes (nur JPEG, PNG, WebP – kein SVG, kein HTML), nie am Namen oder am Typ aus dem Browser; höchstens 5 MB je Datei, 10 je Todo bzw. Termin und 2 GB insgesamt, nach dem Schreiben in einer Transaktion erneut geprüft; Dateiname ist die UUID aus der Datenbank (kein Pfad aus der Anfrage). Ausgeliefert wird nur über `GET /api/anhaenge/<uuid>` mit dem gespeicherten Typ, `nosniff`, eigener CSP `default-src 'none'; sandbox` und `private, no-store`. Fotos landen nicht bei Google; der Browser entfernt beim Verkleinern EXIF und GPS (ohne JavaScript bleibt die Originaldatei samt EXIF erhalten).
- Fehlerseiten zeigen in Produktion keine Stacktraces.

### HTTP-Header

| Header | Wert | Zweck |
| --- | --- | --- |
| `Content-Security-Policy` | nur eigene Quellen; Skripte nur mit Nonce von SvelteKit; `frame-ancestors 'none'`, `object-src 'none'`, `form-action 'self'` | XSS abschwächen, kein Einbetten |
| `X-Content-Type-Options` | `nosniff` | keine MIME-Rätselei |
| `X-Frame-Options` | `DENY` | Clickjacking (ältere Browser) |
| `Referrer-Policy` | `same-origin` | keine internen URLs an fremde Seiten |
| `Permissions-Policy` | Kamera, Mikrofon, Standort, Zahlung, USB aus | Browser-Funktionen nur bei Bedarf. Fotos für Anhänge kommen über `<input type="file">`: Das Betriebssystem öffnet Kamera oder Fotoauswahl, die Seite selbst greift nie auf die Kamera zu – `camera=()` bleibt deshalb aus |
| `Cross-Origin-Opener-Policy` | `same-origin` | Fensterzugriff fremder Seiten |
| `Strict-Transport-Security` | ein Jahr | nur HTTPS |
| `Cache-Control` | `private, no-store` für Seiten mit persönlichen Daten und für Fotos der Anhänge | nichts im HTTP-Cache |

Die CSP steht in `vite.config.ts` (`csp`), die übrigen Header in `src/hooks.server.ts`. Der Smoke-Test prüft sie.

### Daten auf den Geräten

- Offline gespeichert werden nur Einkaufslisten (IndexedDB) und die letzten Stände von Startseite und Einkauf (Cache des Service Workers); die Startseite enthält auch die Karte „Schule“ mit den nächsten drei Schultagen der Kinder (Issue #66). Sie sind nicht zusätzlich verschlüsselt; geschützt sind sie durch die Gerätesperre.
- Beim Abmelden und beim Umschalten in die Demo oder zurück werden sie gelöscht. Seiten der Demo speichert der Service Worker nicht.
- Benachrichtigungen zeigen Titel von Todos, je nach Einstellung des Handys auch auf dem Sperrbildschirm (Entscheidung zu Issue #234; Hinweis in der Hilfe). Admins bekommen außerdem Betriebswarnungen mit dem Text der Statusseite (Issue #61). Andere Inhalte, vor allem Finanzen, gehören nicht in Nachrichten.

### Externe Dienste

- **Google Kalender:** Dienstkonto mit Scope `calendar.events`, nur für den freigegebenen Familienkalender. Den Schlüssel laden Admins unter Einstellungen → Google Kalender hoch (Issue #57). Er liegt nur in der Datenbank (`app_setting`, unter `/data` auf dem Pi und im verschlüsselten restic-Backup); gespeichert werden nur `client_email`, `private_key` und `token_uri`. Er geht nie an den Browser (die Seite zeigt nur die E-Mail des Dienstkontos), wird nicht geloggt und steht in keiner Fehlermeldung. Seite und Actions prüfen `requireAdmin()`, am Familiengerät gesperrt. Die App lädt keine Google-Skripte im Browser.
- **Push-Dienste** von Apple, Google, Mozilla und Microsoft (Issue #234), nur für Geräte, auf denen eine Person Benachrichtigungen einschaltet. Die Nachricht ist vom Pi bis zum Gerät verschlüsselt (RFC 8291); der Dienst sieht, dass und wann ein Gerät eine Nachricht bekommt, dazu die Internet-Adresse des Pi und als Kontakt die öffentliche Projektseite. Die Adresse zum Senden kommt vom Browser: Angenommen werden nur `https` und die Hosts dieser Dienste (`isPushEndpoint`), Weiterleitungen folgt der Server nicht (SSRF). Der Schlüssel der App (`push.vapidKey`) und die Anmeldungen liegen nur in der Datenbank, nie im Browser anderer Geräte oder in Logs. Eine Anmeldung endet mit der Sitzung (Abmelden, PIN ändern, „Alle abmelden“).
- **Claude API** (Phase 6, geplant): nur Gerichte und Vorlieben senden, Personen pseudonymisiert („Person A“), Schlüssel wie oben.

## 4. Sicherheit im Betrieb

Die Schritte stehen in der [Einrichtung](setup.md); hier die Grundsätze.

- **Netz:** Tailscale mit Zugriffsregeln (Kinder nur `tcp:443` auf den Pi), nie `tailscale funnel`, der Pi ist weder Subnet Router noch Exit Node. Heimnetz-Zugang (Caddy) nur optional und nur mit getrenntem Gäste-/IoT-WLAN (TM-10); auf Wunsch nur für bekannte Geräte (`LAN_ALLOWED_IPS`, [Einrichtung 5a.6](setup.md#5a6-optional-nur-bekannte-geräte-zulassen)). Details: [Einrichtung – Sicherheit](setup.md#sicherheit).
- **Container** (`docker-compose.yml`):
  - App: läuft als Nutzer `node`, **Dateisystem schreibgeschützt** (schreibbar nur `/data` und `/tmp`), **keine Linux-Capabilities**, `no-new-privileges`, Code im Image root-eigen.
  - Caddy: nur die Capability für Port 443, `no-new-privileges`, Zertifikat nur lesend.
  - Ports nur an `127.0.0.1` bzw. die LAN-IP gebunden.
- **Geheimnisse:** `.env`, `caddy/certs/`, `backup.env` und `.restic-password` nur auf dem Pi im Repo-Verzeichnis, Rechte `600`, nie eingecheckt (`.gitignore`, Geheimnissuche) und nicht im Docker-Image (`.dockerignore`). `backup.env` und `.restic-password` sind bewusst nicht in `.env`, weil diese Datei in den App-Container gelangt. Wer die Datenbank liest, hat auch den Google-Schlüssel (`app_setting`) und kann die PINs durchprobieren – deshalb gehören Datenbank-Kopien (`data/`, `backups/`, Testkopien) wie Geheimnisse behandelt. `update.sh` legt `backups/` mit Rechten `700` und die Sicherungen mit `600` an, `backup.sh` arbeitet mit `umask 077` (TM-08, #100). Das restic-Passwort zusätzlich offline aufbewahren.
- **Updates:**
  - Pi-Betriebssystem automatisch (unattended-upgrades; `scripts/status.sh` warnt, wenn es fehlt oder ausgeschaltet ist), Tailscale mit `--auto-update`.
  - App: `scripts/update.sh`, monatlich `scripts/update.sh --rebuild` – lädt das Image, das die CI wöchentlich mit aktuellem Basis-Image `node:24-slim` baut, und holt damit dessen Sicherheitsupdates ([Betriebskonzept](betrieb.md#4-updates-einspielen-und-zurückrollen)).
  - Caddy-Image: `sudo docker compose pull caddy` beim Update.
- **Backups:** täglich mit restic, verschlüsselt, auf das NAS; Wiederherstellung einmal im Jahr probeweise.
- **Überwachen:** Docker-Healthcheck, Kalender-Fehlerstatus in der App; halbjährlich Geräteliste in Tailscale und Familiengeräte in der App prüfen.
- **Docker nur mit `sudo`:** Der eigene Nutzer ist nicht in der Gruppe `docker` (die Gruppe entspricht root-Rechten). Die Betriebsskripte laufen als Nutzer und rufen nur `docker` mit `sudo` auf; mit `sudo` gestartet brechen sie ab.
- **Pi selbst:** SSH nur mit Schlüssel, kein Passwort-Login; Portainer und Home Assistant mit eigenen starken Passwörtern (sie laufen auf demselben Pi).

## 5. Sicherheit in der Entwicklung

### Abhängigkeiten und Lieferkette

| Maßnahme | Umsetzung |
| --- | --- |
| Wenige Abhängigkeiten | Laufzeit nur `better-sqlite3` und `drizzle-orm`; Google, Live-Abgleich, Drag-and-drop, Diagramme selbst geschrieben. Neue Abhängigkeiten nur mit Begründung im PR. |
| Reproduzierbare Installation | `package-lock.json` eingecheckt, `npm ci` in CI und Docker, `engine-strict=true` |
| Install-Skripte nur freigegeben | `allowScripts` in `package.json` (npm 11): nur `esbuild` darf Skripte ausführen; im Docker-Build `--ignore-scripts` |
| Bekannte Lücken | Dependabot-Alerts und Sicherheitsupdates aktiv; `npm audit` in jeder CI (Laufzeit-Abhängigkeiten ab „hoch“ brechen ab) |
| Updates mit Wartezeit | Dependabot wöchentlich, neue Versionen erst nach 3 Tagen (Major 7 Tage) – kompromittierte Releases werden meist vorher zurückgezogen; Sicherheitsupdates sofort |
| Updates prüfen | Dependabot-PRs wie eigene Änderungen: Release Notes lesen, CI grün, bei Auffälligkeiten (neue Install-Skripte, neue Maintainer, ungewöhnliche Abhängigkeiten) nicht mergen |
| Image der App | nur die CI lädt es hoch (`ghcr.io`, mit dem kurzlebigen `GITHUB_TOKEN`, kein eigenes Secret); der Pi lädt genau das Image zum Commit von `main`. Der Tag ist nicht signiert: Wer das GitHub-Konto übernimmt, kann ihn ersetzen – so wie den Code auf `main` |
| Basis-Images | offizielle Images `node:24-slim`, `caddy:2-alpine`; schwebende Tags bewusst, damit ein Neubau Sicherheitsupdates holt |

**Neue Abhängigkeit – Prüfliste:** Wird sie wirklich gebraucht, oder sind es wenige Zeilen eigener Code? Aktiv gepflegt, verbreitet, bekannte Maintainer? Wie viele weitere Pakete zieht sie nach? Hat sie Install-Skripte oder native Module (auf dem Pi problematisch)? Nur Entwicklung oder auch Laufzeit?

### GitHub Actions

- Fremde Actions sind auf einen **Commit-SHA festgelegt** (Version als Kommentar); Dependabot aktualisiert beides.
- Das `GITHUB_TOKEN` hat nur Leserechte (`permissions: contents: read`), Workflows dürfen keine PRs freigeben. Drei Ausnahmen: der Job „Image veröffentlichen“ in `ci.yml` bekommt `packages: write` (nur auf `main`, nach grünen Prüfungen; der Token geht nicht in den Docker-Build), der Job „Release“ in `ci.yml` bekommt `contents: write` (nur auf `main`, ohne Code aus dem Repository auszuführen), der Veröffentlichungs-Job in `pages.yml` bekommt `pages: write` und `id-token: write` (nur dieser Job, nur auf `main`).
- Keine Repository-Secrets; die CI braucht keine. Kein `pull_request_target`, keine Ausführung von Code aus Forks.

### Geheimnisse

- Nie im Repository: `.env`, `secrets/`, Zertifikate, Datenbanken. `.gitignore` schließt sie aus.
- Die CI sucht in jedem Lauf nach Geheimnissen (`npm run check:secrets`, `scripts/check-secrets.mjs`): verbotene Dateien und typische Schlüssel (private Schlüssel, Google-Dienstkonto, Anthropic-, GitHub-, Google- und Tailscale-Schlüssel). Lokal vor dem Commit ebenso ausführbar.
- Ist ein Geheimnis doch eingecheckt worden: **sofort austauschen** (es gilt als bekannt, auch nach dem Löschen aus der Historie), dann entfernen.

### Code und Review

- Jede Änderung über einen Pull Request gegen `main`, Merge nur bei grüner CI ([Qualität und Tests](qualitaet.md#7-ci-und-qualitätsbericht)).
- Sicherheitsrelevante Stellen bekommen besondere Aufmerksamkeit im Review: `hooks.server.ts`, `src/lib/server/auth/`, `src/routes/api/`, Service Worker, `docker-compose.yml`, `Dockerfile`, Workflows.
- **Arbeit mit Claude Code:** Diffs lesen, bevor sie gemergt werden; keine Geheimnisse in Prompts oder Chat; Claude erhält keinen Zugang zu `.env` oder der Datenbank auf dem Pi.

### Entwicklungsrechner

- Festplattenverschlüsselung, Bildschirmsperre, aktuelle Updates.
- GitHub-Zugang mit Zwei-Faktor-Anmeldung (Passkey), SSH-Schlüssel mit Passphrase.
- Lokale Datenbankkopien (`data/`, Scratchpad) enthalten echte Familiendaten: nicht weitergeben, nach Tests löschen.

## 6. GitHub-Repository

Geprüft am 14.12.2026 über die GitHub-API (privates Repository, kostenloser Plan); Sichtbarkeit, Rulesets, Pages und Secret Scanning nachgeprüft und angepasst am 25.12.2026 (öffentliches Repository).

| Einstellung | Ist | Bewertung | Empfehlung |
| --- | --- | --- | --- |
| Sichtbarkeit | öffentlich (seit 25.12.2026, für die Website auf GitHub Pages) | ✅ | Code und Doku enthalten keine Geheimnisse und keine echten Familiendaten (Geheimnissuche in der CI, Screenshots nur mit der Demo-Familie); die App selbst bleibt nur im Heimnetz und über Tailscale erreichbar |
| Mitwirkende | nur der Eigentümer (Admin) | ✅ | – |
| Deploy-Key | ein Schlüssel für den Pi, **nur lesend** | ✅ | bei Wechsel des Pi entfernen |
| Webhooks, Secrets, Self-hosted Runner | keine | ✅ | – |
| GitHub Pages | Quelle „GitHub Actions“, Workflow `pages.yml` veröffentlicht nur `website/`; Environment `github-pages` nimmt nur Deployments von `main` an | ✅ | – |
| Dependabot-Alerts und Sicherheitsupdates | aktiv | ✅ | – |
| Workflow-Rechte (`GITHUB_TOKEN`) | nur lesen, darf keine PRs freigeben | ✅ | – |
| Branch-Schutz / Rulesets für `main` | Ruleset „main“: Pflichtprüfungen „Lint, Typen, Tests, Build“ und „Docker-Image (arm64, amd64)“, kein Force-Push, kein Löschen, keine Ausnahmen | ✅ | – |
| Secret Scanning, Push Protection | an (seit 25.12.2026) | ✅ | zusätzlich Geheimnissuche und `npm audit` in der CI |
| Erlaubte Actions | nur GitHub-eigene und `docker/*`, Commit-SHA erzwungen (seit 14.12.2026) | ✅ | neue Anbieter nur nach Prüfung in die Liste aufnehmen |
| Forks erlauben | an; bei persönlichen Konten nicht abschaltbar | ✅ | Workflows aus Forks laufen ohne Secrets und ohne Schreibrechte (kein `pull_request_target`) |
| Branches nach dem Merge löschen | an (seit 14.12.2026) | ✅ | – |
| Zwei-Faktor-Anmeldung des Kontos | aktiv (vom Eigentümer bestätigt, 14.12.2026) | ✅ | am besten mit Passkey |
| Token der `gh`-CLI auf dem Mac | Scopes `repo`, `admin:public_key`, `gist`, `read:org` | ✅ (zweckmäßig) | Token nur auf dem verschlüsselten Mac; bei Verlust widerrufen |

Diese Prüfung bei Änderungen am Repository und einmal im Jahr wiederholen.

## 7. Sicherheitsregeln für neue Features

Diese Regeln gelten für jede Änderung. Sie sind Teil der [Definition of Done](qualitaet.md#8-definition-of-done).

**Zugriff**

- [ ] Neue Seiten liegen unter `src/routes/(app)/`, neue Endpunkte unter `/api/` – dann greift die zentrale Anmeldeprüfung. Ausnahmen (ohne Anmeldung) nur bewusst und begründet.
- [ ] Admin-Funktionen prüfen `requireAdmin()` in **jedem** `load` **und** jeder Action.
- [ ] Kritische Admin-Aktionen (Rechte vergeben, Personen anlegen oder löschen, PINs setzen, dauerhafte Zugänge wie Familiengeräte, alle abmelden) bestätigen mit der eigenen PIN: Feld `adminPin` (`AdminPinField.svelte`), Prüfung mit `confirmAdminPin()` erst nach den übrigen Eingabeprüfungen (TM-03). Rechte nie über ein Formular ändern lassen, das ohne PIN speichert.
- [ ] PINs nur über `checkPersonPin()` prüfen (Sperre und globales Limit). Neue Sperren und Zähler **atomar** umsetzen: prüfen und verbuchen synchron in einer Transaktion **vor** jedem `await` (TM-01).
- [ ] Bereiche nur für Eltern: Hook-Regel (über `event.route.id`), Endpunkte nur unter `/api/…`, `requireParent()` im Layout und als erste Zeile in **jedem** `load` und jeder Action, Guard-Test wie `finance-guard.spec.ts` (führt die Exporte aus), Menüpunkt mit `parentOnly`, Smoke-Test als Kind und am Familiengerät (auch mit „Wer bist du?“).
- [ ] Die Auswahl „Wer bist du?“ am Familiengerät bringt nie Admin- oder Elternrechte mit; neue Rechteprüfungen verlassen sich nicht darauf, dass `locals.person` am Gerät ein Platzhalter ist (TM-04).
- [ ] Am Familiengerät: Zählt bei einer neuen Action die Person (Punkte, Zuständigkeit, Bewertung), gehört sie mit ihrer Route-ID in `ACTOR_ACTIONS` (`src/lib/kiosk.ts`, `kiosk.spec.ts` meldet Routen mit gleichnamigen Actions, die fehlen); sonst speichert sie mit `actingPersonId(locals)` (am Gerät `null`). Geräteweite Einstellungen nur außerhalb von `(app)` und nur für `locals.device`. Was das Gerät entfernt oder Admin-Rechte am Gerät braucht, verlangt die PIN einer Admin-Person (Admin-Recht **vor** der PIN prüfen, PIN über `checkPersonPin`, wie `logoutDeviceWithAdminPin`, TM-11).
- [ ] Wertung: Wer etwas zurücknimmt, das eine andere Person erledigt oder übernommen hat (Punkte fallen weg), braucht `mayUndoFor` (Person selbst oder Eltern, TM-06). Zeitpunkte vom Gerät nur über `clampClientTime` übernehmen (höchstens jetzt, höchstens 14 Tage zurück).
- [ ] Demo-Modus: Datenbank nur über `db` (Anfragen) bzw. `realDb` (Hintergrundaufgaben), nie eine eigene Verbindung. Zustand im Speicher über `actualDb(db)` trennen. Seiten mit Betriebsdaten oder Zugängen gehören in `src/lib/demo.ts` und rufen `requireRealData()`.
- [ ] Smoke-Test um neue Endpunkte ergänzen (ohne Anmeldung → 401, ohne Rechte → 403).

**Eingaben und Ausgaben**

- [ ] Eingaben im Fachmodul prüfen: Typ, Länge, erlaubte Werte, IDs als UUID; Fehler mit `fail(400)`.
- [ ] Datenbank nur über Drizzle bzw. `sql`-Template, nie per Zeichenketten zusammengesetzt.
- [ ] Kein `{@html}`. Links aus Daten nur `http(s)` (`isWebUrl` aus `src/lib/url.ts`) und mit `rel="noopener noreferrer"`.
- [ ] Mengen begrenzen (Anzahl Einträge je Anfrage, Textlängen), damit eine Anfrage den Pi nicht lahmlegt.

**Browser**

- [ ] Keine Skripte, Schriften, Bilder oder Styles von fremden Servern – die CSP würde sie blockieren. Was gebraucht wird, liegt in `static/` oder kommt über das Build.
- [ ] Neue Browser-Funktionen (Kamera, Standort …) nur mit Anpassung der `Permissions-Policy` und Begründung.
- [ ] Was offline auf dem Gerät gespeichert wird, wird beim Abmelden gelöscht.

**Daten und Dienste**

- [ ] Neue personenbezogene Daten im Schutzbedarf ([Abschnitt 1](#1-schutzbedarf)) einordnen; nur speichern, was gebraucht wird.
- [ ] Neue externe Dienste: Schlüssel nur in `.env` auf dem Pi oder – wenn Admins sie in der App pflegen – in `app_setting` (nie an den Browser, nie loggen), minimale Rechte, keine Personennamen übertragen, wenn es nicht nötig ist; im Konzept ergänzen.
- [ ] Keine Geheimnisse und keine persönlichen Daten in Logs.

**Entwicklung**

- [ ] Neue Abhängigkeiten nach der [Prüfliste](#abhängigkeiten-und-lieferkette); Install-Skripte nur über `allowScripts`.
- [ ] Neue Actions per Commit-SHA mit Versionskommentar; Workflow-Rechte so gering wie möglich.
- [ ] `npm run check:secrets` ist grün.

## 8. Vorfälle

| Ereignis | Sofort | Danach |
| --- | --- | --- |
| Handy verloren oder gestohlen | Gerät in der Tailscale-Admin-Konsole entfernen | PIN der Person zurücksetzen (beendet alle ihre Sitzungen); bei einem Admin-Handy außerdem: Einstellungen → Personen prüfen (unbekannte Personen löschen, Rollen und Admin-Rechte prüfen), Einstellungen → Familiengeräte prüfen (unbekannte Geräte entfernen) oder gleich **„Alle abmelden“** (entfernt alle Familiengeräte, beendet alle Sitzungen außer der eigenen); im Protokoll unter Finanzen Rechte-Wechsel prüfen |
| Admin-Sitzung vermutlich übernommen | Mit eigener PIN anmelden, **„Alle abmelden“** unter Einstellungen → Familiengeräte, eigene PIN unter „Mein Konto“ ändern | Personen- und Geräteliste prüfen wie oben, Familiengeräte neu einrichten |
| PIN bekannt geworden | PIN ändern (beendet andere Sitzungen) | – |
| Familiengerät verloren | Gerät unter Einstellungen → Familiengeräte entfernen, in Tailscale entfernen | – |
| Google-Schlüssel kompromittiert | Schlüssel in der Google Cloud Console löschen, neuen anlegen und unter Einstellungen → Google Kalender hochladen | Kalender auf fremde Änderungen prüfen |
| Geheimnis im Repository | Geheimnis austauschen | aus dem Repository entfernen, Ursache klären |
| Verdächtige Abhängigkeit oder Action | Dependabot-PR nicht mergen bzw. Version zurücksetzen | Lockfile prüfen, Pi mit sauberem Stand neu bauen |
| Pi kompromittiert vermutet | Pi vom Netz, Tailscale-Gerät entfernen | neu aufsetzen, alle Schlüssel und PINs tauschen, Daten aus dem Backup |

Jeder Vorfall wird als (privates) Issue festgehalten; Maßnahmen fließen in dieses Konzept zurück.

## 9. Restrisiken und offene Punkte

| Punkt | Bewertung | Vorschlag |
| --- | --- | --- |
| Kurze PINs: Bei 4 Ziffern und 5 Versuchen je 15 Minuten (480 je Tag) ist eine PIN im Mittel nach etwa 10 Tagen erraten (5 000 Versuche), wenn jemand im Tailnet es gezielt versucht. Seit #93 gilt die Rechnung auch bei gleichzeitigen Anfragen; vorher fiel eine PIN in Minuten bis Stunden (TM-01). Wer mehrere Personen gleichzeitig angreift, findet schneller **irgendeine** PIN: bei 5 Personen im Mittel nach etwa 3,5 Tagen. Das globale Limit (20/min = 28 800 je Tag) ändert daran in einer Familie nichts: Unterhalb von etwa 60 Personen ist es nur eine Zusatzsicherung | mittel (nur aus dem Tailnet/Heimnetz) | Issue #58: für Admins (und künftig Eltern) mindestens 6 Ziffern, Sperrzeit mit jeder weiteren Sperre verlängern – bleibt sinnvoll, weil die Sperrzeit nicht wächst |
| Sperre nach Fehlversuchen lässt sich missbrauchen, um jemanden auszusperren. Das globale Limit (#93) verschlimmert das unterhalb von etwa 60 Personen praktisch nicht: Es wird nur verbraucht, wenn die Person existiert und nicht gesperrt ist, ein Angreifer belegt also höchstens 5 × Personenzahl Plätze je 15 Minuten und blockiert andere Anmeldungen damit höchstens etwa 1 Minute je 15 Minuten – die angegriffenen Personen sind in dieser Zeit ohnehin gesperrt | gering | akzeptiert (Familie); Admin kann die Sperre per PIN-Zurücksetzen aufheben; bestehende Sitzungen sind nicht betroffen |
| PINs aus einer Kopie der Datenbank in Minuten bis Tagen herauszufinden (TM-08) | gering (Kopie nötig; PIN gilt nur hier, wenn nicht wiederverwendet) | optional Pepper: geheimer Wert aus `.env` per HMAC vor scrypt, dann reicht die Datenbank allein nicht; braucht Umstellung bestehender Hashes – offen (#100) |
| Kein Branch-Schutz für `main` | gering (ein Entwickler) | GitHub Pro, falls weitere Personen mitarbeiten |
| CSP erlaubt Inline-Styles (`style-src 'unsafe-inline'`) | gering | nötig für Svelte; Skripte bleiben streng |
| Offline-Daten auf den Handys unverschlüsselt | gering | Gerätesperre; nur Einkaufslisten und Startseite betroffen |
| Wer am Familiengerät steht, kann für jeden handeln | bewusst akzeptiert | Gerät nur in privaten Räumen; Aktionen sind in der Statistik nachvollziehbar |
| Statische Dateien (`_app/`, `static/`) ohne die zusätzlichen Header | gering | keine persönlichen Daten darin |

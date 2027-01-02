# Familienplaner

**Der Familienalltag an einem Ort – auf jedem Handy, ohne Cloud-Abo.**

Wer holt die Kinder vom Training? Ist noch Milch da? Was gibt es heute zu essen? Der Familienplaner beantwortet solche Fragen auf einen Blick: gemeinsamer Kalender mit einer Spalte pro Person, Todo- und Einkaufslisten, die sich live auf allen Handys abgleichen, ein Essensplan mit Rezeptsammlung, reihum verteilte Wochenaufgaben, die Stundenpläne der Kinder und eine Startseite, die allen zeigt, was heute für sie ansteht. Für die Eltern kommt ein geschützter Bereich für die Familienfinanzen dazu.

Die App läuft auf einem Raspberry Pi zu Hause, die Daten bleiben in Familienhand. Sie lässt sich auf iPhone und Android wie eine normale App installieren, funktioniert im Hoch- und Querformat und beim Einkaufen sogar ohne Empfang.

## Highlights

- 📅 **Ein Kalender für alle** – der bestehende Google-Familienkalender als Monatsplaner mit einer Spalte pro Person; Termine direkt in der App anlegen, ändern und löschen.
- 🛒 **Einkaufen wie im Laden** – Listen in Ladenreihenfolge, Stammartikel melden sich von selbst, wenn sie wieder fällig sind, und im Funkloch geht nichts verloren.
- 🍝 **Essensplan mit Rezepten** – die nächsten 14 Tage planen, per Zufall füllen oder Gerichte per Finger verschieben; die Zutaten landen mit einem Klick auf der Einkaufsliste.
- ✅ **Todos mit Zuständigkeit** – wer was bis wann erledigt, inklusive „Meine Todos“ und Fälligkeiten.
- 🧹 **Wochenaufgaben mit Familienwertung** – Haushalt reihum, fest oder offen verteilt; wer mithilft, sammelt Punkte und holt am Sonntagabend den Pokal.
- 🎒 **Schule im Blick** – Stundenplan je Kind mit Schulschluss, Mitnehmen, Ferien, Änderungen und Noten.
- 🐷 **Sparen lernen** – ein Sparkonto je Kind mit Zinsen, Kontoauszug und Vorschau.
- 💶 **Familienfinanzen für Eltern** – Monatsplan, Konten, Depots, Kredite, Altersvorsorge und Rente an einem Ort, zusätzlich mit PIN geschützt.
- 📱 **Familiengerät für die Küche** – ein Tablet zeigt allen den Tag, ohne dass jemand angemeldet sein muss.
- ⚡ **Live auf allen Geräten** – was einer abhakt, sehen alle anderen sofort, ohne Neuladen.
- 👨‍👩‍👧‍👦 **Für jedes Familienmitglied** – eigener Login mit PIN, eigene Farbe und Kürzel, eigene Darstellung (hell, dunkel oder wie das Gerät).
- 🏠 **Privat und kostenlos im Betrieb** – läuft auf dem eigenen Raspberry Pi, erreichbar nur im Heimnetz und über Tailscale, keine laufenden Kosten.

## So sieht es aus

<table>
  <tr>
    <td align="center"><img src="website/img/start.jpg" width="210" alt="Startseite „Mein Tag“ mit Terminen und Schule"><br><sub>Mein Tag</sub></td>
    <td align="center"><img src="website/img/kalender-monat.jpg" width="210" alt="Kalender in der Monatsansicht"><br><sub>Kalender – Monat</sub></td>
    <td align="center"><img src="website/img/einkauf.jpg" width="210" alt="Einkaufsliste mit Vorschlägen"><br><sub>Einkauf</sub></td>
    <td align="center"><img src="website/img/todos.jpg" width="210" alt="Todos mit Zuständigen und Fälligkeiten"><br><sub>Todos</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="website/img/essen.jpg" width="210" alt="Essensplan der nächsten Tage"><br><sub>Essensplan</sub></td>
    <td align="center"><img src="website/img/aufgaben.jpg" width="210" alt="Wochenaufgaben reihum"><br><sub>Wochenaufgaben</sub></td>
    <td align="center"><img src="website/img/schule.jpg" width="210" alt="Stundenplan mit Fächern"><br><sub>Schule</sub></td>
    <td align="center"><img src="website/img/sparen.jpg" width="210" alt="Kindersparplan mit Kontostand und Prognose"><br><sub>Sparen</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="website/img/termin-neu.jpg" width="210" alt="Formular „Neuer Termin“"><br><sub>Termin anlegen</sub></td>
    <td align="center"><img src="website/img/einkauf-statistik.jpg" width="210" alt="Einkaufsstatistik"><br><sub>Einkaufsstatistik</sub></td>
    <td align="center"><img src="website/img/statistik.jpg" width="210" alt="Familienwertung der Woche"><br><sub>Wertung</sub></td>
    <td align="center"><img src="website/img/dunkel.jpg" width="210" alt="Kalender im Dunkelmodus"><br><sub>Dunkelmodus</sub></td>
  </tr>
</table>

<p align="center"><img src="website/img/kalender-plan.jpg" width="900" alt="Familienkalender als Plan mit einer Spalte pro Person"><br><sub>Der Familienkalender als Plan: eine Spalte pro Person, Termine für alle als durchgehendes Band, mehrtägige Termine als Balken</sub></p>

<table>
  <tr>
    <td align="center"><img src="website/img/finanzen.jpg" width="430" alt="Finanzen-Übersicht mit frei verfügbarem Geld, Ausgaben nach Kategorie, Vermögen und offenen Punkten"><br><sub>Finanzen – Übersicht</sub></td>
    <td align="center"><img src="website/img/finanzen-plan.jpg" width="430" alt="Monatsplan mit den Summen von den Einnahmen bis „frei verfügbar“ und den Posten nach Kategorie"><br><sub>Finanzen – Monatsplan</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="website/img/finanzen-geldfluss.jpg" width="430" alt="Geldfluss im Monat von den Einnahmen über die Konten zu den Ausgaben"><br><sub>Finanzen – Geldfluss</sub></td>
    <td align="center"><img src="website/img/finanzen-geldfluss-konto.jpg" width="430" alt="Geldfluss des Kontos „Fixkosten“ mit jedem Posten einzeln"><br><sub>Finanzen – Geldfluss eines Kontos</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="website/img/finanzen-konten.jpg" width="430" alt="Konten nach Kontoart gruppiert mit Vermögen"><br><sub>Finanzen – Konten</sub></td>
    <td align="center"><img src="website/img/finanzen-kredit.jpg" width="430" alt="Baudarlehen mit Tilgungsplan, Restschuld und Zinsersparnis"><br><sub>Finanzen – Kredit</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="website/img/finanzen-rente.jpg" width="430" alt="Rente: Einnahmen nach Abzügen gegen den Bedarf, Vermögensverlauf und drei Szenarien"><br><sub>Finanzen – Rente</sub></td>
    <td align="center"><img src="website/img/finanzen-frueher.jpg" width="430" alt="Vergleich der Rentenalter mit dem Betrag, der im Monat übrig bleibt"><br><sub>Finanzen – Früher in Rente</sub></td>
  </tr>
</table>

<table>
  <tr>
    <td align="center"><img src="website/img/familiengeraet.jpg" width="560" alt="Familiengerät im Querformat mit Terminen, Schule, Aufgaben, Essen und Einkauf"><br><sub>Das Familiengerät in der Küche</sub></td>
    <td align="center"><img src="website/img/querformat.jpg" width="300" alt="Kalender im Querformat auf dem Handy"><br><sub>Querformat auf dem Handy</sub></td>
  </tr>
</table>

<sub>Alle Bilder zeigen eine erfundene Demo-Familie.</sub>

**Website:** https://pgottinger.github.io/familienplaner/ – mit Screenshots aller Bereiche (Quelle in [`website/`](website/README.md)).

## Funktionen im Detail

### Startseite „Mein Tag“

Nach dem Öffnen sieht jede Person sofort, was für sie ansteht:

- **Meine Termine** für heute und die nächsten 7 Tage, dazu die Termine der ganzen Familie für heute.
- **Schule heute** (ab 15 Uhr „Schule morgen“): wann jedes Kind aus ist und was es mitnehmen muss; Kinder sehen nur ihren eigenen Tag.
- **Meine Todos**, die überfällig oder bald fällig sind – direkt auf der Startseite abhakbar.
- **Meine Aufgaben**: die Wochenaufgaben, bei denen man gerade dran ist, ebenfalls direkt abhakbar.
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
- **Schöne Details:** zu jedem Monat eine eigene saisonale Illustration – von der Schneelandschaft im Januar über den Badesee im Juli bis zum Lichterbaum im Dezember –, Wochenenden, Feiertage und Schulferien (Baden-Württemberg) markiert, heute hervorgehoben.

### Todos

- Beliebig viele Listen, z. B. „Haushalt“, „Schule“, „Urlaub planen“; Todos lassen sich in eine andere Liste verschieben.
- Zuständige Personen, Fälligkeitsdatum und Notiz pro Todo; „heute“ und „überfällig“ sind auf einen Blick erkennbar.
- **Meine Todos** sammelt alles, wofür man selbst zuständig ist – über alle Listen hinweg.
- **Benachrichtigungen aufs Handy**: wenn einem jemand ein Todo zuweist und einmal am Tag zur eigenen Uhrzeit, wenn etwas fällig ist. Jede Person schaltet sie unter „Mein Konto“ auf ihrem Handy ein (auf dem iPhone mit der App auf dem Home-Bildschirm).
- Abhaken mit einem Tipp, Live-Abgleich zwischen allen Handys. Was jemand anderes erledigt hat, können nur diese Person und die Eltern wieder öffnen.
- **Fotos anhängen** – Elternbrief, Einladung oder Rechnung direkt mit der Handykamera aufnehmen oder hochladen und an ein Todo oder einen Termin hängen – auch gleich beim Anlegen. Die App verkleinert das Foto vor dem Hochladen und löscht es 30 Tage nach dem Erledigen bzw. nach dem Termin von selbst, außer es ist mit „Behalten“ markiert. Die Fotos bleiben auf dem eigenen Pi und gehen nicht an Google.

### Einkauf

- **Mehrere Listen**, z. B. eine pro Geschäft, sortiert in der Reihenfolge, in der man durch den Laden geht – ganz ohne Kategorien-Verwaltung. Artikel lassen sich direkt in der Liste an die richtige Stelle ziehen, umbenennen, in der Menge ändern und löschen.
- **Mengen werden erkannt**: „2 l Milch“ wird zu Artikel „Milch“ mit Menge „2 l“.
- **Stammartikel mit Kaufintervall**: Milch alle 5 Tage, Kaffee alle 3 Wochen – fällige Artikel erscheinen rechtzeitig als Vorschlag oben auf der Liste ihres Stammgeschäfts und sind mit einem Tipp übernommen.
- **Gemeinsam einkaufen**: Was einer abhakt, verschwindet sofort bei allen anderen.
- **Offline im Laden**: Listen öffnen, abhaken, ergänzen und den Einkauf abschließen funktioniert auch ohne Empfang. Sobald das Handy wieder Netz hat, gleicht die App alles automatisch ab – auch wenn zwei Personen gleichzeitig unterwegs waren.
- **Startseite auch offline**: Ohne Verbindung zeigt die Startseite den zuletzt geladenen Stand („Offline – Stand von …“), von dort geht es in jede Einkaufsliste. Was nur online geht, ist auf der Startseite und im Menü ausgegraut; Seiten, die nur online gehen, sagen das und führen zurück zur Startseite.
- **Betrag je Einkauf**: beim Abschließen auf Wunsch eintragen, die Ausgaben erscheinen in der [Statistik](#familienwertung-und-statistik).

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
- **Punkte je Aufgabe** für die Familienwertung: große Aufgaben wie „Bad putzen“ bringen mehr als kleine (Standard 10).
- **Pro Aufgabe einstellbar, wer sie macht**: *reihum* (Personen und Reihenfolge wählen, Wechsel jeden Tag, jede Woche, alle 2 Wochen oder jeden Monat, „wer ist jetzt dran“ festlegen), *fest* für eine oder mehrere Personen oder *offen* – wer Zeit hat, übernimmt.
- **Wochenansicht** mit Blättern und Filter „Meine“; tägliche Aufgaben zeigen alle sieben Tage auf einen Blick zum Abhaken. Reihenfolge per Ziehen am Griff (oder Pfeiltasten) – die anderen Aufgaben rücken nach.
- **Übernehmen und tauschen**: jedes einzelne Mal kann jemand anderes übernehmen, ohne die Reihenfolge durcheinanderzubringen.
- Auf der Startseite stehen die eigenen offenen Aufgaben zum Abhaken, dazu ein Hinweis auf Aufgaben, die noch niemand übernommen hat.

### Familienwertung und Statistik

- **Familienwertung**: Punkte für erledigte Wochenaufgaben, Todos, Einkäufe und bewertete Gerichte, mit Bonus, wenn man eine Aufgabe für jemand anderen übernimmt. Die Woche läuft von Montag bis Sonntag, mit Rangliste, „Titel der Woche“ und den Pokalen vergangener Wochen.
- **Einkauf**: die am häufigsten gekauften Artikel mit durchschnittlichem Kaufabstand, Einkäufe pro Woche und Monat, Ausgaben sowie die Aufteilung nach Geschäft und Person.
- **Todos**: wie viele erledigt werden, von wem und wie pünktlich, dazu die am längsten offenen.
- **Aufgaben**: wie zuverlässig sie erledigt werden, wer eingesprungen ist und was liegen geblieben ist.
- **Essen**: was gekocht wurde, wie es ankam und welche Lieblingsgerichte mal wieder dran wären.
- Zeitraum wählbar: 30 Tage, 3 Monate, 1 Jahr oder alles.

### Schule

- **Stundenplan je Kind** mit Zeitraster, Fächern in zwölf gut lesbaren Farben, Betreuung und AGs. Bis 15 Uhr zeigt die App den heutigen Tag, danach schon den nächsten Schultag: wann der Unterricht endet und was das Kind mitnehmen muss (aus den Fächern des Tages, ohne Dopplungen).
- **Ferien und Feiertage** in Baden-Württemberg sind eingerechnet: An solchen Tagen steht der Hinweis statt Unterricht, ohne dass jemand etwas pflegen muss.
- **Woche** als Tabelle Montag bis Freitag; eingetragen wird am Handy ein Wochentag auf einmal, ein Tipp auf ein Fach genügt.
- **Startseite und Familiengerät:** Karte „Schule heute“ bzw. ab 15 Uhr „Schule morgen“ mit Schulschluss und Mitnehmen je Kind – stimmt auch offline.
- **Änderungen für einen Tag:** Stunden fallen aus, früher Schluss, schulfrei oder nur ein Hinweis, dazu etwas zusätzlich zum Mitnehmen. Schulschluss und Mitnehmen berücksichtigen das sofort; eintragen geht auch am Familiengerät, Löschen mit „Rückgängig“.
- **Halbjahr:** neuen Plan als Kopie anlegen, der alte gilt automatisch bis zum Vortag.
- **Noten** je Kind als Übersicht je Fach, mit Note (auch „2-“ oder „2,5“), Datum und Notiz – ohne Schnitt, sichtbar für die Familie. Pläne und Noten lassen sich auch am Familiengerät erfassen.

### Kindersparplan

- **Sparkonto je Kind bei den Eltern:** Jeden Monat wird automatisch ein Teil des Taschengelds gespart und verzinst. Sparrate, Zinssatz und Zinsrhythmus (monatlich, vierteljährlich, jährlich) stellen die Eltern ein, auch mit Änderungen ab einem Monat.
- **Für Kinder erklärt:** Kontostand mit dem Anteil der Zinsen, was als Nächstes kommt, ein Diagramm für die nächsten zwei Jahre mit „Was wäre, wenn …?“ und eine Rechnung, wie die nächsten Zinsen zustande kommen (inklusive Zinseszins).
- **Eltern** buchen Einzahlungen und Entnahmen mit Text für den Kontoauszug und setzen die Sparrate für einen Monat aus. Alle in der Familie sehen alle Sparkonten, auch am Familiengerät (dort nur lesend).

### Familienfinanzen (nur für Eltern)

- **Übersicht:** frei verfügbares Geld im Monat, Vermögen, Restschuld und Rente auf einen Blick, dazu die Ausgaben nach Kategorie. „Zu erledigen“ sammelt, was Aufmerksamkeit braucht, z. B. fehlende Kontostände, Konten, die nicht aufgehen, oder fehlende Vollmachten.
- **Monatsplan statt Excel-Tabelle:** Einnahmen, Ausgaben und Umbuchungen (auch auf mehrere Konten) als Posten, als Liste mit Suche und Filter nach Konto oder als Tabelle mit Konten als Spalten; Beträge je Monat oder je Jahr (÷ 12), Buchungstag (auch letzter oder vorletzter Tag im Monat) und Gültigkeit mit „Ende unsicher“.
- **Kaskade** aus Sicht der Hauptkonten (auch mehrere, z. B. zwei Gehaltskonten: gemeinsam und je Konto): Einnahmen → nach laufenden Kosten → nach Sparen → frei verfügbar; dazu die Posten je Kategorie und je Konto, was im Monat bleibt, mit Hinweis, wenn ein Konto nicht aufgeht.
- **Geldfluss** als Bild: Konten als Kästen, Einnahmen, Ausgaben und Umbuchungen als Pfeile, so dick wie ihr Betrag; ein Tipp auf ein Konto zeigt jeden Posten einzeln.
- **Liquiditätsverlauf** vom Gehaltstag bis zum nächsten Gehalt mit tiefstem Stand und Puffer; Startstand von Hand oder aus dem letzten Monatsstand.
- **Konten und Depots:** am Monatsende alle Kontostände auf einer Seite eintragen, mit Kommentar und „davon eingezahlt“; je Konto Verlauf mit Lücken statt Nullen und ein **Sparplan** (Abschnitte mit Rate, angenommener Rendite und Ziel) als Soll mit Abweichung in Euro und Prozent; das Diagramm rechnet das Soll als Prognose bis zum Zielmonat weiter. Depots kennen **Einmalzahlungen** in einem bestimmten Monat, auf Wunsch jährlich, halb- oder vierteljährlich wiederkehrend, und haben einen **Entnahmeplan** nach der Sparphase (kein Verzehr oder über 15 bis 30 Jahre, in heutiger Kaufkraft wie in der Rente, vor und nach Steuern). **Vermögenswirksame Leistungen** enden nach sechs Jahren von selbst; die Kontoseite zeigt Sparphase, Ruhezeit und ab wann das Geld auszahlbar ist.
- **Kredite:** Tilgungsplan je Jahr (aufklappbar je Monat) mit und ohne Sondertilgungen, Restschuld, Ende der Zinsbindung, schuldenfrei, Zinsersparnis; Sondertilgungen gegen das Sondertilgungsrecht, Restschuld laut Bank mit Abweichung, Anschlussfinanzierung; Plan-Posten verweisen auf den Kredit und zeigen Abweichungen.
- **Altersvorsorge:** Fördermodelle mit Fassungen je Jahr (Vorlagen für Altersvorsorgedepot ab 2027, Riester alt und Frühstart-Rente, jeweils mit Quelle); je Vertrag die erwartete Zulage je Beitragsjahr, aufgeschlüsselt nach Grund-, Kinderzulage und Einmalbonus, Eigenbeitrag aus dem Plan oder von Hand, erhaltene Zulage mit Differenz und Hinweisen, wenn der Mindesteigenbeitrag nicht erreicht ist. Keine Steuerberatung.
- **Rente:** grobe Rechnung, ob das Geld in der Rente reicht: Bedarf aus dem Jahresplan (was bleibt, was entfällt, was dazukommt) gegen gesetzliche Rente, Betriebs- und private Renten, Altersvorsorge und Depots, für beide Eltern mit eigenem Rentenbeginn, in heutiger Kaufkraft; Vermögen mit oder ohne Verzehr, Eigenheim, Kredit oder Miete, Zeitplan mit Übergangszeit; drei Szenarien (vorsichtig, mittel, optimistisch), Vermögensverlauf als Diagramm und „Was wäre, wenn …?“ für Rentenalter und Sparrate; Steuern, Kranken- und Pflegeversicherung je Einnahme nach Versicherungsart, mit Regelwerten je Jahr samt Quelle; Vergleich für einen früheren Rentenbeginn. Keine Renten- oder Steuerberatung.
- **Versionen** je Jahr als Kopie (abgelaufene Posten mit einem Tipp für das neue Jahr übernehmen), alte Jahre schreibgeschützt, Vergleich mit dem Vorjahr; **Excel-Export** mit allen Versionen, Kontoständen, Sparplänen, Tilgungsplänen, Fördermodellen und Zulagen, **Protokoll** ohne Beträge.
- **Für den Ernstfall:** Anbieter und Vertrags- oder Mitgliedsnummer je Posten, Vollmacht je Konto; der Excel-Export listet alles auf dem Blatt „Verträge und Vollmachten“.
- Nur für Eltern, zusätzlich mit PIN freigegeben und nach 30 Minuten ohne Nutzung wieder gesperrt; Kinder und das Familiengerät sehen davon nichts.

### Für die ganze Familie

- **Eigener Login pro Person** – auch für Kinder – mit Personenauswahl und PIN; nach mehreren Fehlversuchen wird kurz gesperrt.
- **Rollen**: Eltern und Kinder; nur Eltern sehen die Finanzen, buchen auf den Sparkonten der Kinder und können Admin sein.
- **Personenverwaltung** für Admins: Name, Kürzel, Farbe, Rolle und optional die Google-E-Mail für die Kalender-Zuordnung.
- **Google Kalender** verbinden Admins direkt in den Einstellungen, ohne Konfigurationsdatei auf dem Pi.
- **Statusseite** für Admins: läuft die App, klappt der Kalender-Abgleich, gibt es Updates, lief das Backup, reicht der Speicher – wie `scripts/status.sh` auf dem Pi, nur vom Handy aus. Neue Warnungen kommen auf Wunsch als Benachrichtigung.
- **Über die App**: Version, Website und Quellcode unter Einstellungen; zu jeder Version gibt es ein [GitHub-Release](https://github.com/pgottinger/familienplaner/releases) mit den Änderungen.
- **Darstellung pro Person**: hell, dunkel oder wie das Gerät – gespeichert im Konto und damit auf allen Geräten gleich.
- **Hilfe auf jeder Seite**: Das Fragezeichen in der Kopfzeile erklärt, was die aktuelle Seite kann.
- **Familiengerät im Kioskmodus**: ein Tablet in der Küche zeigt den Tag der ganzen Familie in drei Spalten – Termine, Schule, Aufgaben und fällige Todos mit Zuständigen, Essen, Einkauf. Menü nur als Symbole am unteren Rand, der ganze Platz für den Inhalt. Niemand ist angemeldet: Wer etwas abhakt oder übernimmt, tippt kurz auf sein Bild. Einstellungen und Finanzen sind auf dem Gerät gesperrt.
- **Demo-Modus**: Eltern zeigen die App mit einer erfundenen Familie, zum Vorführen oder gefahrlosen Ausprobieren. Alle Bereiche funktionieren, auch Kalender und Finanzen; die echten Daten bleiben unberührt, und beim Beenden wird alles verworfen.

### Als App auf dem Handy

- **Installierbar** auf iPhone und Android (PWA) – mit eigenem Symbol auf dem Startbildschirm, ohne App Store.
- **Für jedes Format gemacht**: Menü ☰ auf dem Handy, einklappbare Seitenleiste auf Tablet und Desktop, kompakte Ansicht im Querformat – praktisch für den Kalender. Große Bildschirme nutzen den Platz: Startseite in mehreren Spalten, Listen mit Seitenleiste, Essensplan als Wochenraster.
- **Schnell und sparsam**: kleine Seiten, Bilder und Daten werden zwischengespeichert, die Kernfunktionen laufen auch ohne JavaScript.

### Privat und sicher

- Läuft auf dem eigenen Raspberry Pi im Docker-Container – keine Cloud, kein Abo, keine Werbung.
- Nicht öffentlich im Internet: erreichbar nur im Heimnetz und unterwegs über Tailscale oder WireGuard, immer per HTTPS.
- PINs und Sitzungen werden nur gehasht gespeichert; beim Abmelden werden offline gespeicherte Daten vom Gerät gelöscht.
- Alle Schutzmaßnahmen im [Sicherheitskonzept](docs/sicherheit.md).

## Was als Nächstes kommt

| Modul | Was es können wird | Stand |
| --- | --- | --- |
| **KI-Essensvorschläge** | Wochenplan aus bewährten Lieblingsgerichten, neue Ideen auf Knopfdruck, lernt aus den Bewertungen (Claude API) | Phase 6 |
| **E-Ink-Wanddisplay** | Stromsparende Anzeige von Kalender, Essensplan und Aufgaben an der Wand | zurückgestellt |

Fertig sind bisher Phase 0 (Grundlage, Logins, PWA), 1a (Todos und Einkauf), 1b (Offline-Einkauf), 2 (Familienkalender), 3 (Essensplan) und 4 (Wochenaufgaben) – Details im [Umsetzungsplan](docs/umsetzungsplan.md). Außerhalb der Phasen kamen Familiengerät, Familienwertung und Statistik, Fotos an Todos und Terminen, Schule, Kindersparplan und Familienfinanzen dazu; wie sie gebaut sind, steht in der [Architektur](docs/architektur.md).

## Dokumentation

Die [Übersicht der Dokumentation](docs/README.md) beschreibt alle Dokumente und für wen sie gedacht sind. Die wichtigsten:

- **[Einrichtung](docs/setup.md)** – den Raspberry Pi einrichten: Tailscale, Docker, Backups, Google-Kalender.
- **[Betriebskonzept](docs/betrieb.md)** – Updates, Überwachung, Backup und Wiederherstellung, Störungen.
- **[Architektur](docs/architektur.md)** – Aufbau des Codes, Datenmodell, Live-Abgleich, Offline-Einkauf, Sicherheit.
- **[Qualität und Tests](docs/qualitaet.md)** – Testkonzept und Definition of Done.
- **[Sicherheitskonzept](docs/sicherheit.md)** – Schutzmaßnahmen in App, Betrieb und Entwicklung, Regeln für neue Features.
- **[UX-Richtlinien](docs/ux-richtlinien.md)** und **[CLAUDE.md](CLAUDE.md)** – Bedienmuster, Befehle und Konventionen für die Arbeit am Code.
- **[Umsetzungsplan](docs/umsetzungsplan.md)** – Planung, Entscheidungen und nächste Phasen.

## Technik in Kürze

Eine [SvelteKit](https://svelte.dev/docs/kit)-App (Svelte 5, TypeScript, Tailwind CSS 4) mit SQLite und [Drizzle ORM](https://orm.drizzle.team) in einem Docker-Container auf Node.js 24 – für den Raspberry Pi 5 (arm64) und amd64. Live-Abgleich per Server-Sent Events, Offline-Einkauf mit Service Worker und IndexedDB, Google Kalender über einen Service-Account ohne zusätzliche Bibliothek. Erreichbar nur über [Tailscale](https://tailscale.com) oder im Heimnetz. Details und Diagramme: [Architektur](docs/architektur.md).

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

Alle Befehle stehen in [CLAUDE.md](CLAUDE.md#befehle), wie getestet wird in [Qualität und Tests](docs/qualitaet.md).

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
sudo docker compose up -d --build
sudo tailscale serve --bg 3000
```

Updates einspielen: `scripts/update.sh` – lädt das fertige Image, sichert die Datenbank, startet und rollt bei Problemen automatisch zurück ([Betriebskonzept](docs/betrieb.md)). Für den Zugriff im Heimnetz ohne Tailscale siehe [Schritt 5a](docs/setup.md#5a-zugriff-im-heimnetz-ohne-tailscale-optional).

## Lizenz

Der Familienplaner steht unter der [MIT-Lizenz](LICENSE): Du darfst ihn frei nutzen, ändern und weitergeben, auch kommerziell, solange der Lizenz- und Urheberrechtshinweis erhalten bleibt. Die Software wird ohne Gewährleistung bereitgestellt.

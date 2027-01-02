# UX-Richtlinien

Verbindliche Bedienmuster für alle Seiten des Familienplaners. Neue Features und Seiten folgen diesen Regeln; wer bewusst abweicht, begründet es im Code-Kommentar. Technische Konventionen (Form Actions, Live-Abgleich, Stilklassen) stehen in `CLAUDE.md`.

Entstanden aus Issue #22; der Bestand wurde im Dezember 2026 an diese Regeln angepasst. Neue Abweichungen, die bewusst bleiben, stehen als Ausnahme direkt bei der Regel.

## Grundsätze

1. **Mobile first, Daumen zuerst.** Tippflächen mindestens 44 × 44 px (`ui-btn-*`, `ui-input`, `ui-link-tap` und `BackLink` bringen die Höhe mit; Chips 36 px). Links, die allein stehen („Alle Todos“), nutzen `ui-link-tap`, Links mitten im Satz `ui-link`, Hauptaktionen unten erreichbar.
2. **Lesbar in hell und dunkel.** Text mit Kontrast ≥ 4,5:1; weiße Schrift steht auf teal-700, nicht auf teal-600.
3. **Die häufigste Aktion ist ein Tipp.** Abhaken, Hinzufügen, Übernehmen brauchen keinen Seitenwechsel und keine Bestätigung. Ausnahme: Ein Knopf, der viele Einträge auf einmal ändert (Essensplan: „Freie Tage zufällig füllen“), fragt vorher kurz nach (`confirm()` mit Anzahl, Issue #113).
4. **Gleiches sieht gleich aus und verhält sich gleich** – über alle Bereiche (Einkauf, Todos, Aufgaben, Essen, Kalender).
5. **Ohne JavaScript bedienbar, mit JavaScript bequem.** Jede Funktion hat einen Formular-Weg; Ziehen, Inline-Bearbeiten und Rückgängig sind Komfort darüber.

## Listen und Zeilen

### Aufbau einer Zeile

```
[Griff] [Abhaken] Titel ……………………… Zusatz (Menge, Avatare) [Aktion]
         Unterzeile (Fälligkeit, Notiz, Liste)
```

- **Griff** (`grip`-Symbol) sitzt **links außen**, nur wenn die Liste sortierbar ist.
- **Abhaken** (Kreis, `TodoCheck`) links, eigene Tippfläche über die ganze Zeilenhöhe.
- **Titel/Zeilenfläche antippen = öffnen** (Detail- oder Bearbeiten-Seite). Ausnahme Einkaufsliste: dort ist Antippen = in den Wagen, weil das im Laden die einzige häufige Aktion ist.
- Rechts höchstens **eine** sichtbare Zeilenaktion (z. B. Übernehmen). Weitere Aktionen (Bearbeiten, Löschen) liegen hinter dem Öffnen der Zeile.
- Ausnahme Einkaufsliste: Da Antippen dort abhakt, braucht die Zeile Stift (inline bearbeiten) **und** Mülleimer (sofort löschen mit Rückgängig).
- Ausnahme Finanzplan nach dem Kopieren: Posten, die vor der Version enden, haben drei Symbolknöpfe (Häkchen = übernehmen, Tauschpfeile = Nachfolger, ✕ = nicht übernehmen, mit Rückgängig), weil jeder Posten genau eine Entscheidung braucht. Symbolknöpfe immer 44 × 44 px mit `aria-label` und `title`, erklärt in der Hilfe.
- Listen-Container: Klasse `ui-list` (abgerundete Karte mit Trennlinien) statt kopierter Klassenketten.

### Sortieren per Ziehen

Überall gleiches Verhalten: Der gezogene Eintrag wird **eingefügt**, die anderen rücken schon während des Ziehens nach. Das gilt auch für den Essensplan – dort bleiben die Tage stehen und die Gerichte dazwischen rücken um einen Tag weiter (leere Tage eingeschlossen). Ein Tauschen gibt es nicht.

- **Sortierbar ist jede Liste mit manueller Reihenfolge:** Einkaufsartikel, Einkaufslisten, Todo-Listen, Wochenaufgaben, Reihum-Reihenfolge, Essensplan, Konten (innerhalb ihrer Kontoart, `?sortieren`) und Kategorien der Finanzen, Posten im Plan (nur innerhalb ihrer Kategorie, in der Liste über den Link „Sortieren“, `?sortieren`, bis „Fertig“).
- **Nicht sortierbar** sind Listen mit fachlicher Ordnung: Rezepte (alphabetisch), Stammartikel, Termine (Zeit), Erledigtes (Zeitpunkt), Todos (Fälligkeit – auch innerhalb einer Liste).
- Ziehen nur am Griff (sonst Konflikt mit Scrollen), Auto-Scroll am Rand, Speichern beim Loslassen.
- **Tastatur:** Griff ist fokussierbar, Pfeil hoch/runter verschiebt um eine Stelle.
- **Ohne JavaScript:** Pfeil-Knöpfe hoch/runter – im Bearbeiten-Modus (`?bearbeiten`) oder an Stelle des Griffs. Essensplan: „Verschieben auf“ auf der Tagesseite. Ausnahme: die Reihum-Reihenfolge im Aufgabenformular lässt sich nur mit JavaScript ändern (das Formular wird erst mit „Speichern“ übertragen).
- Technik: immer `Sortable` aus `#lib/sortable.svelte.ts` mit dem Griff `DragHandle.svelte` – nie eine eigene Implementierung. Der gezogene Eintrag bekommt `DRAGGING_CLASS`.

### Leerer Zustand

Klasse `ui-empty` (gestrichelter Rahmen, zentriert): eine Zeile, *was* fehlt, optional eine Zeile, *wie* man anfängt (mit Link). Gleich für alle Listen.

### Erledigtes

Erledigte Einträge stehen **unter** den offenen in einem aufklappbaren Abschnitt (`<details>` mit Pfeil und `ui-section-title`, z. B. „Erledigt (n)“, „Im Wagen (n)“) mit einer Sammelaktion darunter („Erledigte löschen“, „Einkauf abschließen“). Er startet zugeklappt – außer „Im Wagen“, den man im Laden braucht.

**Fremde Erledigungen** (TM-06, Issue #98): Was jemand anderes erledigt hat, öffnen nur diese Person und Eltern wieder. Für alle anderen ist der Abhak-Kreis gesperrt – blass, `disabled`, der Grund im `title` und im `aria-label` („Erledigt von Ben – wieder öffnen können nur Ben und Eltern“); ein reiner Textknopf „Wieder öffnen“ (Aufgabenseite) entfällt, weil „erledigt von …“ ohnehin dasteht. Der Kreis bleibt sichtbar, damit der Zustand erkennbar ist. Am Familiengerät ist nichts gesperrt (wer tippt, steht erst nach „Wer bist du?“ fest); dort meldet der Server den Fehler als `ui-alert-error`.

## Bearbeiten

| Eintrag hat … | Bearbeiten |
| --- | --- |
| 1–2 kurze Felder (Name, Menge) | **inline in der Zeile**: Enter speichert, Esc/✕ bricht ab |
| mehr Felder | **eigene Seite** `…/[id]` mit allen Feldern, „Speichern“ unten, Löschen ganz unten |
| Ansehen und Bearbeiten sind verschieden (Rezept, Aufgabe mit Verlauf) | Detailseite `…/[id]` mit Knopf „Bearbeiten“ oben rechts → `…/[id]/bearbeiten` |

- Bearbeiten-Seiten: Kopf `BackLink` (zurück zur Herkunft) + Überschrift „*X* bearbeiten“, darunter **ein** Formular, Primärknopf „Speichern“ in voller Breite.
- **Monat wählen** immer mit `MonthInput.svelte` (Monat als Liste, Jahr als Zahl zum Tippen), nie mit `<input type="month">`: Dessen Auswahl blättert Jahre einzeln durch und ist bei weit entfernten Monaten (Rente, Kredit) sehr langsam. Der Parser liest das Feld mit `monthField()` aus `#lib/month-input.ts`; so geht es auch ohne JavaScript.
- Nach dem Speichern zurück zur Herkunft (Liste/Detail), nicht auf der Seite bleiben. **Filter, Suche und Ansicht der Liste bleiben dabei erhalten**; Beispiel Finanzplan: Der Link zum Posten trägt sie in der Adresse (`plan-links.ts`), Zurück, Speichern und Löschen führen wieder dorthin, in der Liste zur Kategorie des Postens. Bei Rezepten (Suche, Tags) und Wochenaufgaben (Woche, „Meine“) erledigt das `keep-query.ts`; der Reiterwechsel in der Schule behält das gewählte Kind.
- **Knopf „Bearbeiten“**, der auf eine Bearbeiten-Seite führt, ist immer ein Knopf mit Stift (`ui-btn-secondary`), rechts oben neben Überschrift oder Chips, nie ein Textlink. Ein Link bleibt nur der Umschalter „Bearbeiten“ / „Fertig“, der dieselbe Liste umstellt (`?bearbeiten`). Dasselbe gilt für „＋ Neuer …“ und „Kopieren“: Was auf ein Formular führt, ist ein Knopf.
- Kein separater „Abbrechen“-Knopf – der `BackLink` ist der Abbrechen-Weg.
- Listen-Einstellungen (umbenennen, löschen, sortieren per ↑↓) an **einem** Ort: Übersicht → „Bearbeiten“ neben der Überschrift „Listen“ (`?bearbeiten`).

## Anlegen

| Was | Wie |
| --- | --- |
| Einträge in einer Liste, nur Titel nötig (Einkaufsartikel, Todo) | Eingabezeile mit ＋-Knopf, Enter legt an, Fokus bleibt im Feld; weitere Felder aufklappbar |
| Objekte mit Formular (Rezept, Aufgabe, Termin, Person) | Primärknopf „Neu…“ oben rechts neben der Überschrift → Seite `…/neu` |
| Neue Liste | Karte „Neue Liste“ auf der Übersicht, Knopf „Anlegen“ |

- Die Eingabezeile steht am Handy **über** der Liste (sofort erreichbar, auch bei langen Listen); neue Einträge erscheinen am Ende bzw. nach Sortierung. Am Desktop in der rechten Seitenleiste.
- Keine schwebenden Knöpfe (FAB). Wo sich etwas direkt in einer Ansicht anlegen lässt (Termin per Tipp auf Tag/Zeit im Kalender), braucht es keinen eigenen Knopf; sonst Primärknopf im Kopf.
- Knopftexte: „Anlegen“ für neue Objekte/Listen, „Hinzufügen“ für Einträge in eine Liste, „Speichern“ für Änderungen.

## Löschen

| Was | Wie |
| --- | --- |
| Einzelner Eintrag, leicht wiederherstellbar (Einkaufsartikel, Todo, Gericht im Essensplan, Foto) | **sofort**, Hinweisleiste mit **„Rückgängig“** (8 s) |
| Etwas mit Inhalt oder Verlauf (Liste, Rezept, Aufgabe, Person, Gerät, Katalogartikel) | Bestätigung mit Name und Folgen („… mit allen Einträgen“) |
| Termine | eigene Bestätigungsseite (Serie: dieser / alle) |

- Symbol: Mülleimer für Löschen, ✕ nur für „aus Auswahl/Plan entfernen“ ohne dass etwas verloren geht.
- Löschknöpfe: `ui-btn-danger` mit Mülleimer und Namen der Sache („Rezept löschen“, nie nur „Löschen“), auf Bearbeiten-Seiten ganz unten, mit einer Zeile, was verloren geht.
- Meldungen in der Leiste brechen um und werden nie abgeschnitten.
- Rückgängig-Leiste: immer `Toast.svelte` mit `undo` (blendet sich nach 8 s aus). Wird auf einer Bearbeiten-Seite gelöscht, erscheint die Leiste auf der Liste. In den Finanzen leitet die Action dazu mit `?geloescht=<Schlüssel>` auf die Liste um (`deletedToast` in `shared.server.ts`), damit Neuladen nichts erneut sendet.

## Seitenkopf und Navigation

- **Bereichsseite** (Ziel im Hauptmenü): Überschrift `h2` + optional ein Primärknopf rechts; Unterbereiche als Tabs (`EssenTabs`-Muster).
- **Unterseite:** `BackLink` mit dem **Namen der Zielseite** (gleiches Ziel = gleicher Text), darunter `h2`. Reiter gibt es nur auf Bereichsseiten, nicht auf Unterseiten.
- Abschnittsüberschriften in Listen: klein, Großbuchstaben, grau – Klasse `ui-section-title`.
- **Hauptmenü** (Issue #132, Entscheidung 26.12.2026, ersetzt die Tab-Leiste aus #57): Am Handy öffnet **☰ oben links** eine Schublade mit **allen** Bereichen, unten darin Mein Konto und Abmelden; unten am Bildschirm bleibt der Platz für den Inhalt. Ab Tablet-Breite steht das Menü als Seitenleiste links und lässt sich dort bis auf die Symbole **einklappen** (Name als Tooltip; Wahl je Gerät im Cookie). Handy quer ab 768 px Breite: immer nur Symbole. Das Familiengerät behält seine Symbolleiste unten. Alle zeigen dieselben Punkte in derselben Reihenfolge; neue Bereiche kommen in `navItems` vor **Statistik** und **Einstellungen**, die immer am Schluss stehen.
- **Demo-Modus** (Issue #222) ist kein Bereich, sondern steht abgesetzt unten: in der Seitenleiste über „Menü einklappen“, am Handy über dem eigenen Namen, im Benutzermenü über „Abmelden“. Nur für Eltern, nie am Familiengerät. In der Demo steht unter der Kopfzeile jeder Seite der violette Streifen „Demo – erfundene Daten“ mit **Neu aufsetzen** und **Beenden** (ohne Rückfrage, es sind nur Beispieldaten); „Abmelden“ entfällt.
- **Schule** (Issue #66) ist ein Menüpunkt für alle, auch am Familiengerät (Symbol Buch, U-6), zwischen Aufgaben und Finanzen.
- **Sparen** (Issue #157) ebenso, zwischen Schule und Finanzen; am Familiengerät nur lesend.
- **Finanzen** (Issue #114) sind ein Menüpunkt nur für die Rolle **Eltern** (Symbol Geldbörse, zwischen Schule und Statistik), nie am Familiengerät. Kinder und das Gerät sehen unter `/finanzen` nur die schlichte Fehlerseite „Nur für Eltern“.
- **Finanzen – Bereich mit Freigabe:** Beim Öffnen fragt `/finanzen/freigabe` die eigene PIN (E-3); die Freigabe gilt 30 Minuten ohne Nutzung. „Sperren“ steht auf den Seiten mit Reitern rechts oben, am Handy und Tablet hinter ⋮ als „Finanzen sperren“.
- **Finanzen – Breite** (Issue #184): Reiter und Inhalt beginnen auf jeder Seite links an derselben Kante, damit beim Wechseln nichts springt. Übersichten, Listen, Tabellen und Diagramme nutzen die ganze Breite, auch über die 1600 px der übrigen Bereiche hinaus, und werden dabei **mehrspaltig**, nicht nur gestreckt. Ausnahme Formulare: Sie bleiben schmal (`max-w-xl`) und linksbündig; lange (Posten, Konto, Kredit, Vertrag, Einstellungen der Rente) sind ab `lg` zweispaltig (`lg:max-w-5xl`), zeilenweise in der Reihenfolge der Tab-Taste. Viele Felder stehen in Karten (`ui-card`) mit Zwischenüberschrift (`h3`), das Wichtigste zuerst (Posten: „Betrag und Konto“, „Buchung und Laufzeit“, „Vertrag und Notizen“); innerhalb einer Karte läuft die Tab-Taste von oben nach unten. Freitext mit häufigen Namen (Vollmacht) hat darunter Chips, die das Textfeld füllen. Auch kurze Unterseiten mit nur wenigen Einträgen bleiben schmal. Karten und Listen unterschiedlicher Höhe verteilt `ui-columns` auf so viele Spalten, wie passen. Diagramme zeichnen in echten Pixeln (`bind:clientWidth`), damit Schrift und Linien nicht mitwachsen. Neben den Reitern (`FinanzTabs.svelte`) stehen Export, Protokoll, Kategorien und Sperren.
- **Einstellungen** sind ein Menüpunkt nur für Admins (Personen, Familiengeräte, Google Kalender, Status). Statuspunkte: Häkchen (teal) = in Ordnung, Warndreieck (amber) mit Text, was zu tun ist; reine Hinweise ohne Symbol. Persönliches (Darstellung, PIN) liegt unter **„Mein Konto“** im Benutzermenü oben rechts. Kritische Admin-Aktionen (Person anlegen, Rechte ändern, PIN zurücksetzen, Person löschen, Familiengerät einrichten, alle abmelden) haben im selben Formular das Feld **„Deine PIN zur Bestätigung“** (`AdminPinField.svelte`, TM-03) – keine eigene Zwischenseite, damit nichts Eingegebenes verloren geht.
- **Benachrichtigungen** (Issue #234) stehen unter „Mein Konto“. Was sofort und nur auf diesem Gerät wirkt, ist ein Schalter (`role="switch"`); was die Person betrifft, sind Haken mit „Speichern“. Die Haken sind nach dem Bereich im Menü gruppiert, aus dem die Nachricht kommt (Todos, Einstellungen); neue Nachrichten kommen in die Gruppe ihres Bereichs. Nach der Erlaubnis fragt das System nur nach einem Tipp, nie beim Öffnen. Geht es auf dem Gerät nicht, steht dort statt des Schalters, was zu tun ist. Lieber wenige Nachrichten: mehrere Ereignisse zusammenfassen, keine täglichen Wiederholungen.

- **Kalender:** Der ganze Kopf (Monatsbild mit Monatswechsel, Ansichten und Monatsname, in der Liste auch **＋ Neuer Termin**, am Handy nur das Plus) bleibt beim Scrollen unter der App-Kopfzeile stehen, im Plan darunter die Personen. Knöpfe auf dem Bild sind klein und halbtransparent und stehen in den Ecken, damit das Bild sichtbar bleibt. Klebende Elemente rechnen mit `--app-header` (Hülle) statt mit festen Höhen. **Ausnahme von 44 px:** Die Knöpfe im Kopf (Blättern, Heute, Abgleich, Ansichten) bleiben am Handy 32–36 px hoch, damit das Bild und alle Knöpfe in eine flache Kopfzeile passen (Entscheidung 27.12.2026).

## Rückmeldungen

- Fehler zu einem Feld: `ui-field-error` direkt unter dem Feld, per `aria-describedby` mit ihm verbunden. In den Finanzen blättert die Seite nach einem abgelehnten Formular zum ersten Fehler und fokussiert das Feld (`first-error.ts`, im Layout des Bereichs).
- Fehler zur ganzen Aktion: `ui-alert-error` oben im Inhalt, bei Formularen als Erstes im Formular.
- Erfolg: kein Hinweis, wenn das Ergebnis an Ort und Stelle sichtbar ist (Eintrag steht in der Liste, Gerät ist weg). Sonst kurze Hinweisleiste unten: `Toast.svelte` ohne `undo` („Gespeichert.“, „Termin angelegt.“), mit Punkt am Ende; mit „Rückgängig“ ohne Punkt („… gelöscht“).
- Offline nicht mögliche Aktionen: ausgegraut, `title="Offline nicht möglich"`.
- Übertragungsstatus (Offline-Warteschlange) nur, wenn er etwas bedeutet: offline, beim Warten länger als 3 s und danach einmal „Alles übertragen“. Online keine Anzeige pro Tipp – die Liste darf nicht springen.
- Abhaken in der Einkaufsliste: Leiste „„*Artikel*“ im Wagen“ mit „Rückgängig“ (bei langen Listen ist der Wagen nicht im Bild).

## Beträge (Finanzen, Issue #114)

- Beträge in Listen und Formularen **mit Cent**, in Kennzahlen (Übersicht) ohne Cent (U-2).
- Negative Beträge haben immer ein **Minuszeichen**; Rot (und Grün bei Plaketten) ist nur Zusatz. Ein Konto, das nicht aufgeht, sagt es im Text („fehlen 2,45 €“), Tage im Verlauf unter dem Puffer „unter dem Puffer“ (U-4, T-240).
- Eingabefelder für Beträge mit `inputmode="decimal"`, Komma als Dezimaltrenner; „1.234,56“, „1234,5“ und „12.5“ werden verstanden.
- **Plan** (Issue #184): vier Ansichten als Chips, **Liste** (Standard auf jedem Gerät), **Tabelle** (Chip ab `md`), **Verlauf** und **Geldfluss** (Issue #216).
  - Liste: links (am Handy oben) die Kaskade als Balken und die Konten mit dem, was im Monat bleibt; ein Tipp auf ein Konto filtert (`?konto=`), der Chip „Nur Fixkosten ✕“ hebt den Filter auf. Rechts Suche und Posten je Kategorie als `<details>`, ab `lg` offen und mehrspaltig (`columns-[30rem]`), am Handy zugeklappt, bei Filter oder Suche immer offen. Jeder Posten nennt seine Konten („Hauptgiro → Tagesgeld“). **Art auf einen Blick:** Vor jedem Posten steht ein Zeichen (`ItemKindBadge.svelte`: ＋ Einnahme grün, − Ausgabe rot, ⇄ Umbuchung blau), darüber die Legende. Einnahmen tragen „+“, Ausgaben „−“, Umbuchungen kein Vorzeichen, auch in den Summen der Kategorien; mit Kontofilter gilt das Vorzeichen aus Sicht des Kontos.
  - Geld, das nur auf ein Kostenkonto umzieht, ist als „Umbuchung, wird unten ausgegeben“ gekennzeichnet, damit es niemand doppelt zählt.
  - Tabelle: dieselben Zeichen vor den Posten, Konten als Spalten, Kategorien zugeklappt mit Summe je Konto, **leere Zellen bleiben leer**, Konten ohne Buchung sind ausgeblendet („Alle zeigen“), Rot nur in der Zeile „Bleibt übrig“. Sie scrollt innen seitlich mit fester erster Spalte.
  - Geldfluss: Konten sind Knoten (Name, Beschreibung, was bleibt), Posten Kanten in den Farben der Zeichen; die Dicke folgt dem Betrag, der immer auch als Zahl dasteht. Alle Konten: Ausgaben je Konto und Kategorie und Umbuchungen je Kontopaar zusammengefasst; mit `?konto=` jeder Posten einzeln. Breit (Karte ab 62rem) von links nach rechts, Rückflüsse unter den Konten; schmal von oben nach unten, ohne Querscrollen. Welche Fassung gilt, entscheidet eine Container-Abfrage, damit es ohne JavaScript geht.
- **Einkommensteuer** (Issue #219): Knopf über der Liste des Plans, eigene Seite je Version und Jahr (`?version=`, `?jahr=`). Tabelle je Kategorie mit Zeitraum, Rechenweg („8 × 120,00“) und Jahresbetrag, am Handy steht beides unter dem Namen. Keine Gesamtsumme; Einnahmen und Ausgaben einer Kategorie stehen getrennt. „Posten auswählen“ hakt alle Posten auf einer Seite ab, auch in gesperrten Versionen; bei langen Listen zum Abhaken klebt „Speichern“ unten.
- **Drucken:** Seiten für den Ausdruck nutzen `print:`-Varianten. Kopfzeile und Menü blendet die Hülle aus, Knöpfe und Hinweise die Seite (`print:hidden`); gedruckt wird immer hell, auch im Dunkelmodus (`layout.css`).
- **Kategorien:** Bearbeiten in der Zeile (`?bearbeiten=<id>`): ✓ oder Enter speichert, ✕ oder Esc bricht ab; der Mülleimer steht nur dort und nur ohne Posten.
- Links, die nur etwas auf derselben Seite umschalten (Chips), tragen `data-sveltekit-reset="false"`, damit die Seite nicht nach oben springt (`data-sveltekit-noscroll` wirkt seit SvelteKit 3 nicht mehr).
- Sortierbare Listen ohne eigene Logik nutzen `SortableList.svelte` (Griff, Ziehen, ↑↓ ohne JavaScript).
- **Schnelles Eintragen:** Formulare, mit denen man viele Einträge hintereinander anlegt (Posten), belegen Art, Kategorie und Konto des zuletzt bearbeiteten Eintrags vor und haben einen zweiten Knopf **„Anlegen und nächster“**; die Bestätigung „‹Name› angelegt.“ kommt als Leiste unten (`Toast`), die Seite springt nicht.
- Zustand einer Version wie in den Mockups: „gilt jetzt“, „ab 01/2027“ (künftig), „abgeschlossen“.
- **Finanzen – Übersicht** (Issue #184): oben höchstens vier Kennzahlen als Karten mit Link (am Handy 2 × 2), darunter **eine** Liste „Zu erledigen“ für alle Hinweise statt gelber Zeilen in jeder Karte; am Handy steht sie vor „Wohin das Geld geht“ und „Vermögen“.
- **Kontenliste** (Issue #184): je Kontoart eine Liste mit Summe, ab Tablet zwei-, auf großen Bildschirmen vierspaltig. Farben der Kontoarten aus `account-colors.ts`, im Balken nur Zierde, die Zahlen stehen in den Listen. Ein fehlender Stand ist „kein Stand“, nie 0 €.
- **Kontoseite** (Sparkonten): ab Desktop-Breite (`lg`) über die ganze Breite, links Stand und Diagramm, rechts Sparplan, Altersvorsorge und Monate (wie beim Kredit). Das Diagramm rechnet in echten Pixeln (Schrift bleibt gleich groß, am Desktop 12 px, mehr Monatsbeschriftungen). Tippen oder Zeigen ins Diagramm zeigt die Werte des Monats in einem Kasten; die Legende nennt Rendite und Endwert je Linie. Umschalter „mit/ohne Steuern“ als Link (Standard mit, `?ohne-steuern`). Entnahmeplan bei Depots darunter: Grundlage als Chips („ab Stand“ Standard, „ab Stand, bisher“, „Prognose (Soll)“, nur verfügbare) per Link `?entnahme=`, Diagramm mit Farbe und Strichart je Variante, Tabelle vor/nach Steuern ohne Querscrollen. Entnahmen heißen und rechnen überall gleich (Depot und Rente): heutige Kaufkraft, „Kein Verzehr“ / „reicht bis“, darunter „ohne Inflationsausgleich“ als Vergleich. Vermögenswirksame Leistungen zeigen unter dem Sparplan die Laufzeit (Sparphase, Ruhezeit, auszahlbar ab); die Kontenliste nennt die laufende Phase als Text.
- **Kredite** (Stufe 3): Die Liste zeigt oben die Restschuld aller Kredite, darunter je Kredit eine Karte mit Balken (getilgt in Euro und Prozent, immer auch als Text), Restschuld, Rate, Zinsbindung und „schuldenfrei“ (Issue #184). Lange Tabellen (Tilgungsplan bis 50 Jahre) je Jahr als aufklappbare Zeile mit Jahressummen; das laufende Jahr ist offen, hervorgehoben ist der Monat der letzten gezahlten Rate (`aria-current`, passend zu „Restschuld nach Rate …“). Jahreszeilen zeigen volle Euro und brauchen auf dem Handy zwei Zeilen (Jahr und Restschuld, darunter die Summen); die Monatstabelle passt ohne Querscrollen (Monat ohne Jahr, Rate erst ab `sm`). Löschen auf einer Bearbeiten-Seite leitet auf die Liste um, dort steht „… gelöscht – Rückgängig“ (kurzer Text, passt auf 375 px); Neuladen sendet nichts erneut. Umschalter „mit/ohne Sondertilgung“ als Link (`?ohne`), damit er ohne JavaScript geht. Abweichungen (Bank, Plan) immer als Text („stimmt genau“, „12,34 € mehr als berechnet“), Farbe nur zusätzlich.
- **Altersvorsorge** (Stufe 4): Rechnungen zeigen ihre Bestandteile Zeile für Zeile (Stufen der Grundzulage, Kinderzulage je Kind, Einmalbonus), damit jede Zahl nachvollziehbar ist; Hinweise (Mindesteigenbeitrag verfehlt, „mit … mehr wäre die volle Zulage möglich“) stehen als Text in einer gelben Zeile, nicht nur als Farbe. Woher ein Wert kommt, steht dabei („Plan: 150 €/Monat“, „von Hand“). Das laufende Jahr steht offen, die übrigen als aufklappbare Zeilen. Listen mit variabler Länge im Formular (Stufen, Kinder) haben ohne JavaScript immer eine leere Zeile zum Ergänzen; „＋ Stufe“ / „＋ Kind“ fügt mit JavaScript weitere hinzu.
- **Rente** (Issue #153): fünfter Reiter der Finanzen. Oben **ein** Satz als Ergebnis („Es fehlen etwa 70 €“), auf 10 € gerundet und mit „etwa“, damit die Schätzung nicht genauer wirkt, als sie ist; direkt darunter, was die Zahl bedeutet (im Monat, heutige Kaufkraft). Umschalter der Preise als Chips mit Link (`?preise=jahr`). Posten im Bedarf klappen auf der Seite auf (`<details>`, ohne JavaScript bedienbar) statt auf eine eigene Seite zu führen, weil man viele hintereinander durchgeht; jeder nennt den Grund („Kredit endet 09/2046“). Nicht Zugeordnetes steht gelb oben und zählt nicht still mit. Felder, die nur zu einer Auswahl gehören (Miete, private Krankenversicherung), blendet CSS mit `:has` ein, damit es ohne JavaScript geht. **Szenarien:** Die große Zahl ist das mittlere Szenario, vorsichtig und optimistisch stehen direkt darunter und mit Balken und Annahmen unter „Wie sicher ist das?“. **Ausprobieren** mit Chips als Links (`?alter=`, `?sparen=`); solange etwas ausprobiert wird, steht das auch oben beim Ergebnis, mit „Zurück zum Plan“. Linien im Vermögensdiagramm unterscheiden sich in Farbe **und** Strichart, die wichtigsten Werte stehen als Tabelle darunter (heutige Kaufkraft und Euro des Jahres). **Abzüge:** jede Einnahme als eigene Karte, oben der Betrag, der bleibt, darunter je Abzug eine Zeile mit dem Grund („halber Beitrag, 8,75 %“). **Regelwerte** wie bei den Fördermodellen: Fassungen als Chips, Quelle je Gruppe, Prüfdatum. Was noch nicht beschlossen ist, steht gelb und rechnet nur auf Wunsch mit; solange es mitrechnet, steht das auch beim Ergebnis. **Früher in Rente:** Vergleich als Liste, der eigene Plan farbig und beschriftet; Ausprobieren über die Adresse (Chips und GET-Formular), ohne zu speichern.
- **Monatsstände** (Stufe 2): Ein fehlender Monat ist eine **Lücke**, nie 0 – in der Monatsliste als eigene Zeile „kein Stand“, im Diagramm als Unterbrechung der Linie. Auf „Stände eintragen“ stehen die Konten in denselben Gruppen wie in der Kontenliste, ab `lg` in Spalten von oben nach unten; der Vormonat steht nur als Platzhalter; ein **Stichtag** oben gilt für alle neuen und geänderten Beträge, die Zeile nennt den Tag des gespeicherten Stands und was sich daran ändert (Issue #224); andere Seiten nennen den Tag nur, wenn er nicht der Monatsletzte ist (`asOfLabel`); leere Felder speichern nichts, ein geleertes Feld verweist auf die Seite des Monats. Getipptes ersetzt keine Live-Meldung; die Zeile sagt stattdessen „Inzwischen von … geändert“. Die Zeile „geändert von …“ hat immer ihren Platz, damit nach dem Speichern nichts springt. Abweichungen vom Soll immer als Text („738,65 € unter Soll (−3,2 %)“), Farbe nur zusätzlich.

## Anhänge (Fotos, Issue #67)

- Fotos an einem Todo oder Termin stehen als **Vorschaubilder im festen Format 3:4** (`Attachments.svelte`): auf der Todo-Seite als eigene Karte „Anhänge (n)“ zwischen Status und Formular (der Upload ist eine eigene Form Action), im Termin-Fenster als Zeile mit Büroklammer wie Uhrzeit, Ort und Personen.
- Die letzten Kacheln (gestrichelt, `PhotoAddButtons.svelte`): **„Kamera“** (Kamera-Symbol, `capture="environment"`) öffnet direkt die Kamera, **„Hochladen“** (Bild-Symbol, ohne `capture`, mehrere) die Fotomediathek bzw. Dateiauswahl. „Kamera“ nur bei Touch-Bedienung (`pointer-fine:hidden`), am Rechner wäre sie dasselbe wie „Hochladen“. Ab 10 Fotos fehlen die Kacheln.
- **Beim Anlegen** (Todo: unter „Datum, Zuständige, Notiz, Fotos“; Termin: vor dem Knopf) dieselben Kacheln in `PhotoPicker.svelte`, vier Spalten. Ausgewählte Fotos erscheinen als Vorschaubild mit ✕ zum Herausnehmen; hochgeladen wird erst nach dem Anlegen, mit Fortschrittsbalken an derselben Stelle. Beim Termin öffnet sich danach das Termin-Fenster mit den Fotos.
- **Upload läuft:** Die Kachel zeigt sofort das verkleinerte Bild mit Fortschrittsbalken und behält ihre Größe, nichts springt. Fehler als `ui-alert-error` unter den Bildern, mit Dateinamen („Das Foto „IMG_2041“ konnte nicht hochgeladen werden: …“).
- **Vollbild** beim Antippen (dunkel, über allem): oben Schließen, „1 / 2“ und Original öffnen; Wischen oder Pfeile blättern; unten wer wann hochgeladen hat und das Löschdatum (Status, deshalb auf der Seite erlaubt), dazu **Behalten** (Umschalter, Pin-Symbol, das auch am Vorschaubild erscheint) und **Löschen**. Escape und Zurück schließen nur das Foto, nicht das Termin-Fenster darunter.
- Löschen wie ein Eintrag: sofort, Leiste „Foto gelöscht.“ mit **Rückgängig**.

## Schule (Stundenplan und Noten, Issue #66)

- **Bereichsseite** `/schule` mit Tabs **Stundenplan | Noten** (wie Essen), am Familiengerät genauso. Oben Chips je Kind (mit Avatar) und daneben **Bearbeiten** als Knopf (wie bei Sparen), führt zu den Plänen aller Kinder. In den Chips stehen nur Kinder mit Plan (U-3); den ersten Plan legt man unter **Bearbeiten** an.
- **Nur Woche, keine Tagesansicht** (Entscheidung 25.12.2026): die Woche mit dem gemeinten Tag, der um 15 Uhr auf den nächsten Schultag wechselt (E-4; freitags ab 15 Uhr also schon die nächste Woche). Blättern mit Pfeilen von Woche zu Woche, „Diese Woche“ führt zurück. **Aus um** und **Mitnehmen** stehen nur auf der Startseite in der Karte „Schule“; Mitnehmen ist **nicht abhakbar** (U-1), es ist ein Hinweis.
- **Woche:** Tabelle Mo–Fr mit Zeilen- und Spaltenköpfen, **jede Stunde einzeln** (U-5); Ferien, Feiertage und „schulfrei“ gelb im Tageskopf, ausgefallene Stunden durchgestrichen; Kürzel in der Fachfarbe, ab Desktop-Breite mit Namen und Uhrzeiten. Heute ist umrandet, eine Pause ab 30 Minuten erscheint als Abstand. Unter der Tabelle stehen Betreuung und AGs der Woche und die Änderungen der Woche als Liste.
- **Änderung für einen Tag** (US-7): Primärknopf **＋ Änderung** über der Woche, auch am Familiengerät. Eigene Seite mit der Art als Optionsfelder mit Unterzeile (Stunden fallen aus, Schluss früher, Schulfrei, Nur Hinweis); darunter nur die Felder der gewählten Art (ohne JavaScript alle). Ausfallende Stunden als Chips „5. Sport“ mit Uhrzeit. Die Änderungen stehen unter der Woche; ein Tipp öffnet sie. Ausgefallene Stunden sind in der Tabelle durchgestrichen, schulfreie Tage gelb im Tageskopf. Je Kind und Tag eine Änderung: „＋ Änderung“ öffnet eine vorhandene. Löschen sofort, mit **Rückgängig** in der Woche desselben Tages.
- **Fachfarben** nur aus der festen Palette (12 Töne, hell und dunkel mit Kontrast ≥ 4,5:1), nie freie Farbwerte; die Bedeutung steht immer auch im Text (Kürzel bzw. Name).
- **Raster tageweise bearbeiten:** Auf der Plan-Seite bearbeitet man **einen Wochentag auf einmal** (Chips Mo–Fr), weil ein 5×8-Raster mit Auswahlfeldern am Handy zu eng ist. Ein Tipp auf eine Stunde klappt die Fächer als Chips auf, ein Tipp auf ein Fach speichert sofort; **frei** leert die Stunde. Ohne JavaScript ist jede Stunde ein Auswahlfeld mit „Speichern“.
- Pläne sind „etwas mit Inhalt“: Löschen mit Rückfrage. Fächer mit Stunden ebenso. Einträge für Betreuung/AGs und Noten werden sofort gelöscht, mit **Rückgängig** auf der Liste.
- **Noten:** Formular über der Liste (Fach zum Antippen als Chips mit Kürzel in der Fachfarbe aus dem gültigen Plan, ohne Plan als Textfeld; Note, Datum, Notiz), darunter eine Übersicht je Fach (alphabetisch, Issue #230) statt einer Liste nach Datum: zugeklappt stehen alle Noten des Fachs nebeneinander, die neueste zuerst; aufgeklappt (`<details>`) je Note eine Zeile mit Datum und Notiz, die zum Bearbeiten führt. Keine Gewichtung, kein Schnitt.

## Kindersparplan (Issue #157)

- **Menüpunkt „Sparen“** (Symbol Sparschwein) für alle, auch am Familiengerät, zwischen Schule und Finanzen. Oben Chips je Konto (wie Schule); Kinder sehen zuerst ihr eigenes. Alle sehen alle Konten.
- **Große Bildschirme:** ab `lg` zwei Spalten (links Kontostand, Als Nächstes und Kontoauszug, rechts Prognose und Zinsen), ab `2xl` drei (Prognose und Zinsen nebeneinander); Chips und Knöpfe stehen dann in einer Zeile. Das Diagramm zeichnet dort in echten Pixeln. Die Formulare (Buchung, Sparplan) bleiben schmal.
- **Für Kinder geschrieben:** kurze Sätze ohne unerklärte Fachbegriffe; die Überschrift sagt „Dein Sparkonto“ nur zum Kind selbst, sonst „Sparkonto von …“, der Rest ist für alle gleich formuliert. Farben immer gleich: **teal = eingezahlt, gelb = Zinsen** (Balken, Diagramm, Kontoauszug); die Zahlen stehen immer auch als Text.
- **Ausnahme zur Regel „Hilfe“:** „Wie entstehen Zinsen?“ steht auf der Seite, weil die Erklärung für Kinder Inhalt ist und mit den eigenen Zahlen rechnet (Monate der nächsten Gutschrift, Monate, die noch nicht vorbei sind, mit *). Ein ungefährer Betrag (laufender Monat) trägt „≈“.
- **„Was wäre, wenn …?“** als Chips mit Links (`?rate=`), ändert nichts und geht ohne JavaScript; „wie geplant“ führt zurück.
- **Eltern:** **＋ Buchung** als Primärknopf (eigene Seite, Art als Optionsfelder mit Unterzeile, „Kontostand danach“ als Vorschau), **Bearbeiten** als Knopf (Stift, `ui-btn-secondary`) neben den Chips, führt zum Sparplan. **Sparkonto anlegen** öffnet den Sparplan ohne Kind; das Kind wählt man im Formular (Auswahlfeld, nur Kinder ohne Konto, bei mehreren ohne Vorauswahl). Buchungen im Kontoauszug löscht der Mülleimer sofort, mit **Rückgängig**; ausgesetzte künftige Monate stehen unter „Als Nächstes“ und lassen sich dort löschen. Sparraten und Zinsen sind berechnet und haben keinen Löschknopf. Versionen des Sparplans und das Sparkonto löschen nur mit Rückfrage.
- **Sparplan** in Versionen ab Monat wie bei den Sparkonten der Finanzen („gilt jetzt“, „künftig“, „abgelöst“); der Zinsrhythmus als Optionsfelder mit der konkreten Rechnung („alle drei Monate 0,75 % (3 % ÷ 4)“), darunter die Vorschau in zwei Jahren.

## Hilfe

Bedienhinweise stehen **nicht auf den Seiten**, sondern in der Hilfe: Das Fragezeichen neben dem Benutzersymbol (am Familiengerät in der Leiste unten) öffnet ein Fenster mit der Anleitung zur aktuellen Seite (Issue #18).

- Jede Seite unter `src/routes/(app)/` braucht ein Thema in `src/lib/help/topics.ts`; der Text steht im Bereich `src/lib/help/Help<Bereich>.svelte`. Ein Test schlägt fehl, wenn eine Seite keins hat.
- Wer eine Seite ändert, passt die Hilfe mit an (Knopfnamen in **fett**, wie sie auf der Seite stehen).
- Auf der Seite selbst bleiben nur: leere Zustände (`ui-empty`), kurze Eingabehinweise direkt am Feld („4–8 Ziffern“, „Leer lassen für …“), die Folgen eines Löschknopfs, Fehler und Status (offline, zuletzt abgeglichen, „Erfasst seit …“).
- Erklärungen, wie etwas funktioniert („Am Griff ziehen …“, „Antippen setzt …“, Punkteregeln), gehören in die Hilfe.

## Filter und Chips

- Umschalter (Alle/Meine), Tag-Filter und Listenwahl nutzen **ein** Chip-Aussehen: Klasse `ui-chip` plus `ui-chip-on` (teal gefüllt; bei Filtern mit Häkchen) oder `ui-chip-off` (weiß mit Rand). Mindesthöhe 36 px.
- Reine Schlagwörter ohne Auswahl (Tags auf der Rezeptseite) bleiben hell hinterlegte Etiketten, keine Chips.

## Familiengerät

- „Wer bist du?“ kommt **nur, wo die Person zählt**: Todo abhaken, Aufgabe erledigt oder übernehmen, Einkauf abschließen, Gericht bewerten (Punkte, Wertung, Zuständigkeit, Bewertung je Person). Alles andere – Eintragen, Ändern, Sortieren, Löschen, auch Artikel abhaken im Einkauf – geht ohne Nachfrage und speichert keine Person (Issue #65, Entscheidung 17.12.2026).
- Neue Actions: Zählt die Person, kommen sie mit ihrer Route-ID in `ACTOR_ACTIONS` in `src/lib/kiosk.ts`; sonst nicht. Im Zweifel nicht fragen.
- Am Gerät ist nichts „meins“. Bereiche mit eigenen Einträgen zeigen dort die der ganzen Familie: „Meine Todos“ heißt am Gerät **Alle Todos** und enthält alle offenen Todos, auch ohne Zuständige. Wo etwas je Person gilt (Bewertung eines Gerichts), zeigt die Seite **alle Personen** mit Avatar und Wert; Knöpfe zeigen keine eigene Auswahl. Wer tippt, wählt sich bei „Wer bist du?“ aus und ändert nur den eigenen Wert – dieselbe Stufe noch einmal nimmt ihn zurück (Issue #68).
- **Gerät abmelden** steht im Gerätemenü als Link auf eine eigene Seite (`/geraet/abmelden`, Aufbau wie die Anmeldung): Admin-Person antippen, PIN eingeben, roter Knopf **Gerät abmelden**, darunter **Abbrechen**. Keine Rückfrage per `confirm()` (TM-11, #103).
- Schule: Am Gerät geht alles wie am eigenen Gerät (Stundenplan, Änderungen, Pläne bearbeiten, Noten), ohne „Wer bist du?“ (Entscheidung 25.12.2026).

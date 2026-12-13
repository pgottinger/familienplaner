# UX-Richtlinien

Verbindliche Bedienmuster für alle Seiten des Familienplaners. Neue Features und Seiten folgen diesen Regeln; wer bewusst abweicht, begründet es im Code-Kommentar. Technische Konventionen (Form Actions, Live-Abgleich, Stilklassen) stehen in `CLAUDE.md`.

Entstanden aus Issue #22. Abschnitt [Abweichungen im Bestand](#abweichungen-im-bestand) listet, was heute noch nicht passt.

## Grundsätze

1. **Mobile first, Daumen zuerst.** Tippflächen mindestens 44 × 44 px, Hauptaktionen unten erreichbar.
2. **Die häufigste Aktion ist ein Tipp.** Abhaken, Hinzufügen, Übernehmen brauchen keinen Seitenwechsel und keine Bestätigung.
3. **Gleiches sieht gleich aus und verhält sich gleich** – über alle Bereiche (Einkauf, Todos, Aufgaben, Essen, Kalender).
4. **Ohne JavaScript bedienbar, mit JavaScript bequem.** Jede Funktion hat einen Formular-Weg; Ziehen, Inline-Bearbeiten und Rückgängig sind Komfort darüber.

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
- Listen-Container: Klasse `ui-list` (abgerundete Karte mit Trennlinien) statt kopierter Klassenketten.

### Sortieren per Ziehen

| Art der Liste | Verhalten beim Ablegen | Beispiel |
| --- | --- | --- |
| Freie Reihenfolge | **Einfügen** – andere Einträge rücken nach, Zeilen weichen während des Ziehens aus | Einkaufsliste, Wochenaufgaben, Listen selbst |
| Feste Plätze (Slots) | **Tauschen** – der Zielplatz bekommt den Eintrag, sein bisheriger Inhalt wandert auf den Ausgangsplatz; Ziel wird hervorgehoben | Essensplan (Tage) |

- **Sortierbar ist jede Liste mit manueller Reihenfolge:** Einkaufsartikel, Einkaufslisten, Todo-Listen, Wochenaufgaben, Reihum-Reihenfolge, Essensplan.
- **Nicht sortierbar** sind Listen mit fachlicher Ordnung: Rezepte (alphabetisch), Stammartikel, Termine (Zeit), Erledigtes (Zeitpunkt), Todos (Fälligkeit – auch innerhalb einer Liste).
- Ziehen nur am Griff (sonst Konflikt mit Scrollen), Auto-Scroll am Rand, Speichern beim Loslassen.
- **Tastatur:** Griff ist fokussierbar, Pfeil hoch/runter verschiebt um eine Stelle.
- **Ohne JavaScript:** Bearbeiten-Modus (`?bearbeiten`) mit Pfeil-Knöpfen hoch/runter.
- Technik: ein gemeinsamer Baustein (Svelte-Attachment oder Komponente) für Einfügen-Sortierung, damit Einkauf, Aufgaben und künftige Listen dasselbe Verhalten haben.

### Leerer Zustand

Gestrichelter Rahmen, zentriert: eine Zeile, *was* fehlt, optional eine Zeile, *wie* man anfängt (mit Link). Gleich für alle Listen.

### Erledigtes

Erledigte Einträge stehen **unter** den offenen in einem aufklappbaren Abschnitt „Erledigt (n)“ mit einer Sammelaktion darunter („Erledigte löschen“, „Einkauf abschließen“).

## Bearbeiten

| Eintrag hat … | Bearbeiten |
| --- | --- |
| 1–2 kurze Felder (Name, Menge) | **inline in der Zeile**: Enter speichert, Esc/✕ bricht ab |
| mehr Felder | **eigene Seite** `…/[id]` mit allen Feldern, „Speichern“ unten, Löschen ganz unten |
| Ansehen und Bearbeiten sind verschieden (Rezept, Aufgabe mit Verlauf) | Detailseite `…/[id]` mit Knopf „Bearbeiten“ oben rechts → `…/[id]/bearbeiten` |

- Bearbeiten-Seiten: Kopf `BackLink` (zurück zur Herkunft) + Überschrift „*X* bearbeiten“, darunter **ein** Formular, Primärknopf „Speichern“ in voller Breite.
- Nach dem Speichern zurück zur Herkunft (Liste/Detail), nicht auf der Seite bleiben.
- Kein separater „Abbrechen“-Knopf – der `BackLink` ist der Abbrechen-Weg.
- Listen-Einstellungen (umbenennen, löschen, sortieren) an **einem** Ort: Übersicht → „Listen verwalten“ (Bearbeiten-Modus).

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
| Einzelner Eintrag, leicht wiederherstellbar (Einkaufsartikel, Todo, Gericht im Essensplan) | **sofort**, Hinweisleiste mit **„Rückgängig“** (ca. 6 s) |
| Etwas mit Inhalt oder Verlauf (Liste, Rezept, Aufgabe, Person, Gerät, Katalogartikel) | Bestätigung mit Name und Folgen („… mit allen Einträgen“) |
| Termine | eigene Bestätigungsseite (Serie: dieser / alle) |

- Symbol: Mülleimer für Löschen, ✕ nur für „aus Auswahl/Plan entfernen“ ohne dass etwas verloren geht.
- Löschknöpfe: `ui-btn-danger`, auf Bearbeiten-Seiten ganz unten, mit einer Zeile, was verloren geht.
- Rückgängig-Leiste als gemeinsame Komponente (heute nur in der Einkaufsliste).

## Seitenkopf und Navigation

- **Bereichsseite** (Tab-Ziel): Überschrift `h2` + optional ein Primärknopf rechts; Unterbereiche als Tabs (`EssenTabs`-Muster).
- **Unterseite:** `BackLink` mit dem **Namen der Zielseite** (gleiches Ziel = gleicher Text), darunter `h2`.
- Abschnittsüberschriften in Listen: klein, Großbuchstaben, grau (`text-sm font-semibold uppercase tracking-wide text-slate-500`).

## Rückmeldungen

- Fehler zu einem Feld: `ui-field-error` direkt unter dem Feld.
- Fehler zur ganzen Aktion: `ui-alert-error` oben im Inhalt.
- Erfolg: kein Hinweis, wenn das Ergebnis sichtbar ist (Eintrag steht in der Liste, Seite gewechselt). Sonst kurze Hinweisleiste unten (dieselbe wie „Rückgängig“).
- Offline nicht mögliche Aktionen: ausgegraut, `title="Offline nicht möglich"`.

## Filter und Chips

- Umschalter (Alle/Meine), Tag-Filter und Listenwahl nutzen **ein** Chip-Aussehen: gewählt = teal gefüllt mit Häkchen, sonst weiß mit Rand. Mindesthöhe 36 px.

## Abweichungen im Bestand

Stand 13.12.2026. Abarbeiten in eigenen PRs, danach Zeile streichen.

| # | Bereich | Heute | Ziel laut Richtlinie |
| --- | --- | --- | --- |
| 1 | Sortieren | Drei eigene Implementierungen (Einkauf, Aufgaben, Essen); nur Aufgaben mit Tastatur, nur Einkauf mit No-JS-Modus | gemeinsamer Baustein, Tastatur überall |
| 2 | Sortieren | Griff im Essensplan rechts, sonst links | links, vor der Tag-Spalte |
| 3 | Sortieren | Einkaufslisten nur per ↑↓ im Bearbeiten-Modus; Reihum-Reihenfolge per ↑↓ | Ziehen am Griff, ↑↓ nur ohne JS |
| 4 | Sortieren | Todo-Listen nicht sortierbar (Spalte `position` existiert) | sortierbar wie Einkaufslisten |
| 5 | Bearbeiten | Einkauf: Stift → inline; Todos: Zeile → Seite; Aufgaben: Name → Detail, Stift → Bearbeiten | nach Tabelle „Bearbeiten“; Aufgaben-Stift entfällt (Detail hat „Bearbeiten“) |
| 6 | Bearbeiten | Kalender: „Abbrechen“-Knopf im Terminformular | entfällt, `BackLink` genügt |
| 7 | Listen verwalten | Einkauf: Bearbeiten-Modus der Übersicht; Todos: aufklappbarer Bereich unten in jeder Liste | Bearbeiten-Modus auf der Übersicht für beide |
| 8 | Löschen | Todo und Einkaufseintrag-Seite ohne Rückgängig (Todo mit Bestätigung, Eintrag ohne alles); Essensplan ✕ und „Leeren“ ohne Rückgängig | sofort + Rückgängig |
| 9 | Anlegen | Eingabezeile beim Einkauf unter der Liste (Handy); Stammartikel-Formular unter der Liste; „Person hinzufügen“ am Seitenende | einheitlich nach Abschnitt „Anlegen“ |
| 10 | Navigation | `/einkauf` heißt im BackLink mal „Einkauf“, mal „Alle Listen“ | ein Name |
| 11 | Erledigtes | Todos: aufklappbar mit Pfeil; Einkauf: „Im Wagen“ immer offen mit Großbuchstaben-Überschrift | gleiche Darstellung (Einkauf darf offen starten) |
| 12 | Stil | Leere Listen mal gestrichelte Box, mal nur Text; Abschnittsüberschriften in drei Größen; Listen-Klassen in jeder Datei kopiert | `ui-list`, `ui-empty`, `ui-section-title` in `layout.css` |
| 13 | Chips | Aufgaben-Filter hell hinterlegt, Rezept-/Essens-Tags teal gefüllt | ein Chip-Stil (gemeinsame Komponente) |
| 14 | Rückmeldungen | „Umbenannt.“ als grüner Kasten, „Gespeichert.“ als grauer Text, sonst nichts | nach Abschnitt „Rückmeldungen“ |
| 15 | Anlegen | Kalender: schwebender Knopf „Termin“ | entfällt; Raster und Monat legen per Tipp an, die Listenansicht braucht dafür einen Knopf „Neuer Termin“ im Kopf |

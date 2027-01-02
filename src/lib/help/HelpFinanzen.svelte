<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	let { key }: { key: string } = $props();
</script>

{#if key === 'uebersicht'}
	<p>
		Die Finanzen der Familie an einem Ort: der Monatsplan wie bisher in der Excel-Tabelle, mit
		Kaskade, Posten je Kategorie und Liquiditätsverlauf, dazu die Monatsstände der Konten mit
		Sparplan, die Kredite mit Tilgungsplan und die geförderte Altersvorsorge mit erwarteten Zulagen.
	</p>
	<ul>
		<li>
			Oben stehen vier Zahlen, ein Tipp führt zum Bereich: <strong>Frei im Monat</strong> aus der
			Version des Plans, die jetzt gilt (bei mehreren Hauptkonten auch je Konto),
			<strong>Vermögen</strong> als Summe der letzten Stände aller aktiven Konten,
			<strong>Restschuld</strong> aller Kredite nach der letzten gezahlten Rate (sie zählt nicht zum
			Vermögen) und <strong>Rente</strong>, was im mittleren Szenario im Monat übrig bleibt oder
			fehlt.
		</li>
		<li>
			<strong>Zu erledigen</strong> sammelt alles, was eure Aufmerksamkeit braucht: Konten, die im Monat
			nicht aufgehen, ein Verlauf unter dem Puffer, Posten mit unsicherem Ende, fehlende Stände des Vormonats,
			Konten unter ihrem Soll, Abweichungen zwischen Plan und Kredit, nicht eingetragene Zulagen und Konten
			ohne Vollmacht. Ist nichts zu tun, fehlt die Liste.
		</li>
		<li>
			<strong>Wohin das Geld geht:</strong> Sparen und Ausgaben je Kategorie, die größten zuerst, mit
			ihrem Anteil an den Einnahmen. Umbuchungen auf Kostenkonten zählen hier nicht, weil das Geld erst
			von dort ausgegeben wird. Was dort übrig ist oder fehlt, steht als eigene Zeile.
		</li>
		<li>
			<strong>Vermögen</strong> zeigt die Stände nach Kontoart. „Kein Stand“ heißt, dass für diese Konten
			noch nichts eingetragen ist.
		</li>
		<li>
			<strong>Nur für Eltern:</strong> Kinder sehen weder den Menüpunkt noch die Seiten. Am Familiengerät
			ist der Bereich immer gesperrt, auch nach „Wer bist du?“ und wenn man sich dort persönlich anmeldet.
			Wer Eltern und wer Kind ist, legt ein Admin unter Einstellungen → Personen fest.
		</li>
		<li>
			Beim Öffnen fragt die App deine PIN. Die Freigabe gilt in dieser Anmeldung, bis der Bereich 30
			Minuten lang nicht genutzt wurde. <strong>Sperren</strong> rechts neben den Reitern (am Handy hinter
			⋮) beendet sie sofort, z. B. bevor jemand anderes das Handy nimmt.
		</li>
		<li>
			Ebenfalls dort: Unter <strong>Kategorien</strong> legt ihr die Blöcke des Plans und ihre Stufe
			in der Kaskade fest, unter <strong>Protokoll</strong> steht, wer wann etwas geändert oder
			exportiert hat, und <strong>Export</strong> lädt alles als Excel-Datei herunter.
		</li>
		<li>
			Die App rechnet nur mit dem, was ihr eintragt. Sie ist <strong>
				keine Steuer-, Anlage- oder Finanzberatung
			</strong>.
		</li>
	</ul>
{:else if key === 'freigabe'}
	<p>
		Die Finanzen sind zusätzlich mit deiner PIN geschützt, damit niemand sie auf einem entsperrten
		Handy sieht. Gib dieselbe PIN ein wie beim Anmelden.
	</p>
	<ul>
		<li>
			Die Freigabe gilt, bis der Bereich 30 Minuten lang nicht bedient wurde (Tippen, Seitenwechsel,
			Speichern), und endet mit dem Abmelden. Danach wechselt die Seite von selbst zur PIN-Abfrage.
		</li>
		<li>
			Falsche Eingaben zählen zu den Fehlversuchen der Anmeldung: nach fünf ist die PIN 15 Minuten
			gesperrt.
		</li>
	</ul>
{:else if key === 'plan'}
	<p>
		Der Plan beschreibt einen <strong>typischen Monat</strong>. Jahresbeträge (Versicherungen,
		Grundsteuer) zählen mit ihrem Monatsanteil, also ÷ 12.
	</p>
	<ul>
		<li>
			<strong>Liste:</strong> Die Posten stehen nach Kategorie; ein Tipp auf den Namen einer Kategorie
			klappt sie auf oder zu. Unter jedem Posten steht, von welchem Konto er abgeht, bei Umbuchungen auch
			wohin (Hauptgiro → Tagesgeld). Die Suche findet Posten, Kategorien und Konten.
		</li>
		<li>
			<strong>Zeichen vor den Posten:</strong> ＋ ist eine Einnahme, − eine Ausgabe, ⇄ eine Umbuchung
			zwischen euren Konten. Umbuchungen haben kein Vorzeichen, weil das Geld bei euch bleibt. Sind nur
			die Posten eines Kontos zu sehen, zeigt das Vorzeichen, ob das Geld dort ein- oder abgeht.
		</li>
		<li>
			<strong>Konten:</strong> Neben den Posten (am Handy darüber) steht je Konto, was im Monat bleibt;
			ein Kostenkonto sollte knapp über null liegen. Ein Tipp zeigt nur die Posten dieses Kontos mit Eingang
			und Ausgang, ein zweiter oder das ✕ zeigt wieder alle.
		</li>
		<li>
			<strong>Umbuchung, wird unten ausgegeben:</strong> Dieses Geld wechselt nur auf ein Kostenkonto.
			Wofür es ausgegeben wird, steht in den Kategorien darunter – nicht doppelt zählen.
		</li>
		<li>
			<strong>So geht der Monat auf</strong> (Kaskade): Aus Sicht der Hauptkonten der Version:
			Einnahmen, abzüglich der Kategorie „Laufende Kosten“ (Daueraufträge auf die Kostenkonten),
			abzüglich „Sparen“, abzüglich aller übrigen Posten, die direkt von einem Hauptkonto abgehen =
			<strong>frei verfügbar</strong>. Welche Stufe ein Posten hat, bestimmt seine Kategorie.
		</li>
		<li>
			<strong>Mehrere Hauptkonten</strong> (z. B. zwei Gehaltskonten): Die Kaskade rechnet sie
			<strong>gemeinsam</strong>; Umbuchungen zwischen ihnen heben sich dort auf. Darunter zeigt
			<strong>Je Hauptkonto</strong> den Anteil jedes Kontos – so sieht man, ob jedes für sich
			aufgeht. Dort zählt eine Umbuchung zwischen Hauptkonten beim einen als Abgang und beim anderen
			als Eingang, beide in der Stufe ihrer Kategorie. Soll ein Haushaltsbeitrag beim Empfänger als
			Einnahme erscheinen, die Umbuchung in eine Kategorie der Stufe „Einnahmen“ legen. In der
			Tabelle steht die Summe der Hauptkonten in der Spalte <strong>Hauptkonten</strong>. Die Summe
			eines Blocks lässt Umbuchungen zwischen Hauptkonten weg.
		</li>
		<li>
			<strong>Tabelle</strong> (ab Tablet): jedes Konto eine Spalte, je Kategorie eine Zeile mit den
			Summen; ein Tipp auf den Namen zeigt ihre Posten. Konten ohne Buchung sind ausgeblendet,
			<strong>Alle zeigen</strong> blendet sie ein. Die letzte Zeile zeigt, was je Konto übrig bleibt.
		</li>
		<li>
			<strong>Verlauf:</strong> Der Stand des Kontos vom Gehaltstag bis zum Vortag des nächsten
			Gehalts; die Daten des Zyklus stehen oben (z. B. 28.11.–27.12.). Liegt der Gehaltstag nach dem
			15., beginnt der Zyklus im Vormonat (Gehalt am 28. November gehört zum Dezember), sonst im
			Monat selbst. Am selben Tag zählen erst die Eingänge, dann die Abgänge; bei mehreren Buchungen
			steht ihre
			<strong>Summe</strong> darunter, rechts der Stand am Ende des Tages. Posten ohne Buchungstag stehen
			als „ohne Tag“ am Ende. Tage unter dem Puffer sind gelb. Der Startstand kommt von Hand oder aus
			dem letzten Monatsstand (unter Konten einstellbar); der Verlauf wird immer neu gerechnet, auch für
			abgeschlossene Versionen.
		</li>
		<li>
			<strong>Geldfluss:</strong> zeigt als Bild, woher das Geld kommt und wohin es geht. Die Kästen
			sind eure Konten, die Pfeile die Posten: grün Einnahmen, rot Ausgaben, blau Umbuchungen. Je
			dicker die Linie, desto höher der Betrag (sehr kleine Beträge bleiben sichtbar). Ausgaben sind
			je Konto und Kategorie zusammengefasst, Umbuchungen zwischen denselben Konten ebenso. Ein Tipp
			auf ein Konto zeigt nur dieses Konto mit <strong>jedem Posten einzeln</strong>; das ✕ führt zu
			allen Konten zurück. Umbuchungen zurück aufs Hauptkonto laufen unter den Konten entlang. Am
			Handy fließt das Geld von oben nach unten; was nicht vom Hauptkonto darüber kommt, steht dort
			als „von …“ und „an …“.
		</li>
		<li>
			Ein Buchungstag, den es im Monat nicht gibt (29. oder 30. im Februar), fällt auf den
			Monatsletzten. Liegt er dadurch nicht im Zyklus, zählt er an dessen letztem Tag.
		</li>
		<li>
			Ob ein Posten im Verlauf zählt, richtet sich nach dem Monat seines Buchungstags: Ein Posten
			„gültig bis November“ mit Buchungstag 30. zählt im Zyklus 28.11.–27.12. noch, einer am 2.
			nicht mehr.
		</li>
		<li>
			<strong>Rundung:</strong> Jeder Monatsanteil wird auf den Cent gerundet; Summen bestehen aus den
			gerundeten Anteilen. Zur Excel-Tabelle kann das einzelne Cent abweichen.
		</li>
		<li>
			<strong>Einkommensteuer</strong> über der Liste öffnet eine druckbare Übersicht aller Posten für
			die Steuererklärung. Sie tragen in der Liste das Schild „Steuer“.
		</li>
		<li>
			Ein Tipp auf einen Posten öffnet ihn. <strong>＋ Posten</strong> legt einen neuen in der gezeigten
			Version an.
		</li>
		<li>
			<strong>Reihenfolge:</strong> <strong>Sortieren</strong> über der Liste zeigt Griffe. Am Griff ziehen
			(oder Pfeil hoch/runter auf der Tastatur) verschiebt einen Posten innerhalb seiner Kategorie. In
			eine andere Kategorie wechselt er nur über das Formular. Gesperrte Versionen lassen sich nicht umsortieren.
		</li>
		<li>
			<strong>Nach dem Kopieren:</strong> Posten, deren Gültigkeit vor der Version endet (z. B. „bis
			12/2026“ in der Version ab 01/2027), stehen oben in einem gelben Hinweis. Dort und hinter dem
			Posten stehen drei Knöpfe:
			<ul class="mt-1 list-none space-y-1">
				<li>
					<Icon name="check" class="inline size-4" strokeWidth={2.5} />
					<strong>Übernehmen</strong> verlängert ihn bis zum Ende der Version, bei der neuesten bis zu
					ihrem zwölften Monat.
				</li>
				<li>
					<Icon name="swap" class="inline size-4" />
					<strong>Nachfolger</strong> (z. B. für ein neues Gehalt) öffnet das Formular mit allen
					Werten des Postens, gültig ab Beginn der Version; der bisherige Betrag steht grau im Feld
					und gilt, wenn man es leer lässt.
					<strong>Anlegen</strong> ersetzt den alten Posten an derselben Stelle und führt zurück zum Plan.
				</li>
				<li>
					<Icon name="x" class="inline size-4" strokeWidth={2.5} />
					<strong>Nicht übernehmen</strong> entfernt ihn aus dieser Version; in den anderen
					Versionen bleibt er. Unten erscheint kurz <strong>Rückgängig</strong>.
				</li>
			</ul>
			So prüft man jeden Posten einmal und entscheidet bewusst. Gesperrte Versionen zeigen die Knöpfe
			nicht.
		</li>
		<li>
			<strong>Für alle Versionen gelten:</strong> die Stufe einer Kategorie in der Kaskade sowie Gehaltstag,
			Startstand und Puffer eines Kontos. Ändert man sie, rechnen auch alte Versionen neu. Welche Konten
			Hauptkonten der Kaskade sind, gehört dagegen zur Version.
		</li>
	</ul>
{:else if key === 'posten'}
	<p>
		Das Formular hat drei Teile: <strong>Betrag und Konto</strong>,
		<strong>Buchung und Laufzeit</strong> und <strong>Vertrag und Notizen</strong>. Für einen
		einfachen Posten genügt der erste.
	</p>
	<ul>
		<li>
			<strong>Einnahme</strong> geht auf ein Konto, <strong>Ausgabe</strong> von einem Konto ab.
		</li>
		<li>
			<strong>Umbuchung:</strong> von einem Konto auf ein oder mehrere andere. Bei einem Zielkonto genügt
			der Betrag oben; bei mehreren bekommt jedes Ziel seinen Betrag, zusammen der ganze Betrag.
		</li>
		<li>
			<strong>je Monat / Jahr:</strong> Bei „Jahr“ zählt der Monatsanteil (÷ 12) im Plan.
			<strong>Fällig im</strong> hält fest, wann der Betrag wirklich abgeht (mehrere Monate möglich, z.
			B. vierteljährlich); gerechnet wird weiter mit dem Monatsanteil.
		</li>
		<li>
			Der <strong>Buchungstag</strong> bestimmt, wann der Posten im Verlauf gebucht wird. Ganz unten
			in der Auswahl stehen <strong>vorletzter</strong> und
			<strong>letzter Tag im Monat</strong>: Sie passen sich der Länge des Monats an (30. und 31.
			Dezember, 27. und 28. Februar). Wochenenden und Feiertage zählen dabei nicht extra.
		</li>
		<li>
			<strong>Gültig ab / bis</strong> begrenzt den Posten auf Monate. Bei einem neuen Posten steht
			dort der Zeitraum der Version, bei der neuesten bis zu ihrem zwölften Monat; ist der schon
			vorbei, bleibt das Ende leer. Beides lässt sich ändern oder leeren.
			<strong>Ende unsicher</strong> lässt ihn weiter zählen, aber die Übersicht erinnert daran.
		</li>
		<li>
			<strong>Anbieter</strong> und <strong>Vertrags- oder Mitgliedsnummer</strong> helfen, wenn sich
			jemand anderes um die Verträge kümmern muss, etwa im Todesfall. Der Excel-Export sammelt sie auf
			einem eigenen Blatt. Beim Kopieren einer Version bleiben sie erhalten. Keine Passwörter oder PINs
			eintragen.
		</li>
		<li>
			<strong>Relevant für die Einkommensteuer</strong> nimmt den Posten in die Übersicht auf, die
			im Plan der Knopf <strong>Einkommensteuer</strong> öffnet. Der Haken bleibt beim Kopieren einer
			Version erhalten.
		</li>
		<li>
			<strong>Kredit</strong> (wenn es Kredite gibt): Rate oder Sondertilgung eines Kredits als Posten
			verknüpfen. Die Kreditseite zeigt dann, ob Plan und Kredit zusammenpassen; im Plan steht ↗.
		</li>
		<li>
			Art, Kategorie und Konto des zuletzt angelegten oder geänderten Postens sind vorbelegt.
			<strong>Anlegen und nächster</strong> speichert und öffnet gleich das nächste leere Formular.
		</li>
		<li>
			<strong>Posten löschen</strong> geht sofort; im Plan lässt es sich 8 Sekunden lang rückgängig machen.
		</li>
	</ul>
{:else if key === 'steuer'}
	<p>
		Alle Posten des Plans mit dem Haken <strong>Relevant für die Einkommensteuer</strong>, nach
		Kategorie und mit dem Betrag im Kalenderjahr – als Merkzettel für die Steuererklärung.
	</p>
	<ul>
		<li>
			<strong>Posten auswählen</strong> zeigt alle Posten der Version zum Abhaken. Das geht auch, wenn
			die Version gesperrt ist: Die Steuer macht man ja erst nach dem Jahreswechsel. Beträge bleiben dabei
			gesperrt. Einzeln steht der Haken im Formular des Postens.
		</li>
		<li>
			<strong>Drucken</strong> öffnet den Druckdialog; dort geht auch „Als PDF sichern“. Menü und Knöpfe
			fehlen auf dem Papier.
		</li>
		<li>
			Gezählt werden nur die Monate, in denen der Posten im Jahr gilt (ab Mai: 8 × 120,00).
			Jahresbeträge zählen dann anteilig (7/12 von 600,00).
		</li>
		<li>
			Es sind <strong>geplante</strong> Beträge, keine gezahlten. In die Steuererklärung gehört, was auf
			den Belegen steht.
		</li>
		<li>
			Die Übersicht gilt für <strong>eine Version</strong>. Hat der Plan mitten im Jahr gewechselt,
			steht oben ein Link zur anderen Version; beide zusammen ergeben das Jahr. Gilt eine Version
			über mehrere Jahre, wählt man das Jahr oben.
		</li>
		<li>
			Eine Gesamtsumme gibt es nicht, weil sie Einnahmen und Ausgaben vermischen würde. Aus
			demselben Grund steht eine Kategorie mit beidem zweimal da.
		</li>
	</ul>
{:else if key === 'versionen'}
	<p>
		Für jedes Jahr gibt es eine Version des Plans. Eine Version gilt ab ihrem Monat bis zum Vormonat
		der nächsten; so geht auch „ab Juli mehr Gehalt“.
	</p>
	<ul>
		<li>
			<strong>Neue Version</strong> kopiert eine bestehende mit allen Posten; danach ändert man nur,
			was neu ist. Abgelaufene Posten übernimmt man im Plan mit <strong>Übernehmen</strong>.
		</li>
		<li>
			Sobald eine neuere Version gilt, ist die alte <strong>gesperrt</strong> und lässt sich nur
			noch ansehen (nur die Haken für die Einkommensteuer lassen sich weiter ändern).
			<strong>Entsperren</strong> geht mit Rückfrage und steht im Protokoll;
			<strong>Wieder sperren</strong> schützt sie danach erneut. Eine gesperrte Version lässt sich weder
			umbenennen noch verschieben noch löschen.
		</li>
		<li>
			Jede Version hat ihre eigenen <strong>Hauptkonten</strong> für die Kaskade (beim Bearbeiten der
			Version wählbar). Markiert ihr ein Konto als Hauptkonto oder wählt es ab (z. B. neue Bank), gilt
			das für alle nicht gesperrten Versionen; abgeschlossene Jahre behalten ihre Hauptkonten. Eine neue
			Version übernimmt die Hauptkonten der Vorlage, soweit sie nicht archiviert sind.
		</li>
		<li>
			Der Vergleich zeigt neue, entfallene und geänderte Posten, getrennt nach
			<strong>Einnahmen</strong>, <strong>Ausgaben</strong> und <strong>Umbuchungen</strong>.
			Unveränderte Posten fehlen, auch wenn sie nur mit <strong>Übernehmen</strong> verlängert wurden.
			Ein Plus heißt: mehr davon – bei Ausgaben also, dass es teurer wird. Bucht ein Posten auf ein anderes
			Konto oder verteilt sich eine Umbuchung anders, stehen die Konten vorher und jetzt darunter. Die
			zweite Karte zeigt die ganze Kaskade vorher und nachher, bei mehreren Hauptkonten auch „frei“ je
			Hauptkonto.
		</li>
	</ul>
{:else if key === 'konten'}
	<ul>
		<li>
			Die Konten stehen nach Art in eigenen Listen: Girokonten (auch die der Kinder, der Name steht
			dabei), Sparen, Depots, Altersvorsorge und Sonstige, jeweils mit Summe und Anteil am Vermögen.
			Der Monat eines Stands steht nur dabei, wenn er älter ist als der neueste.
		</li>
		<li>
			<strong>Sortieren</strong> zeigt Griffe; am Griff ziehen ändert die Reihenfolge in der Gruppe. In
			dieser Reihenfolge stehen die Konten auch als Spalten in der Tabelle des Plans.
		</li>
		<li>
			<strong>Hauptkonten</strong> sind die Konten mit Gehaltseingang, es dürfen mehrere sein (zwei Gehaltskonten).
			Die Kaskade fasst sie zusammen. Ein neues Hauptkonto zeigt zunächst den Liquiditätsverlauf; dafür
			trägt man Gehaltstag, Startstand und Puffer ein – sie gelten für alle Versionen. Mindestens ein
			Konto bleibt Hauptkonto.
		</li>
		<li>
			<strong>Startstand aus dem letzten Monatsstand:</strong> Der Verlauf nimmt den letzten Stand, dessen
			Stichtag nicht nach dem Ende des Zyklus liegt. Liegt dieser Tag im Zyklus (Gehalt am 28., Stand
			vom 30.), wird der Startstand so gerechnet, dass der Verlauf am 30. genau den eingetragenen Stand
			hat. Ist der Stand älter als der Zyklus, nimmt der Verlauf ihn trotzdem und sagt das dazu. Ohne
			Stand gilt der Startstand von Hand. Der Verlauf wird immer neu gerechnet, auch bei abgeschlossenen
			Versionen: Ein neuer Stand ändert also auch den Verlauf alter Monate.
		</li>
		<li>
			Ein Tipp auf ein Konto öffnet seine Seite mit Monatsständen und Sparplan. <strong>
				Stände eintragen
			</strong> nimmt alle Konten eines Monats auf einmal auf.
		</li>
		<li>
			<strong>Vollmacht:</strong> Hier steht, wer über das Konto verfügen darf, auch Personen, die die
			App nicht nutzen. Ein Tipp auf den Namen eines Elternteils trägt ihn ein, ein zweiter nimmt ihn
			wieder heraus. Jedes Konto soll eine Vollmacht haben: Fehlt sie, steht das in der Kontenliste und
			in der Übersicht unter „Zu erledigen“. Die Angabe erscheint auf der Kontoseite und im Excel-Export.
		</li>
		<li>Keine IBAN, Kontonummern oder Zugangsdaten eintragen – Name und Bank genügen.</li>
		<li>
			Löschen geht nur ohne Buchungen im Plan und ohne Monatsstände, mit Rückfrage; ein Sparplan
			wird mit gelöscht. Konten mit Buchungen oder Ständen lassen sich nur <strong>
				archivieren
			</strong>: Sie bleiben in alten Versionen sichtbar, neue Posten buchen nicht mehr darauf. Ein
			Hauptkonto verliert dabei das Kennzeichen; das letzte Hauptkonto lässt sich nicht archivieren.
			Stände und Sparplan archivierter Konten lassen sich über die Kontoseite weiter korrigieren.
		</li>
	</ul>
{:else if key === 'konto'}
	<ul>
		<li>
			Oben steht der letzte Stand, darunter das <strong>Soll</strong> aus dem Sparplan im selben Monat
			und die Abweichung in Euro und Prozent.
		</li>
		<li>
			Das Diagramm zeigt den Stand (durchgezogen) gegen das Soll (gestrichelt). Fehlt ein Monat, hat
			die Linie dort eine Lücke – ein fehlender Stand zählt nie als 0.
		</li>
		<li>
			Mit Sparplan geht das Diagramm als <strong>Prognose</strong> (grau hinterlegt) in die Zukunft weiter:
			bis zum Zielmonat, ohne Zielmonat bis das Soll den Zielbetrag erreicht, sonst zehn Jahre voraus.
			Der Kreis markiert das Ziel mit Monat und dem Soll laut angenommener Rendite; ein Zielbetrag steht
			als gepunktete Linie darin. Das Diagramm erscheint schon direkt nach dem Anlegen des Sparplans,
			auch ohne Stand.
		</li>
		<li>
			Über dem Diagramm stehen <strong>Soll und Ist des laufenden Monats</strong>. Tippt ins
			Diagramm, um die Werte eines Monats zu sehen.
		</li>
		<li>
			Vom letzten Stand aus führen zwei <strong>Fortschreibungen</strong> bis zum Ende: teal mit der
			angenommenen Rendite des Sparplans, orange mit der <strong>bisherigen Rendite</strong> seit dem
			ersten Stand. Beide rechnen mit den Raten (dazu Zulagen und Einmalzahlungen) des Sparplans weiter.
			Die Legende nennt die Renditen und die Werte am Ende.
		</li>
		<li>
			Die bisherige Rendite ergibt sich aus erstem und letztem Stand und den Einzahlungen dazwischen
			(„davon eingezahlt“, sonst Rate und Einmalzahlungen laut Sparplan), auf 0,1 % gerundet. Tragt
			Entnahmen als negatives „davon eingezahlt“ ein, sonst zählen sie als Verlust. Sie braucht
			mindestens drei Monate Abstand zwischen erstem und letztem Stand.
		</li>
		<li>
			Die Monatsliste zeigt je Monat Stand, Veränderung zum Vormonat und Kommentar. Ist „davon
			eingezahlt“ eingetragen, steht die <strong>Wertänderung</strong> daneben (Veränderung ohne Einzahlung,
			z. B. Kursgewinn oder Zinsen). Ein Tipp öffnet den Monat zum Ändern oder Löschen, auch einen Monat
			ohne Stand.
		</li>
		<li>
			Unter <strong>Bearbeiten</strong> stehen Name, Beschreibung, Hauptkonto und Liquiditätsverlauf.
		</li>
		<li>
			Bei der Art <strong>Depot</strong> (ETF) tragt ihr unter Bearbeiten den
			<strong>Freistellungsauftrag</strong> je Jahr, die Teilfreistellung (Aktien-ETF 30 %) und die
			Kirchensteuer ein. Über dem Diagramm schaltet ihr dann zwischen <strong>mit Steuern</strong>
			(Standard) und <strong>ohne Steuern</strong> um.
		</li>
		<li>
			<strong>Mit Steuern</strong> rechnet die App je Kalenderjahr den Ertrag laut angenommener Rendite,
			nimmt davon die Teilfreistellung weg, zieht den Freistellungsauftrag ab und den Rest mit Abgeltungsteuer
			und Soli (26,375 %, mit Kirchensteuer etwas mehr) im Dezember vom Soll ab. Das ist vorsichtig gerechnet:
			Bei thesaurierenden ETFs fällt die Steuer in Wirklichkeit großteils erst beim Verkauf an (jährlich
			nur die Vorabpauschale). Verluste werden nicht vorgetragen. Der Schalter ändert nur Soll, Prognose
			und Ziel im Diagramm; Stand, Abweichung und Monatsliste bleiben ohne Steuern. Altersvorsorge wird
			in der Ansparphase nie versteuert.
		</li>
		<li>
			Depots mit Sparplan haben unter dem Diagramm einen <strong>Entnahmeplan</strong>: Wie viel
			lässt sich nach der Sparphase jeden Monat entnehmen? Er rechnet wie die
			<strong>Rente</strong>: Alle Beträge stehen in heutiger Kaufkraft, und die Entnahme steigt
			jedes Jahr mit den Preisen. <strong>Kein Verzehr</strong>: Ihr nehmt nur die Erträge über der
			Inflation. <strong>15 bis 30 Jahre</strong>: Danach ist das Geld aufgebraucht. Das Diagramm
			zeigt das Kapital je Variante, die Tabelle die monatliche Entnahme.
		</li>
		<li>
			<strong>Ohne Inflationsausgleich</strong> ist der höhere Betrag, den viele Entnahmerechner im Internet
			nennen: Er bleibt immer gleich und ist deshalb jedes Jahr weniger wert. Er dient nur zum Vergleich,
			vor Steuern.
		</li>
		<li>
			<strong>Annahmen:</strong> Bis zum Beginn wächst das Depot mit der Rendite des Sparplans,
			danach gilt die <strong>Rendite in der Rente</strong>. Sie steht wie die Inflation in den
			Einstellungen der Rente; solange dort nichts gespeichert ist, gelten 3 % Rendite und 2 %
			Inflation.
		</li>
		<li>
			Zählt das Depot in der Rente mit, steht dieser Betrag unter der Tabelle. Er weicht ab, wenn
			Beginn oder Dauer anders sind oder ein Notgroschen zurückbleibt; die Rechnung ist dieselbe. In
			der Rente laufen die Sparraten bis zum Rentenbeginn weiter, auch über einen Zielmonat hinaus.
		</li>
		<li>
			Die Entnahme beginnt, wenn die Sparphase endet: mit einem letzten Abschnitt des Sparplans
			<strong>ohne Rate</strong>, sonst im Monat nach dem <strong>Zielmonat</strong>, sonst nachdem
			das Soll den <strong>Zielbetrag</strong> erreicht, frühestens heute. Hat der Sparplan nichts davon,
			steht dort ein Hinweis. Entnommen wird am Monatsanfang.
		</li>
		<li>
			Über dem Entnahmeplan wählt ihr, von welchem Kapital er ausgeht: <strong>ab Stand</strong>
			(Standard, wie in der Rente) schreibt den neuesten Stand mit der angenommenen Rendite des Sparplans
			bis zum Ende der Sparphase fort, <strong>ab Stand, bisher</strong> mit der bisherigen Rendite,
			<strong>Prognose (Soll)</strong> nimmt das Soll laut Sparplan. Ohne Stand gibt es nur die Prognose.
			Das Kapital ist vor Steuern und deshalb höher als im Diagramm „mit Steuern“.
		</li>
		<li>
			<strong>Nach Steuern</strong> zieht bei jeder Entnahme die Abgeltungsteuer auf ihren
			Gewinnanteil ab (der Teil des Depots über dem eingezahlten Geld), nach Teilfreistellung und
			erst, wenn der Freistellungsauftrag des Jahres verbraucht ist – im Januar ist er wieder voll.
			Weil der Gewinnanteil mit den Jahren wächst, sinkt der Betrag mit der Zeit; die Tabelle zeigt
			den
			<strong>Durchschnitt</strong> über die Laufzeit und darunter das erste Jahr. In der Rente stehen
			die Abzüge für alle Einnahmen zusammen unter „Nach Abzügen“.
		</li>
		<li>
			Konten der Art <strong>Vermögenswirksame Leistungen</strong> zeigen die Laufzeit des Vertrags:
			sechs Jahre <strong>Sparphase</strong>, ein Jahr <strong>Ruhezeit</strong>, danach auszahlbar.
			Unter Bearbeiten tragt ihr den Monat der ersten Rate ein, wichtig bei einem Vertrag, der schon
			läuft; ohne Angabe zählt der Beginn des Sparplans. Bei vielen Verträgen endet die Sperrfrist
			schon am 31. Dezember: Dann bei „Auszahlbar ab“ den Januar danach eintragen. Für einen
			Folgevertrag legt ihr ein eigenes Konto an.
		</li>
		<li>
			Konten der Art <strong>Altersvorsorge</strong> haben zusätzlich die Zeile „Altersvorsorge“ mit Vertrag,
			Fördermodell und Zulagen je Beitragsjahr.
		</li>
	</ul>
{:else if key === 'staende'}
	<ul>
		<li>
			Einmal im Monat alle Stände auf einer Seite eintragen und einmal speichern. Die Konten stehen
			in denselben Gruppen wie auf der Seite „Konten“. Mit den Pfeilen wählt ihr einen anderen
			Monat, vorgewählt ist immer der laufende.
		</li>
		<li>
			<strong>Stichtag</strong> ist der Tag, an dem ihr die Stände abgelesen habt. Vorbelegt ist heute,
			in früheren Monaten der Monatsletzte. Er gilt für alle Beträge, die ihr neu eintragt oder ändert;
			die übrigen Konten behalten ihren Tag. Wurden Konten an verschiedenen Tagen abgelesen, speichert
			ihr sie nacheinander. Nur den Tag ändern könnt ihr auf der Seite des Monats. Soll, Diagramm und
			Liquiditätsverlauf rechnen mit diesem Tag.
		</li>
		<li>
			Je Konto und Monat gibt es <strong>einen Stand</strong>: Ein neuer Betrag im selben Monat
			ersetzt den bisherigen. Stände aus der Zeit vor den Stichtagen gelten für den Monatsletzten.
		</li>
		<li>
			Ein <strong>leeres Feld speichert nichts</strong>. Grau steht dort der Stand des Vormonats als
			Hilfe. Ein Kommentar oder „davon eingezahlt“ braucht auch einen Stand. Einen vorhandenen Stand
			löscht man auf der Seite des Monats (Tipp in der Monatsliste des Kontos), mit „Rückgängig“ –
			ein geleertes Feld löscht nichts.
		</li>
		<li>
			<strong>davon eingezahlt</strong> (bei Konten mit Sparplan) trennt Einzahlungen von Wertänderungen;
			es ist mit Rate und Einmalzahlungen des Sparplans vorbelegt. Der Kommentar hält fest, warum sich
			etwas geändert hat („Waschmaschine bezahlt“).
		</li>
		<li>
			Unter jedem Konto steht, wer den Stand zuletzt geändert hat. Ändert jemand anderes denselben
			Monat, während ihr tippt, bleibt eure Eingabe stehen und die Zeile sagt es. Beim Speichern
			speichert die App dann nichts: In den betroffenen Zeilen steht danach der neue Stand, eure
			Eingabe steht im Hinweis darunter.
		</li>
	</ul>
{:else if key === 'sparplan'}
	<p>
		Der Sparplan ist das Soll eines Kontos. Er besteht aus <strong>Abschnitten</strong>: Ändert sich
		die Rate, legt ihr ab dem Monat einen neuen Abschnitt an; die früheren bleiben.
	</p>
	<ul>
		<li>
			<strong>Startstand</strong> ist der Stand vor der ersten Rate des Abschnitts. Bleibt er bei einem
			späteren Abschnitt leer, läuft das Soll ohne Sprung weiter.
		</li>
		<li>
			<strong>Rechnung:</strong> Die Rate geht am Monatsanfang ein (vierteljährlich usw. ab dem
			Monat des Abschnitts; <strong>wie bisher</strong> behält die Monate des vorigen Abschnitts). Danach
			wächst der Stand einen Monat um die angenommene Rendite ÷ 12, auf den Cent gerundet. Das Soll gilt
			am Monatsletzten; bei einem Stand mitten im Monat zählt die Rate schon ganz und die Rendite nach
			Tagen anteilig. Bei 5 % p. a. und 400 € im Monat ab 12.000 € ergibt das nach 23 Monaten 22.878,65
			€.
		</li>
		<li>
			Die Rendite ist eine <strong>Annahme</strong> für Depots, keine Prognose. Eine negative Rendite
			ist möglich.
		</li>
		<li>
			Bei <strong>vermögenswirksamen Leistungen</strong> enden die Raten nach sechs Jahren von selbst,
			dafür braucht es keinen eigenen Abschnitt. In der Ruhezeit wächst das Soll nur noch um die angenommene
			Rendite. Ohne eigenes Ziel reicht die Prognose bis zum Monat vor der Auszahlung.
		</li>
		<li>
			Bei einem Konto mit <strong>Altersvorsorge</strong> kommen die Zulagen ins Soll, jeweils im April
			des Folgejahres (siehe Hilfe zur Altersvorsorge).
		</li>
		<li>
			<strong>Ziel:</strong> ein Zielmonat, ein Zielbetrag oder beides. Mit Zielmonat allein zeigen Kontoseite
			und Diagramm, wie viel laut Soll bis dahin zusammenkommt. Mit Betrag zeigt die Kontoseite, wann
			das Soll ihn erreicht bzw. wie viel im Zielmonat noch fehlt; ohne Monat rechnet sie bis zu 50 Jahre
			voraus („voraussichtlich 01/2028“).
		</li>
		<li>
			<strong>Einmalzahlungen</strong> gibt es bei Depots: ein Betrag in einem bestimmten Monat, zusätzlich
			zur Rate. Er geht am Monatsanfang ein und zählt in Soll, Prognose, Entnahmeplan und Rente mit. Zahlungen
			vor dem Beginn des Sparplans oder nach dem Ende der Sparphase ändern das Kapital im Entnahmeplan
			nicht. Beginnt ein späterer Abschnitt mit eigenem Startstand, müssen frühere Einmalzahlungen darin
			schon enthalten sein.
		</li>
		<li>
			Unter <strong>Wie oft</strong> lässt sich eine Einmalzahlung wiederholen: jährlich, halbjährlich
			oder vierteljährlich, z. B. der Bonus jedes Jahr im März. Ohne „Bis“ läuft sie ohne Ende weiter,
			auch wenn ein späterer Abschnitt keine Rate mehr hat. Ändert sich der Betrag, setzt bei der alten
			Zahlung ein „Bis“ und legt eine neue an.
		</li>
		<li>Löschen geht sofort; auf der Sparplan-Seite lässt es sich 8 Sekunden rückgängig machen.</li>
	</ul>
{:else if key === 'vorsorge'}
	<ul>
		<li>
			Je <strong>Beitragsjahr</strong>: Eigenbeitrag, die <strong>erwartete Zulage</strong>
			aufgeschlüsselt nach den Regeln des Fördermodells, die <strong>erhaltene Zulage</strong> und die
			Differenz. Oben steht das laufende Jahr, darunter die übrigen zum Aufklappen.
		</li>
		<li>
			Der Eigenbeitrag kommt aus dem <strong>Plan</strong>: alle Eingänge auf dieses Konto in den
			zwölf Monaten des Jahres, nach der Version, die im Monat gilt. Gibt es im Plan keine Eingänge,
			zählen die Raten aus dem <strong>Sparplan</strong> des Depots. Weicht er ab (Sonderzahlung, Pause),
			tragt ihn im Jahr von Hand ein.
		</li>
		<li>
			Die Zulage wird meist im Folgejahr gutgeschrieben („Zulage erwartet 2028“). Dann den Betrag
			laut Kontoauszug oder Anbieter als „erhalten“ eintragen.
		</li>
		<li>
			Das <strong>Soll</strong> des Depots (Kontoseite, Diagramm, Prognose) enthält die Zulage jedes Beitragsjahres
			im April des Folgejahres: die erhaltene, sonst die erwartete. Danach wird sie mit der angenommenen
			Rendite mitverzinst.
		</li>
		<li>
			Gelbe Hinweise: Mindesteigenbeitrag nicht erreicht, Eigenbeitrag über dem förderfähigen Betrag
			oder „mit … mehr wäre die volle Zulage möglich“.
		</li>
		<li>
			Bei der <strong>Frühstart-Rente</strong> steht statt der Zulage die staatliche Einzahlung je Jahr
			(aus dem Geburtsdatum des Kindes). Stände und Sparplan des Depots pflegt ihr wie bei jedem Konto.
		</li>
		<li>
			<strong>Rechenregeln:</strong> Jede Stufe und jede Kinderzulage wird kaufmännisch auf den Cent gerundet.
			Die Kinderzulage bekommt jedes Kind für sich (beim Altersvorsorgedepot 100 % des Eigenbeitrags,
			höchstens 300 €), der Eigenbeitrag wird nicht aufgeteilt. Der Einmalbonus gilt nur im ersten Beitragsjahr
			des Vertrags, wenn die Person zu Beginn des Jahres jünger als 25 ist.
		</li>
		<li>
			Die Beträge sind <strong>Schätzungen</strong> nach den eingetragenen Regeln, keine Steuer- oder
			Finanzberatung. Maßgeblich sind Anbieter, Zulagenstelle (ZfA) und Finanzamt. Steuervorteile rechnet
			die App nicht.
		</li>
	</ul>
{:else if key === 'vertrag'}
	<ul>
		<li>
			Das <strong>Fördermodell</strong> legt die Regeln fest (z. B. Altersvorsorgedepot ab 2027, Riester
			alt, Frühstart-Rente). Die Regeln selbst stehen unter Konten → Fördermodelle.
		</li>
		<li>
			<strong>Geburtsdatum</strong> der berechtigten Person: nur für den Einmalbonus unter 25 und für
			die Frühstart-Rente nötig (dort das Kind). Es steht nur hier im geschützten Bereich, nicht bei der
			Person.
		</li>
		<li>
			<strong>Kinder mit Kinderzulage:</strong> Person und Geburtsjahr, dazu optional das letzte Jahr
			mit Kindergeld. Ab 2028 gehört die Kinderzulage dem Elternteil, der das Kindergeld bekommt – ein
			Kind also nur bei einem Vertrag eintragen.
		</li>
		<li>
			<strong>Vertrag entfernen</strong> löscht Vertrag und Beitragsjahre mit Rückfrage; Konto, Stände
			und Sparplan bleiben.
		</li>
	</ul>
{:else if key === 'beitragsjahr'}
	<ul>
		<li>
			<strong>Eigenbeitrag</strong> leer lassen, dann gilt der Plan. Von Hand eintragen, wenn tatsächlich
			mehr oder weniger eingezahlt wurde.
		</li>
		<li>
			<strong>Mindesteigenbeitrag laut Anbieter</strong> (nur bei Riester alt): Er hängt vom Einkommen
			des Vorjahres ab; die App rechnet kein Einkommen. Den Wert aus der Bescheinigung des Anbieters eintragen,
			sonst rechnet die App ohne Kürzung.
		</li>
		<li>
			<strong>Erhaltene Zulage</strong> mit Datum nach der Gutschrift; daneben steht dann die
			Differenz zur erwarteten. <strong>Steuervorteil laut Bescheid</strong> ist nur zur Dokumentation.
		</li>
		<li>
			Alle Felder leer speichern löscht die Angaben des Jahres. Löschen unten geht sofort und lässt
			sich 8 Sekunden rückgängig machen.
		</li>
	</ul>
{:else if key === 'foerdermodelle'}
	<ul>
		<li>
			Ein Fördermodell beschreibt die Regeln einer Förderung in <strong>
				Fassungen ab Beitragsjahr
			</strong>. Ändert sich das Gesetz, legt ihr eine neue Fassung an; vergangene Jahre rechnen mit
			der alten weiter.
		</li>
		<li>
			<strong>Vorlagen</strong> bringen die Werte aus den Quellen mit (Stand der Recherche im Dezember
			2026). Bitte nach dem Übernehmen prüfen. Ein zweites Übernehmen ändert nichts an vorhandenen Werten.
		</li>
		<li>
			Die App rechnet nur mit den eingetragenen Werten. Sie ist <strong>
				keine Steuer-, Anlage- oder Finanzberatung
			</strong>.
		</li>
		<li>Zum Jahreswechsel lohnt ein Blick, ob sich Zulagen geändert haben.</li>
	</ul>
{:else if key === 'foerdermodell'}
	<ul>
		<li>
			Die Chips oben sind die <strong>Fassungen</strong>; eine Fassung gilt ab ihrem Jahr bis zum
			Vorjahr der nächsten. <strong>＋ Fassung</strong> legt eine neue als Kopie der neuesten an.
		</li>
		<li>
			Jede Fassung hat eine <strong>Quelle</strong> und ein Prüfdatum, damit jede Zahl nachvollziehbar
			bleibt.
		</li>
		<li>Ein Fördermodell lässt sich nur löschen, wenn kein Vertrag es nutzt.</li>
	</ul>
{:else if key === 'fassung'}
	<ul>
		<li>
			<strong>Grundzulage:</strong> Stufen „Anteil bis Eigenbeitrag“ gelten nacheinander – 50 % bis 360
			€ und 25 % bis 1.800 € heißt 25 % für den Teil von 360,01 € bis 1.800 €. Dazu oder statt dessen
			ein fester Betrag, und optional ein Höchstbetrag.
		</li>
		<li>
			<strong>Kinderzulage je Kind:</strong> Anteil am Eigenbeitrag oder fester Betrag (optional anders
			für Kinder, die vor einem Jahr geboren sind), höchstens je Kind.
		</li>
		<li>
			<strong>Mindesteigenbeitrag:</strong> fest oder ein Anteil am Vorjahreseinkommen abzüglich der Zulagen
			(mit Höchstbetrag und Sockel). Wird er nicht erreicht, gibt es keine Zulage oder – wenn angekreuzt
			– eine im Verhältnis gekürzte.
		</li>
		<li>
			<strong>Einmalbonus</strong> im ersten Beitragsjahr unter einem Alter,
			<strong>förderfähig höchstens</strong>: Eigenbeitrag darüber zählt nicht.
		</li>
		<li>
			<strong>Staatliche Einzahlung je Monat</strong> (Frühstart-Rente): Betrag, Altersfenster ab dem
			Monat des einen bis vor den Monat des anderen Geburtstags, ab welchem Jahrgang.
		</li>
		<li>
			Leere Felder heißen: diese Regel gibt es in der Fassung nicht. Prozent mit bis zu zwei
			Nachkommastellen.
		</li>
		<li>
			Löschen geht sofort; auf der Seite des Modells lässt es sich 8 Sekunden rückgängig machen.
		</li>
	</ul>
{:else if key === 'kredite'}
	<ul>
		<li>
			Oben steht die Restschuld aller Kredite. Je Kredit seht ihr die <strong>Restschuld</strong> nach
			der letzten gezahlten Rate, die Rate, das Ende der Zinsbindung und den Monat, in dem er laut Plan
			abbezahlt ist („schuldenfrei“). Ein Tipp öffnet den Tilgungsplan.
		</li>
		<li>
			Der Balken zeigt, wie viel vom Darlehen schon <strong>getilgt</strong> ist, mit Sondertilgungen.
			Nach einer Anschlussfinanzierung steht dort die neue Rate.
		</li>
		<li>
			Kredite sind keine Konten und keine Spalten im Plan. Rate und Sondertilgung bleiben Posten im
			Plan (Ausgabe vom zahlenden Konto) und können auf den Kredit <strong>verweisen</strong> (Feld „Kredit“
			im Posten). Weichen Plan und Kredit ab, steht das hier und auf der Kreditseite.
		</li>
	</ul>
{:else if key === 'kreditform'}
	<ul>
		<li>Die Eckdaten stehen im Darlehensvertrag bzw. im Tilgungsplan der Bank.</li>
		<li>
			<strong>Monatliche Rate als:</strong> entweder die Rate in Euro oder die
			<strong>anfängliche Tilgung</strong> in Prozent. Aus der Tilgung rechnet die App die Rate: (Sollzins
			+ Tilgung) × Darlehensbetrag ÷ 12, auf den Cent gerundet. Gespeichert wird die Rate.
		</li>
		<li>
			<strong>Sollzins</strong> mit bis zu drei Nachkommastellen (3,875).
			<strong>Erste Rate</strong> ist der Monat der ersten Rate; das Auszahlungsdatum ist nur zur Information.
		</li>
		<li>
			<strong>Zinsbindung bis</strong> ist der letzte Monat mit diesem Sollzins. Danach rechnet die App
			mit demselben Satz weiter, bis ihr unter „Anschlussfinanzierung“ einen Abschnitt anlegt.
		</li>
		<li>
			<strong>Sondertilgungsrecht</strong> ist der Anteil des Darlehensbetrags, den ihr je Kalenderjahr
			zusätzlich tilgen dürft. Jahre darüber sind im Tilgungsplan markiert.
		</li>
		<li>
			Löschen entfernt den Kredit mit Sondertilgungen, Bankständen und Abschnitten. Plan-Posten
			bleiben und verlieren nur den Verweis.
		</li>
	</ul>
{:else if key === 'kredit'}
	<ul>
		<li>
			Oben stehen die Kennzahlen: <strong>Restschuld</strong> nach der letzten gezahlten Rate,
			Restschuld am Ende der Zinsbindung, <strong>schuldenfrei</strong> (Monat der letzten Rate),
			Zinsen gesamt und die
			<strong>Zinsersparnis</strong> durch Sondertilgungen. Darunter jeweils der Wert ohne Sondertilgung.
		</li>
		<li>
			Der <strong>Tilgungsplan</strong> steht je Jahr mit Summen in vollen Euro; ein Tipp auf ein
			Jahr klappt die Monate (mit Cent) auf. Das laufende Jahr ist offen, markiert ist der Monat der
			letzten gezahlten Rate. <strong>mit / ohne Sondertilgung</strong>
			schaltet die ganze Tabelle um. „Bank ±0,00“ am Jahr vergleicht mit der eingetragenen Restschuld
			laut Bank (nur mit Sondertilgung, denn so rechnet auch die Bank). „über Recht“: mehr Sondertilgung
			als erlaubt.
		</li>
		<li>
			<strong>Rechenregeln</strong> (wie bei den meisten Banken, 30/360): Die Rate wird am Monatsende
			gezahlt. Zins des Monats = Restschuld × Sollzins ÷ 12, kaufmännisch auf den Cent gerundet; Tilgung
			= Rate − Zins. Die letzte Rate ist Restschuld + Zins. Sondertilgungen kommen nach der Rate des Monats
			und höchstens bis zur Restschuld. Beispiel: 320.000 € zu 3,800 % mit 1.546,67 € Rate – erste Rate
			Zins 1.013,33 €, Tilgung 533,34 €, Rest 319.466,66 €.
		</li>
		<li>
			Rechnet die Bank anders (z. B. tagesgenau), weicht der Plan um einige Cent ab; die Restschuld
			laut Bank zeigt das. Deckt die Rate die Zinsen nicht oder läuft der Kredit länger als 50
			Jahre, zeigt die Seite einen Fehler statt eines Plans.
		</li>
	</ul>
{:else if key === 'sondertilgungen'}
	<ul>
		<li>
			<strong>jeden Monat</strong> (wie der feste Posten im Plan) oder <strong>jährlich</strong> in
			einem Monat, jeweils ab und optional bis; <strong>einmalig</strong> in genau einem Monat.
		</li>
		<li>
			Eine Sondertilgung zählt nach der Rate des Monats. Ist sie größer als die Restschuld, wird sie
			gekürzt und der Kredit ist danach abbezahlt.
		</li>
		<li>
			<strong>Je Jahr</strong> steht der übliche Jahresbetrag in einer Zeile, unter „Abweichend“ nur Jahre,
			die davon abweichen; über dem Sondertilgungsrecht ist das Kalenderjahr markiert. Eine einmalige
			Sondertilgung muss zwischen erster und letzter Rate liegen. Verweist ein Plan-Posten als Sondertilgung
			auf den Kredit, vergleicht die App ihn mit den regelmäßigen Sondertilgungen des laufenden Monats.
			Eine jährliche zählt nur in ihrem Monat; im Plan gehört dazu ein Jahresposten mit demselben Monat
			unter „Fällig im“. Ohne diesen Monat vergleicht die App den Monatsschnitt (Jahresbetrag ÷ 12).
		</li>
		<li>Löschen geht sofort; auf der Liste lässt es sich 8 Sekunden rückgängig machen.</li>
	</ul>
{:else if key === 'kreditbank'}
	<ul>
		<li>
			Die <strong>Restschuld laut Bank</strong> vom Kontoauszug mit Tag eintragen. Daneben steht die berechnete
			Restschuld am selben Tag und die Abweichung.
		</li>
		<li>
			Die Rate eines Monats zählt erst am Monatsletzten: Ein Stand vom 31.12. enthält die
			Dezember-Rate, ein Stand vom 15.12. nicht. Bucht eure Bank früher im Monat ab, weicht ein
			Stand von einem Tag dazwischen um eine Monatstilgung ab – am besten den Stand zum Monatsende
			eintragen.
		</li>
		<li>Löschen geht sofort; auf der Liste lässt es sich 8 Sekunden rückgängig machen.</li>
	</ul>
{:else if key === 'abschnitte'}
	<ul>
		<li>
			Ändern sich Sollzins oder Rate (Anschlussfinanzierung nach der Zinsbindung), legt ihr ab dem
			Monat einen <strong>Abschnitt</strong> an. Der Tilgungsplan rechnet ab dort mit dem neuen Satz und
			der neuen Rate weiter, vorher bleibt alles gleich.
		</li>
		<li>Ein Abschnitt beginnt nach der ersten Rate; je Monat gibt es höchstens einen.</li>
		<li>Löschen geht sofort; auf der Liste lässt es sich 8 Sekunden rückgängig machen.</li>
	</ul>
{:else if key === 'rente'}
	<p>
		Reicht das Geld in der Rente? Die App vergleicht euren Bedarf aus dem Jahresplan mit Renten,
		Depots und Sparkonten.
	</p>
	<ul>
		<li>
			Oben steht, wie viel im Monat fehlt oder übrig bleibt, wenn alle in Rente sind, gerundet auf
			10 €. <strong>Heutige Kaufkraft</strong> heißt: Die Beträge lassen sich direkt mit euren heutigen
			Ausgaben vergleichen. „Euro von …“ zeigt dieselbe Rechnung in den höheren Preisen des Rentenjahres.
		</li>
		<li>
			<strong>Wie sicher ist das?</strong> Niemand kennt Renditen und Preise der nächsten Jahrzehnte.
			Deshalb rechnet die App dreimal: vorsichtig, mittel und optimistisch. Die große Zahl oben ist das
			mittlere Szenario. Die Annahmen lassen sich in den Einstellungen ändern.
		</li>
		<li>
			<strong>Was wäre, wenn …?</strong> Ein anderes Rentenalter oder mehr Sparen ausprobieren. Die ganze
			Seite rechnet dann damit, gespeichert wird nichts. Das zusätzlich Gesparte wächst ab nächstem Monat
			mit der „Rendite ohne Sparplan“; ob es ins Budget passt, prüft die App nicht. Beträge und Beginn
			von Betriebs- und privaten Renten passt sie nicht an die Versicherung an.
		</li>
		<li>
			<strong>Euer Vermögen:</strong> alle Konten, die für die Rente zählen, samt Altersvorsorge und Notgroschen.
			Die Fläche zeigt die Spanne zwischen vorsichtig und optimistisch; ein Tipp auf das Diagramm nennt
			die Beträge. Der Verlauf steht in heutiger Kaufkraft, in Euro des Jahres sind die Beträge höher.
			Bei „kein Verzehr“ sinkt die Kurve trotzdem, wenn die Rendite in der Rente unter der Inflation liegt.
		</li>
		<li>
			<strong>Zeitplan:</strong> Ein neuer Abschnitt beginnt, wenn jemand in Rente geht, eine Rente dazukommt
			oder ein Posten im Bedarf endet. Jede Zeile zeigt den Saldo ihres ersten Monats. Arbeitet eine Person
			noch, zählt ihr Nettogehalt aus den Einstellungen mit; laufende Sparraten sind abgezogen.
		</li>
		<li>
			Depots, Sparkonten und Altersvorsorge werden ab dem Monat ausgezahlt, in dem auch die letzte
			Person in Rente geht. Der Betrag steigt jedes Jahr mit der Inflation.
		</li>
		<li>
			Das Ergebnis ist eine <strong>grobe Schätzung</strong>. Inflation, Rendite und Gesetze kennt
			heute niemand für Jahrzehnte im Voraus; Steuern und Kassenbeiträge sind vereinfacht nach den
			heutigen Regeln gerechnet, Steuern auf Erträge während der Sparzeit fehlen. Schaut einmal im
			Jahr nach, ob die Richtung stimmt. Die App ersetzt keine Renten-, Steuer- oder Anlageberatung.
		</li>
	</ul>
{:else if key === 'renteeinstellungen'}
	<ul>
		<li>
			<strong>Rente mit:</strong> Die Rente beginnt im Monat nach dem Geburtstag. Wer vor der Regelaltersgrenze
			geht, bekommt 0,3 % Abschlag je Monat und sammelt weniger Beiträge; wer länger arbeitet, 0,5 % Zuschlag
			je Monat. Ob die gesetzliche Rente so früh möglich ist, prüft die App nicht (meist frühestens mit
			63 und 35 Versicherungsjahren, siehe Regelwerte). Eine Person ohne Geburtsdatum zählt nicht mit.
		</li>
		<li>
			<strong>Krankenversicherung:</strong> Bei „privat“ zählt der Beitrag nach Abzug des Zuschusses als
			eigener Posten im Bedarf und steigt mit einem eigenen Satz. Für gesetzlich Versicherte rechnet die
			App die Beiträge aus und zieht sie von den Einnahmen ab. Freiwillig Versicherte zahlen auch auf
			private Renten, Miete und Gewinne aus Depots.
		</li>
		<li>
			<strong>Steuererklärung:</strong> „Gemeinsam“ rechnet mit dem Splittingtarif, das gilt nur für Verheiratete
			und eingetragene Lebenspartner.
		</li>
		<li>
			<strong>Verzehr:</strong> Das Geld ist aufgebraucht, wenn die jüngste Person das gewählte
			Alter erreicht.
			<strong>Kein Verzehr:</strong> Ihr nehmt nur die Erträge über der Inflation. Bei 3 % Rendite und
			2 % Inflation ist das etwa 1 % im Jahr; dafür behält das Vermögen seine Kaufkraft, und die Entnahme
			steigt mit den Preisen. Der Notgroschen bleibt immer übrig, zuerst auf den Sparkonten.
		</li>
		<li>
			<strong>Altersvorsorgekonten</strong> haben eine eigene Einstellung. Welche Auszahlung euer Vertrag
			erlaubt, prüft die App nicht.
		</li>
		<li>
			<strong>Wohnen:</strong> Nur bei „mit laufendem Kredit“ zählen Kreditraten, die in die Rente reichen,
			zum Bedarf. Bei Miete steigt die Miete mit einem eigenen Satz.
		</li>
		<li>
			Bis zur Rente wächst jedes Konto mit der Rendite aus seinem Sparplan. <strong>
				Rendite ohne Sparplan
			</strong>
			gilt nur für Depots und Altersvorsorge ohne Sparplan. Ab der Rente gilt für alles die Rendite in
			der Rente.
		</li>
		<li>
			<strong>Vorsichtig, mittel, optimistisch:</strong> Die Vorschläge könnt ihr überschreiben; ein leeres
			Feld übernimmt wieder den Vorschlag. Liegt die „Rendite ohne Sparplan“ vorsichtig 2 Punkte unter
			„mittel“, rechnen auch Depots und Altersvorsorge mit Sparplan 2 Punkte unter ihrer Rendite. Zinsen
			auf Sparkonten bleiben gleich. Vorsichtig heißt nicht schlimmster Fall.
		</li>
	</ul>
{:else if key === 'rentefrueher'}
	<ul>
		<li>
			Jede Zeile rechnet alles neu: Abschlag, fehlende Beitragsjahre, kürzere Sparzeit und ein
			Vermögen, das länger reichen muss. Der Saldo gilt für die Zeit, in der alle in Rente sind.
		</li>
		<li>
			Bei <strong>„nur …“</strong> geht nur diese Person früher, die andere bleibt beim Plan. Beträge
			und Beginn von Betriebs- und privaten Renten passt die App nicht an die Versicherung an.
		</li>
		<li>
			Ob ihr die 35 Versicherungsjahre habt, prüft die App nicht. Sonderregeln, etwa nach 45
			Beitragsjahren oder bei Schwerbehinderung, kennt sie nicht.
		</li>
		<li>
			<strong>Früher aufhören, Rente erst später:</strong> In der Zeit dazwischen gibt es weder Gehalt
			noch gesetzliche Rente. Was fehlt, kommt zuerst von Sparkonten, dann aus Depots; Notgroschen und
			Altersvorsorge bleiben unberührt. Bleibt in einzelnen Monaten Geld übrig, zählt es nicht mit. Danach
			zeigt die App, wie es mit dem Rest weitergeht. Steuern auf Verkäufe aus dem Depot in dieser Zeit
			fehlen in der Rechnung.
		</li>
		<li>
			<strong>Krankenversicherung selbst gezahlt:</strong> Gerechnet ist der Mindestbeitrag für freiwillig
			gesetzlich Versicherte, bei privat Versicherten der Beitrag ohne Zuschuss. Mit Mieteinnahmen oder
			Kapitalerträgen kostet es mehr; wer in die Familienversicherung kann, zahlt nichts.
		</li>
	</ul>
{:else if key === 'renteabzuege'}
	<ul>
		<li>
			Die Seite zeigt den ersten Monat, in dem alle in Rente sind, im mittleren Szenario und in
			heutiger Kaufkraft.
		</li>
		<li>
			<strong>Gesetzliche Rente:</strong> Die Hälfte der Krankenversicherung trägt die Rentenversicherung,
			die Pflegeversicherung zahlt ihr allein. Je später die Rente beginnt, desto mehr davon ist steuerpflichtig,
			ab 2058 alles.
		</li>
		<li>
			<strong>Betriebsrente:</strong> Auf den Teil über dem Freibetrag zahlen Pflichtversicherte den ganzen
			Beitrag zur Krankenversicherung. Den Freibetrag gibt es nicht für freiwillig Versicherte.
		</li>
		<li>
			<strong>Depots:</strong> Steuern fallen nur auf Gewinne an. Wie viel Gewinn in einer Entnahme steckt,
			schätzt die App aus dem Sparplan. Ohne Sparplan gilt der heutige Stand als eingezahlt, die Steuer
			ist dann eher zu niedrig.
		</li>
		<li>
			<strong>Einkommensteuer:</strong> Sie wird für alle Einnahmen zusammen gerechnet und dann verteilt.
			Freibeträge und Grenzen steigen in der Rechnung mit der Inflation. Arbeitet eine Person noch, schätzt
			die App ihr Einkommen aus dem Nettogehalt.
		</li>
		<li>
			Nicht dabei sind Kirchensteuer, Altersentlastungsbetrag und Sonderfälle. Die Rechnung nimmt
			an, dass ihr Kinder habt (kein Zuschlag in der Pflegeversicherung). Sie ersetzt keine
			Steuerberatung.
		</li>
	</ul>
{:else if key === 'renteregeln'}
	<ul>
		<li>
			Beiträge, Freibeträge und Steuersätze ändern sich fast jedes Jahr. Die App bringt Werte mit;
			gerechnet wird mit der Fassung, die im laufenden Jahr gilt, auch für die ferne Zukunft.
		</li>
		<li>
			<strong>Einmal im Jahr prüfen:</strong> Quelle öffnen, vergleichen und „Heute geprüft“
			antippen oder die Werte bearbeiten. <strong>＋ Fassung</strong> legt das nächste Jahr als Kopie
			an.
		</li>
		<li>
			Eigene Werte ersetzen die mitgelieferten desselben Jahres. Löschen stellt die mitgelieferten
			wieder her und lässt sich 8 Sekunden rückgängig machen.
		</li>
		<li>
			<strong>Zusatzbeitrag:</strong> Vorbelegt ist der Durchschnitt aller Kassen. Genauer wird es mit
			dem Satz eurer Kasse.
		</li>
		<li>
			<strong>Entwurf der Rentenreform:</strong> Der Schalter rechnet überall mit dem Entwurf, bis ihr
			ihn wieder ausschaltet. Wie stark die Altersgrenze steigt, ist eine Schätzung; Ausnahmen beim Vertrauensschutz
			fehlen. Beschlossen ist noch nichts.
		</li>
	</ul>
{:else if key === 'rentebedarf'}
	<ul>
		<li>
			Grundlage ist die Version des Plans, die jetzt gilt. Bei der ersten Einrichtung ordnet die App
			jeden Posten zu: Sparraten, Umbuchungen, Kredite, die vorher enden, und Kosten der Kategorie
			„Kinder“ entfallen, der Rest bleibt.
		</li>
		<li>
			Ein Tipp auf einen Posten öffnet die Zuordnung: <strong>bleibt</strong>,
			<strong>entfällt</strong>, ein anderer Betrag oder wieder der Vorschlag der App.
		</li>
		<li>
			Kommt später ein Posten in den Plan, steht er gelb unter „noch nicht zugeordnet“ und zählt
			erst mit, wenn ihr ihn zuordnet. Die Zuordnung hängt am Namen und gilt auch in neuen Versionen
			des Plans.
		</li>
		<li>
			Unter <strong>Kommt dazu</strong> stehen Kosten, die es im Plan nicht gibt, z. B. mehr Reisen oder
			Gesundheit. Instandhaltung, Miete und private Krankenversicherung kommen aus den Einstellungen.
		</li>
	</ul>
{:else if key === 'renteeinnahmen'}
	<ul>
		<li>
			Alle Beträge im Monat vor Abzügen und in heutiger Kaufkraft. Eine Betriebsrente von 420 € ab
			2049 ist deshalb hier weniger wert.
		</li>
		<li>
			<strong>Konten:</strong> Stand, Sparrate, Rendite und Zulagen kommen aus den Konten. Das Häkchen
			links bestimmt, ob ein Konto für die Rente zählt; Konten der Kinder zählen von sich aus nicht.
		</li>
		<li>
			Neben jedem Konto steht die monatliche Entnahme. Sie steigt jedes Jahr mit den Preisen und
			zählt im Ergebnis. <strong>Ohne Inflationsausgleich</strong> ist der höhere Betrag, den viele Entnahmerechner
			im Internet nennen: Er bleibt immer gleich und ist deshalb jedes Jahr weniger wert. Er dient nur
			zum Vergleich, vor Steuern. Der Entnahmeplan auf der Seite eines Depots rechnet genauso.
		</li>
		<li>
			<strong>Nach Abzügen</strong> öffnet Steuern, Kranken- und Pflegeversicherung je Einnahme.
		</li>
	</ul>
{:else if key === 'renteeinnahme'}
	<ul>
		<li>
			<strong>Gesetzliche Rente:</strong> Die Renteninformation kommt einmal im Jahr per Post. Ihr braucht
			das Datum und zwei Beträge aus dem Kasten: die bislang erreichte Anwartschaft und die Rente bei
			weiteren Beiträgen wie in den letzten fünf Jahren. Die Beträge mit Rentenanpassung nicht nehmen.
		</li>
		<li>
			<strong>Betriebsrente und private Rente:</strong> den garantierten oder vorsichtig geschätzten Betrag
			aus der Standmitteilung eintragen. Solche Beträge gelten fast immer in Euro des Jahres, in dem die
			Zahlung beginnt.
		</li>
		<li>
			Eine <strong>einmalige</strong> Auszahlung geht ins Vermögen und wird mit ihm nach und nach ausgezahlt.
			Bitte den Betrag nach Steuern und Kassenbeiträgen eintragen, die App zieht davon nichts ab.
		</li>
		<li>
			<strong>Besteuerung:</strong> Betriebsrenten und Riester sind voll steuerpflichtig, private Rentenversicherungen
			ohne Förderung nur mit einem kleinen Ertragsanteil, eine Basisrente (Rürup) wie die gesetzliche
			Rente. Im Zweifel steht es in der Standmitteilung.
		</li>
		<li>Löschen geht sofort; auf der Liste lässt es sich 8 Sekunden rückgängig machen.</li>
	</ul>
{:else if key === 'kategorien'}
	<ul>
		<li>
			Kategorien sind die Blöcke des Plans. Jede gehört zu einer Stufe der Kaskade: Einnahmen,
			Laufende Kosten, Sparen oder Sonstige Ausgaben.
		</li>
		<li>Die Reihenfolge hier ist die Reihenfolge der Blöcke; zum Ändern am Griff ziehen.</li>
		<li>
			Zum Ändern eine Kategorie antippen: Häkchen oder Enter speichert, ✕ oder Esc bricht ab. Der
			Mülleimer erscheint dort nur, wenn sie keine Posten hat.
		</li>
	</ul>
{:else if key === 'export'}
	<ul>
		<li>
			<strong>Als Excel herunterladen</strong> erzeugt eine Datei mit allen Versionen im Aufbau der bisherigen
			Tabelle, den Monatsständen mit Kommentaren, Soll und Abweichung, den Sparplänen und je Kredit Eckdaten,
			Sondertilgungen und Tilgungsplan sowie den Fördermodellen und Zulagen je Beitragsjahr der Altersvorsorge
			und der Rentenrechnung, nur mit Werten (keine Formeln). Sie wird nicht auf dem Server gespeichert.
		</li>
		<li>
			Das Blatt <strong>Verträge und Vollmachten</strong> ist für Hinterbliebene gedacht: alle Posten
			mit Anbieter oder Vertragsnummer aus der geltenden und den künftigen Versionen, darunter die aktiven
			Konten mit Bank und Vollmacht.
		</li>
		<li>Die Datei landet im Download-Ordner des Geräts – dort gut aufbewahren oder löschen.</li>
		<li>
			Tipp: einmal im Jahr einen Export offline aufbewahren. Er ersetzt aber nicht das Backup.
		</li>
		<li>Jeder Export steht im Protokoll.</li>
	</ul>
{:else if key === 'protokoll'}
	<p>
		Wer wann etwas angelegt, geändert, gelöscht, exportiert oder entsperrt hat – ohne Beträge, damit
		das Protokoll selbst keine Finanzdaten verrät.
	</p>
{/if}

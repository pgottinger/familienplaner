<script lang="ts">
	let { key }: { key: string } = $props();
</script>

{#if key === 'uebersicht'}
	<p>
		Die Finanzen der Familie an einem Ort: der Monatsplan wie bisher in der Excel-Tabelle, mit
		Kaskade, Konten als Spalten und Liquiditätsverlauf. Sparkonten, Kredite und Altersvorsorge
		folgen in den nächsten Ausbaustufen.
	</p>
	<ul>
		<li>
			Oben stehen die Stufen der Kaskade der Version, die jetzt gilt. Gelbe Zeilen sind Hinweise:
			ein Konto geht im Monat nicht auf, das Hauptkonto fällt im Verlauf unter den Puffer oder ein
			Posten hat ein unsicheres Ende. Ein Tipp führt zur passenden Ansicht.
		</li>
		<li>
			<strong>Nur für Eltern:</strong> Kinder sehen weder den Menüpunkt noch die Seiten. Am Familiengerät
			ist der Bereich immer gesperrt, auch nach „Wer bist du?“ und wenn man sich dort persönlich anmeldet.
			Wer Eltern und wer Kind ist, legt ein Admin unter Einstellungen → Personen fest.
		</li>
		<li>
			Beim Öffnen fragt die App deine PIN. Die Freigabe gilt in dieser Anmeldung, bis der Bereich 30
			Minuten lang nicht genutzt wurde. <strong>Finanzen sperren</strong> unten beendet sie sofort, z.
			B. bevor jemand anderes das Handy nimmt.
		</li>
		<li>
			Unter <strong>Kategorien</strong> legt ihr die Blöcke des Plans und ihre Stufe in der Kaskade
			fest, unter <strong>Protokoll</strong> steht, wer wann etwas geändert oder exportiert hat.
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
			<strong>Kaskade:</strong> Aus Sicht der Hauptkonten der Version: Einnahmen, abzüglich der
			Kategorie „Laufende Kosten“ (Daueraufträge auf die Kostenkonten), abzüglich „Sparen“,
			abzüglich aller übrigen Posten, die direkt von einem Hauptkonto abgehen =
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
			<strong>Tabelle</strong> (ab Tablet): wie die Excel-Tabelle, jedes Konto eine Spalte. Die
			Zeile
			<strong>Gesamt</strong> ist die Veränderung je Konto im Monat; ein Kostenkonto sollte knapp über
			null liegen. Ein Tipp auf den Namen eines Blocks klappt ihn zu und zeigt nur seine Summen.
		</li>
		<li>
			<strong>Konten:</strong> Eingang, Ausgang und Saldo je Konto, darunter die Umbuchungen zwischen
			den Konten.
		</li>
		<li>
			<strong>Verlauf:</strong> Der Stand des Kontos vom Gehaltstag bis zum Vortag des nächsten Gehalts;
			die Daten des Zyklus stehen oben (z. B. 28.11.–27.12.). Liegt der Gehaltstag nach dem 15., beginnt
			der Zyklus im Vormonat (Gehalt am 28. November gehört zum Dezember), sonst im Monat selbst. Am selben
			Tag zählen erst die Eingänge, dann die Abgänge. Posten ohne Buchungstag stehen als „ohne Tag“ am
			Ende. Tage unter dem Puffer sind gelb.
		</li>
		<li>
			Ein Buchungstag, den es im Monat nicht gibt (31. im November, 30. im Februar), fällt auf den
			Monatsletzten. Fällt er dadurch vor den Gehaltstag, zählt er am letzten Tag des Zyklus.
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
			Ein Tipp auf einen Posten öffnet ihn. <strong>＋ Posten</strong> legt einen neuen in der gezeigten
			Version an.
		</li>
		<li>
			<strong>Für alle Versionen gelten:</strong> die Stufe einer Kategorie in der Kaskade sowie Gehaltstag,
			Startstand und Puffer eines Kontos. Ändert man sie, rechnen auch alte Versionen neu. Welche Konten
			Hauptkonten der Kaskade sind, gehört dagegen zur Version.
		</li>
	</ul>
{:else if key === 'posten'}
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
			Der <strong>Buchungstag</strong> bestimmt, wann der Posten im Verlauf abgeht; 31 heißt Monatsletzter.
		</li>
		<li>
			<strong>Gültig ab / bis</strong> begrenzt den Posten auf Monate.
			<strong>Ende unsicher</strong> lässt ihn weiter zählen, aber die Übersicht erinnert daran.
		</li>
		<li>
			Art, Kategorie und Konto des zuletzt angelegten oder geänderten Postens sind vorbelegt.
			<strong>Anlegen und nächster</strong> speichert und öffnet gleich das nächste leere Formular.
		</li>
		<li>
			<strong>Posten löschen</strong> geht sofort; im Plan lässt es sich 8 Sekunden lang rückgängig machen.
		</li>
	</ul>
{:else if key === 'versionen'}
	<p>
		Für jedes Jahr gibt es eine Version des Plans. Eine Version gilt ab ihrem Monat bis zum Vormonat
		der nächsten; so geht auch „ab Juli mehr Gehalt“.
	</p>
	<ul>
		<li>
			<strong>Neue Version</strong> kopiert eine bestehende mit allen Posten; danach ändert man nur, was
			neu ist.
		</li>
		<li>
			Sobald eine neuere Version gilt, ist die alte <strong>gesperrt</strong> und lässt sich nur
			noch ansehen.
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
			Der Vergleich zeigt neue, entfallene und geänderte Posten und die ganze Kaskade vorher und
			nachher, bei mehreren Hauptkonten auch „frei“ je Hauptkonto.
		</li>
	</ul>
{:else if key === 'konten'}
	<ul>
		<li>
			Jedes Konto ist eine Spalte des Plans. Die Reihenfolge hier ist die Reihenfolge der Spalten;
			zum Ändern am Griff ziehen.
		</li>
		<li>
			<strong>Hauptkonten</strong> sind die Konten mit Gehaltseingang, es dürfen mehrere sein (zwei Gehaltskonten).
			Die Kaskade fasst sie zusammen. Ein neues Hauptkonto zeigt zunächst den Liquiditätsverlauf; dafür
			trägt man Gehaltstag, Startstand und Puffer ein – sie gelten für alle Versionen. Mindestens ein
			Konto bleibt Hauptkonto.
		</li>
		<li>Keine IBAN, Kontonummern oder Zugangsdaten eintragen – Name und Bank genügen.</li>
		<li>
			Konten mit Buchungen lassen sich nur <strong>archivieren</strong>: Sie bleiben in alten
			Versionen sichtbar, neue Posten buchen nicht mehr darauf. Ein Hauptkonto verliert dabei das
			Kennzeichen; das letzte Hauptkonto lässt sich nicht archivieren.
		</li>
	</ul>
{:else if key === 'kategorien'}
	<ul>
		<li>
			Kategorien sind die Blöcke des Plans. Jede gehört zu einer Stufe der Kaskade: Einnahmen,
			Laufende Kosten, Sparen oder Sonstige Ausgaben.
		</li>
		<li>Die Reihenfolge hier ist die Reihenfolge der Blöcke; zum Ändern am Griff ziehen.</li>
		<li>Nur Kategorien ohne Posten lassen sich löschen.</li>
	</ul>
{:else if key === 'export'}
	<ul>
		<li>
			<strong>Als Excel herunterladen</strong> erzeugt eine Datei mit allen Versionen im Aufbau der bisherigen
			Tabelle, nur mit Werten (keine Formeln). Sie wird nicht auf dem Server gespeichert.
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

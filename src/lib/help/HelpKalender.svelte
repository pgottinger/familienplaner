<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';

	let { key }: { key: string } = $props();
</script>

{#if key === 'termin'}
	<p>Hier legst du einen Termin an oder änderst ihn. Gespeichert wird direkt in Google Kalender.</p>
	<h3>Felder</h3>
	<ul>
		<li>
			<strong>Für wen?</strong> – die beteiligten Personen. Ohne Auswahl gilt der Termin für die ganze
			Familie.
		</li>
		<li>
			<strong>Ganztägig</strong> – dann zählen nur die Tage, Uhrzeiten werden ignoriert.
		</li>
		<li>
			<strong>Wiederholung</strong> – z. B. wöchentlich; darunter legst du fest, wann die Serie endet.
		</li>
		<li>Ort und Beschreibung sind optional.</li>
	</ul>
	<h3>Serien</h3>
	<ul>
		<li>
			Gehört ein Termin zu einer Serie, wählst du in der Terminansicht, ob du nur diesen Termin oder
			die ganze Serie bearbeitest.
		</li>
		<li>Beim Löschen fragt die App ebenso: nur dieser Termin oder alle.</li>
	</ul>
	<p>Zurück zum Kalender ohne Speichern geht es über den Link oben.</p>
{:else}
	<p>
		Der Kalender zeigt die Termine aus dem Google-Familienkalender. Änderungen hier landen sofort
		auch in Google Kalender und umgekehrt.
	</p>
	<h3>Ansichten</h3>
	<ul>
		<li>
			<strong>Plan</strong>
			<Icon name="grid" class="inline size-4" /> – der Monat als Tabelle mit einer Spalte pro Person,
			einer für die ganze Familie und dem Essensplan.
		</li>
		<li><strong>Monat</strong> – das klassische Monatsblatt.</li>
		<li><strong>Liste</strong> – alle Termine des Monats Tag für Tag.</li>
	</ul>
	<p>
		Mit den Pfeilen blätterst du durch die Monate, <strong>Heute</strong> springt zurück. Der
		Kreispfeil <Icon name="refresh" class="inline size-4" /> gleicht sofort mit Google Kalender ab; sonst
		geschieht das regelmäßig von selbst. Diese Knöpfe bleiben beim Scrollen oben stehen. Wochenenden und
		Feiertage sind grau hinterlegt.
	</p>
	<p>
		<strong>Schulferien</strong> (Baden-Württemberg) erkennst du an einem gelben Streifen: im Plan links
		am Datum, im Monat unten am Tag. Am ersten Ferientag steht „Ferien“ bzw. der Name, in der Liste auch
		der Zeitraum. Bewegliche Ferientage legt jede Schule selbst fest; sie stehen nicht im Kalender.
	</p>
	<h3>Termine anlegen und ändern</h3>
	<ul>
		<li>
			<strong>Anlegen:</strong> im Plan die Zelle eines Tages (bei der passenden Person) antippen,
			in der Monatsansicht den Tag, in der Liste oben <strong>Neuer Termin</strong> (am Handy das
			Plus <Icon name="plus" class="inline size-4" />). Fotos kannst du gleich beim Anlegen
			mitgeben; bei einer Serie hängen sie am ersten Termin.
		</li>
		<li>
			<strong>Ändern oder löschen:</strong> Termin antippen – es öffnen sich die Details mit
			<strong>Bearbeiten</strong> und <strong>Löschen</strong>. Dort hängst du unter der Büroklammer <Icon
				name="paperclip"
				class="inline size-4"
			/> auch Fotos an, z. B. eine Einladung.
		</li>
	</ul>
	<h3>Fotos</h3>
	<ul>
		<li>
			<strong>Kamera</strong>
			<Icon name="camera" class="inline size-4" /> nimmt direkt ein Foto mit dem Handy oder Tablet auf
			(nur dort zu sehen), <strong>Hochladen</strong>
			<Icon name="image" class="inline size-4" /> wählt vorhandene Fotos aus. Die App verkleinert das
			Bild vor dem Hochladen; höchstens 10 Fotos je Termin.
		</li>
		<li>
			Ein Vorschaubild antippen zeigt das Foto groß. Wischen blättert, der Pfeil oben rechts öffnet
			das Original (zum Vergrößern).
		</li>
		<li>
			Fotos werden standardmäßig 30 Tage nach dem Ende des Termins automatisch gelöscht (ändern kann
			das ein Admin unter Einstellungen → Anhänge). Wann genau, steht unter dem großen Foto.
		</li>
		<li>
			<strong>Behalten</strong>
			<Icon name="pin" class="inline size-4" /> verhindert das automatische Löschen; das Pin-Symbol zeigt
			es am Vorschaubild.
		</li>
		<li>
			<strong>Löschen</strong> entfernt das Foto sofort; kurz erscheint <strong>Rückgängig</strong>.
		</li>
		<li>Fotos liegen nur in der App, nicht in Google Kalender.</li>
	</ul>
	<p>
		Fotos hängen am einzelnen Termin, bei Serien also nur an diesem einen Tag. Wird der Termin in
		Google Kalender gelöscht oder abgesagt, bleiben seine Fotos noch 7 Tage.
	</p>
	<h3>Termine in Google Kalender</h3>
	<p>Wer direkt in Google Kalender einträgt, ordnet Termine so Personen zu:</p>
	<ul>
		<li>
			Mit einem <strong>Präfix im Titel</strong> aus Kürzeln oder Namen: „A: Zahnarzt“, „A+B: Elternabend“,
			„Anna, Ben: Kino“ oder „[A+B] Kino“.
		</li>
		<li>
			Ohne Präfix über die Einladung: Ist eine Person mit ihrer Google-E-Mail (Einstellungen →
			Personen) als Gast eingeladen, steht der Termin bei ihr.
		</li>
		<li>Sonst steht der Termin bei <strong>Familie</strong>.</li>
	</ul>
	<p>Ganz unten steht, wann zuletzt abgeglichen wurde.</p>
{/if}

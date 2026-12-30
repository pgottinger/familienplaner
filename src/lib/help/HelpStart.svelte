<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';

	let { key }: { key: string } = $props();
</script>

{#if key === 'kiosk'}
	<p>
		Dieses Tablet ist ein <strong>Familiengerät</strong>: Niemand ist angemeldet, alle sehen auf
		einen Blick, was heute ansteht – Termine, Schule, Aufgaben, Todos, Essen und Einkauf.
	</p>
	<p>
		<strong>Schule heute</strong> zeigt für jedes Kind mit Stundenplan, wann es aus ist und was es
		mitnehmen muss. Ab 15 Uhr steht dort schon der nächste Schultag (<strong>Schule morgen</strong>,
		freitags der Montag). Ein Tipp auf ein Kind öffnet seinen Stundenplan.
	</p>
	<h3>Abhaken und Übernehmen</h3>
	<ul>
		<li>
			Beim Abhaken von Todos und Aufgaben, beim Übernehmen einer Aufgabe, beim Abschließen eines
			Einkaufs und beim Bewerten eines Gerichts fragt die App <strong>„Wer bist du?“</strong>. Tippe
			auf dein Bild – dann zählt es für dich (auch in der Familienwertung).
		</li>
		<li>
			Alles andere – etwa Artikel auf die Einkaufsliste setzen, Termine oder Todos eintragen, den
			Essensplan ändern – geht ohne Nachfrage.
		</li>
		<li>
			Die Auswahl gilt nur für diese eine Änderung. So steht nach dem Weggehen niemand Falsches am
			Gerät.
		</li>
		<li>
			Erledigte Aufgaben stehen zugeklappt unter <strong>Erledigt</strong>. Ein Tipp darauf zeigt,
			wer welche Aufgabe wann erledigt hat.
		</li>
		<li>
			Wieder öffnen kann am Familiengerät nur, wer es selbst erledigt hat. Eltern können fremde
			Erledigungen zurücknehmen, wenn sie persönlich angemeldet sind.
		</li>
	</ul>
	<h3>Menü</h3>
	<ul>
		<li>Die Bereiche erreichst du über die Symbole am unteren Rand.</li>
		<li>
			Das Tablet-Symbol <Icon name="tablet" class="inline size-4" /> rechts öffnet das Gerätemenü: Darstellung
			(Hell, Dunkel, System), <strong>Persönlich anmelden</strong> und
			<strong>Gerät abmelden</strong>.
		</li>
		<li>
			<strong>Gerät abmelden</strong> geht nur mit der PIN von Eltern mit Admin-Recht: Person antippen,
			PIN eingeben. Falsche PINs zählen wie bei der Anmeldung – nach 5 Fehlversuchen ist die Person 15
			Minuten gesperrt. Danach ist das Tablet kein Familiengerät mehr und zeigt die Anmeldung; neu einrichten
			lässt es sich unter Einstellungen → Familiengeräte.
		</li>
		<li>
			Wer sich persönlich anmeldet, wird nach 15 Minuten ohne Bedienung automatisch abgemeldet,
			spätestens nach einer Stunde. Danach zeigt das Gerät wieder die Familienansicht.
		</li>
		<li>Einstellungen und Personenverwaltung sind am Familiengerät gesperrt.</li>
	</ul>
{:else}
	<p>Die Startseite zeigt dir, was heute und in den nächsten Tagen für dich ansteht.</p>
	<h3>Abschnitte</h3>
	<ul>
		<li><strong>Meine Termine</strong> – deine Termine und die der ganzen Familie.</li>
		<li>
			<strong>Schule heute</strong> – für jedes Kind mit Stundenplan, wann es aus ist, was sich
			geändert hat und was es mitnehmen muss. Ab 15 Uhr zeigt die Karte schon den nächsten Schultag
			(<strong>Schule morgen</strong>, freitags den Montag). Bist du selbst ein Kind, siehst du nur
			deinen Tag mit deinen Fächern. Die Karte stimmt auch ohne Verbindung.
		</li>
		<li><strong>Meine Todos</strong> – was dir zugewiesen und bald fällig ist.</li>
		<li>
			<strong>Meine Aufgaben</strong> – Wochenaufgaben, bei denen du gerade dran bist. Mit dem Kreis hakst
			du sie direkt hier ab.
		</li>
		<li><strong>Essen</strong> – was heute und morgen auf dem Plan steht.</li>
		<li>
			<strong>Einkauf</strong> – Einkaufslisten mit offenen Artikeln und ihre Vorschläge; leere Listen
			findest du unter „Alle Listen“.
		</li>
	</ul>
	<p>Der Link rechts neben jeder Überschrift führt zum ganzen Bereich.</p>
	<h3>Navigation</h3>
	<ul>
		<li>
			Am Handy öffnet <Icon name="menu" class="inline size-4" /> oben links das Menü mit allen Bereichen,
			deinem Konto und <strong>Abmelden</strong>. Ein Tipp daneben schließt es wieder.
		</li>
		<li>
			Auf größeren Bildschirmen steht das Menü links. <strong>Menü einklappen</strong>
			<Icon name="sidebarClose" class="inline size-4" /> ganz unten lässt nur die Symbole stehen und macht
			Platz für den Inhalt; <Icon name="sidebarOpen" class="inline size-4" /> klappt es wieder aus. Das
			Gerät merkt sich deine Wahl.
		</li>
		<li>
			<strong>Einstellungen</strong> (Personen, Familiengeräte, Google Kalender) sehen nur Admins im Menü.
		</li>
		<li>
			Dein Bild oben rechts öffnet das Menü mit <strong>Mein Konto</strong> (Darstellung, PIN) und
			<strong>Abmelden</strong>. Das Fragezeichen <Icon name="help" class="inline size-4" /> daneben zeigt
			zu jeder Seite diese Hilfe.
		</li>
	</ul>
	<h3>Demo-Modus</h3>
	<p>
		Eltern können die App mit einer erfundenen Familie zeigen oder ausprobieren:
		<strong>Demo-Modus</strong>
		<Icon name="demo" class="inline size-4" /> steht im Menü unten und im Menü an deinem Bild, nicht am
		Familiengerät.
	</p>
	<ul>
		<li>
			Du bist dann als <strong>Anna</strong> unterwegs, mit allen Bereichen samt Finanzen und Kalender.
			Alles lässt sich anlegen, ändern und löschen – deine echten Daten und Google Kalender bleiben unberührt.
		</li>
		<li>
			Der Streifen <strong>„Demo – erfundene Daten“</strong> steht auf jeder Seite.
			<strong>Neu aufsetzen</strong> stellt die Beispieldaten wieder her,
			<strong>Beenden</strong> verwirft sie und führt zurück in deine App; du bleibst angemeldet. Die
			echten Finanzen sind danach gesperrt.
		</li>
		<li>
			Mehrere Geräte mit offener Demo sehen dieselben Beispieldaten. Nach 4 Stunden ohne Nutzung
			oder einem Neustart der App endet die Demo von selbst.
		</li>
		<li>
			Status, Google-Zugang, Familiengeräte und PIN ändern gibt es in der Demo nicht. Verlangen die
			Finanzen eine PIN, lautet sie <strong>1234</strong>.
		</li>
	</ul>
	<h3>Ohne Verbindung</h3>
	<p>
		Ist der Familienplaner nicht erreichbar, erscheint oben ein Hinweis. Dann funktionieren nur die
		Einkaufslisten; Änderungen dort werden übertragen, sobald die Verbindung wieder steht. Andere
		Bereiche sind so lange ausgegraut.
	</p>
{/if}

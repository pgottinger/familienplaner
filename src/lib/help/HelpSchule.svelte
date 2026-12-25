<script lang="ts">
	import { LIMITS } from '#lib/school/limits.ts';

	let { key }: { key: string } = $props();
</script>

{#if key === 'stundenplan'}
	<p>
		Der Stundenplan eines Kindes: welche Stunden es hat, wann es aus ist und was es mitnehmen muss.
		Ferien und Feiertage in Baden-Württemberg sind schon eingerechnet.
	</p>
	<ul>
		<li>
			Oben wählst du das <strong>Kind</strong>. Kinder sehen zuerst ihren eigenen Plan, sonst
			erscheint das zuletzt gewählte Kind.
		</li>
		<li>
			<strong>Tag</strong> zeigt bis 15 Uhr den heutigen Tag, danach schon den nächsten Schultag (freitags
			ab 15 Uhr den Montag). Mit den Pfeilen blätterst du von Schultag zu Schultag.
		</li>
		<li>
			<strong>Aus um</strong> ist das Ende der letzten Stunde oder der Betreuung, je nachdem, was später
			endet. Darunter steht, wann der Unterricht endet.
		</li>
		<li>
			<strong>Mitnehmen</strong> sammelt, was bei den Fächern des Tages eingetragen ist, ohne Dopplungen.
			In Klammern steht, für welches Fach.
		</li>
		<li>Betreuung und AGs stehen schraffiert unter den Stunden.</li>
		<li>
			<strong>＋ Änderung</strong> trägt für einen Tag ein, dass Stunden ausfallen, früher Schluss ist,
			die Schule zu ist oder etwas mit muss. Die Änderung steht gelb über den Stunden; ausgefallene Stunden
			sind durchgestrichen. Ein Tipp auf die Änderung öffnet sie.
		</li>
		<li>
			<strong>Woche</strong> zeigt Montag bis Freitag als Tabelle; der heutige Tag ist umrandet. Ein Tipp
			auf einen Tag oder eine Stunde öffnet den Tag. Darunter stehen die Änderungen der Woche.
		</li>
		<li>
			<strong>Bearbeiten</strong> führt zu den Plänen aller Kinder. Dort legst du auch den ersten Plan
			an.
		</li>
	</ul>
	<p>
		Am Familiengerät geht alles wie am eigenen Gerät: Stundenplan ansehen, Änderungen eintragen,
		Pläne bearbeiten und Noten erfassen. Dort fragt die App nicht, wer du bist.
	</p>
{:else if key === 'plaene'}
	<p>Alle Kinder mit ihren Stundenplänen. Ein Plan gilt ab einem Tag bis zum nächsten Plan.</p>
	<ul>
		<li>Ein Tipp auf einen Plan öffnet ihn zum Bearbeiten.</li>
		<li>
			<strong>Neuer Plan</strong> legt einen Plan für das Kind an, zum Beispiel zum Halbjahr. Der bisherige
			Plan gilt dann automatisch bis zum Vortag.
		</li>
		<li>„gilt jetzt“, „künftig“ und „abgelöst“ zeigen, welcher Plan heute gilt.</li>
	</ul>
{:else if key === 'neu'}
	<p>Ein neuer Stundenplan für ein Kind.</p>
	<ul>
		<li><strong>Gilt ab</strong>: der erste Schultag mit diesem Plan.</li>
		<li>
			<strong>Vorlage</strong>: <em>Leer</em> füllt nur das Zeitraster mit 45-Minuten-Stunden ab
			7:45 vor. <em>Kopie</em> übernimmt Zeitraster, Fächer, Stunden und Betreuung eines vorhandenen Plans;
			danach änderst du nur, was neu ist.
		</li>
		<li>Je Kind sind höchstens {LIMITS.plansPerPerson} Pläne möglich.</li>
	</ul>
{:else if key === 'plan'}
	<p>Ein Stundenplan mit allem, was dazugehört.</p>
	<ul>
		<li><strong>Gilt ab</strong> ändert den ersten Tag des Plans.</li>
		<li>
			<strong>Zeitraster</strong>, <strong>Fächer</strong> und <strong>Betreuung und AGs</strong>
			öffnen die jeweilige Liste.
		</li>
		<li>
			Im <strong>Wochenraster</strong> bearbeitest du einen Wochentag auf einmal: Tag oben wählen,
			dann auf eine Stunde tippen und das Fach antippen. Das speichert sofort. <strong>frei</strong>
			leert die Stunde. Eine Doppelstunde sind zwei Stunden mit demselben Fach.
		</li>
		<li>
			<strong>Als neuen Plan kopieren</strong> legt zum Halbjahr einen neuen Plan mit denselben Einträgen
			an.
		</li>
		<li>
			<strong>Plan löschen</strong> (ganz unten) entfernt den Plan mit Zeitraster, Fächern, Stunden und
			Betreuung. Noten bleiben erhalten.
		</li>
	</ul>
{:else if key === 'zeitraster'}
	<p>Beginn und Ende jeder Stunde, höchstens {LIMITS.periods} Stunden.</p>
	<ul>
		<li>
			<strong>＋ Stunde</strong> hängt eine Stunde an und schlägt 45 Minuten nach fünf Minuten Pause vor.
			Das ✕ entfernt eine Stunde.
		</li>
		<li>Ohne JavaScript steht unten eine leere Zeile; eine geleerte Zeile fällt weg.</li>
		<li>
			Entfernst du Stunden am Ende, verschwinden auch ihre Einträge im Wochenraster. Die übrigen
			Stunden behalten ihre Fächer.
		</li>
		<li>
			Eine Pause ab 30 Minuten (z. B. Mittagspause) erscheint in der Wochenansicht als Abstand.
		</li>
	</ul>
{:else if key === 'faecher'}
	<p>Die Fächer dieses Plans, alphabetisch. Rechts steht, wie oft das Fach pro Woche vorkommt.</p>
	<ul>
		<li>
			Neues Fach: Name eingeben und Enter drücken. Kürzel und Farbe schlägt die App vor, beides
			änderst du beim Fach.
		</li>
		<li>Ein Tipp auf ein Fach öffnet es: Name, Kürzel, Farbe und <strong>Mitnehmen</strong>.</li>
		<li>Höchstens {LIMITS.subjects} Fächer je Plan.</li>
	</ul>
{:else if key === 'fach'}
	<ul>
		<li><strong>Kürzel</strong> (bis 4 Zeichen) steht im Stundenplan im farbigen Feld.</li>
		<li><strong>Farbe</strong>: eine von zwölf Farben, die hell und dunkel gut lesbar sind.</li>
		<li>
			<strong>Mitnehmen</strong>: was das Kind an Tagen mit diesem Fach braucht, z. B. „Sportbeutel,
			Turnschuhe“. Mehrere Dinge trennst du mit Komma. Fällt die Stunde aus, entfällt auch das
			Mitnehmen.
		</li>
		<li>
			<strong>Fach löschen</strong> entfernt auch seine Stunden im Wochenraster. Noten in diesem Fach
			bleiben.
		</li>
	</ul>
{:else if key === 'betreuung'}
	<p>
		Kernzeit, Hort, Hausaufgabenbetreuung und AGs haben eine eigene Uhrzeit statt einer
		Stundennummer. Sie zählen für <strong>Aus um</strong>.
	</p>
	<ul>
		<li>Unter <strong>Neuer Eintrag</strong> wählst du Titel, Wochentag, Uhrzeit und Art.</li>
		<li>Ein Tipp auf einen Eintrag öffnet ihn zum Ändern.</li>
		<li>
			<strong>Eintrag löschen</strong> entfernt ihn sofort; unten erscheint
			<strong>Rückgängig</strong>.
		</li>
	</ul>
{:else if key === 'aenderung'}
	<p>
		Eine Änderung gilt für ein Kind an einem Tag. <strong>Aus um</strong> und
		<strong>Mitnehmen</strong> rechnen sie sofort ein.
	</p>
	<ul>
		<li>
			<strong>Stunden fallen aus</strong>: die Stunden antippen, die nicht stattfinden. Ihr
			Mitnehmen entfällt.
		</li>
		<li>
			<strong>Schluss früher</strong>: Stunden nach dieser Uhrzeit fallen aus. Betreuung und AGs
			bleiben.
		</li>
		<li><strong>Schulfrei</strong>: kein Unterricht und keine Betreuung, mit Grund.</li>
		<li>
			<strong>Nur Hinweis</strong>: der Unterricht bleibt, es gibt nur etwas mitzunehmen oder eine
			Notiz.
		</li>
		<li>
			<strong>Zusätzlich mitnehmen</strong> kommt zum Mitnehmen der Fächer dazu, z. B. „Schere, Kleber“.
		</li>
		<li>
			Je Kind und Tag gibt es eine Änderung. Trägst du für einen Tag eine neue ein, ersetzt sie die
			alte.
		</li>
		<li>
			<strong>Änderung löschen</strong> entfernt sie sofort; im Stundenplan erscheint
			<strong>Rückgängig</strong>.
		</li>
	</ul>
{:else if key === 'noten'}
	<p>
		Die Noten eines Kindes als einfache Liste, die neueste oben. Es gibt keine Gewichtung und keinen
		Schnitt. Die ganze Familie sieht die Noten, auch am Familiengerät.
	</p>
	<ul>
		<li>Oben wählst du das Kind.</li>
		<li>
			<strong>Fach</strong>: Tippe das Fach an. Zur Auswahl stehen die Fächer aus dem Stundenplan
			des Kindes, mit Kürzel und Farbe. Hat das Kind noch keinen Plan mit Fächern, gibst du das Fach
			als Text ein.
		</li>
		<li>
			<strong>Note</strong>: 1 bis 6, auch mit Tendenz (<em>2+</em>, <em>2-</em>) oder mit Komma (<em>
				2,5
			</em>).
		</li>
		<li>Ein Tipp auf eine Note öffnet sie zum Ändern oder Löschen.</li>
	</ul>
{:else if key === 'note'}
	<ul>
		<li>
			Datum, Fach, Note und Notiz lassen sich ändern. Zur Auswahl stehen die Fächer des Plans, der
			am Tag der Note galt; ein Fach, das dort nicht mehr vorkommt, erscheint grau.
		</li>
		<li>
			<strong>Note löschen</strong> entfernt sie sofort; in der Liste erscheint
			<strong>Rückgängig</strong>.
		</li>
	</ul>
{/if}

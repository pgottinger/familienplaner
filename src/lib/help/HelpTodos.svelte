<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';

	let { key }: { key: string } = $props();
</script>

{#if key === 'liste'}
	<p>Eine Todo-Liste mit allem, was zu erledigen ist – sortiert nach Fälligkeit.</p>
	<h3>Todos anlegen</h3>
	<ul>
		<li>
			Titel ins Feld <strong>Neues Todo</strong> tippen und Enter drücken oder ＋ antippen. Das Feld bleibt
			offen für das nächste Todo.
		</li>
		<li>
			Unter <strong>Datum, Zuständige, Notiz, Fotos</strong> legst du gleich Fälligkeit, Personen,
			eine Notiz und Fotos fest (<strong>Kamera</strong> oder <strong>Hochladen</strong>; ✕ nimmt
			ein Foto wieder heraus).
		</li>
	</ul>
	<h3>Abhaken und bearbeiten</h3>
	<ul>
		<li>
			Den Kreis links antippen hakt ein Todo ab – noch einmal antippen öffnet es wieder. Hat es
			jemand anderes erledigt, können es nur diese Person und Eltern wieder öffnen (der Kreis ist
			dann blass), damit niemand fremde Punkte wegnehmen kann.
		</li>
		<li>Den Titel antippen öffnet das Todo zum Bearbeiten.</li>
		<li>
			Erledigtes sammelt sich unten unter <strong>Erledigt</strong>. Dort räumt
			<strong>Erledigte löschen</strong> die Liste auf.
		</li>
	</ul>
{:else if key === 'todo'}
	<p>Hier änderst du ein einzelnes Todo.</p>
	<ul>
		<li>
			Der große Knopf oben hakt das Todo ab bzw. öffnet es wieder; bei erledigten steht, wer es
			erledigt hat. Wieder öffnen können nur diese Person und Eltern.
		</li>
		<li><strong>Fällig am</strong> leer lassen für ein Todo ohne Datum.</li>
		<li>
			<strong>Zuständig</strong> – die Personen, bei denen das Todo unter „Meine Todos“ erscheint. Wer
			unter „Mein Konto“ Benachrichtigungen eingeschaltet hat, bekommt eine Nachricht.
		</li>
		<li>Über <strong>Liste</strong> verschiebst du das Todo in eine andere Liste.</li>
		<li>
			<strong>Todo löschen</strong> entfernt es sofort samt Fotos; in der Liste erscheint kurz
			<strong>Rückgängig</strong> und holt beides zurück.
		</li>
	</ul>
	<h3>Fotos</h3>
	<ul>
		<li>
			<strong>Kamera</strong>
			<Icon name="camera" class="inline size-4" /> nimmt direkt ein Foto mit dem Handy oder Tablet auf
			(nur dort zu sehen), <strong>Hochladen</strong>
			<Icon name="image" class="inline size-4" /> wählt vorhandene Fotos aus. Die App verkleinert das
			Bild vor dem Hochladen; höchstens 10 Fotos je Todo.
		</li>
		<li>
			Ein Vorschaubild antippen zeigt das Foto groß. Wischen blättert, der Pfeil oben rechts öffnet
			das Original (zum Vergrößern).
		</li>
		<li>
			Fotos werden standardmäßig 30 Tage nach dem Erledigen automatisch gelöscht (ändern kann das
			ein Admin unter Einstellungen → Anhänge). Wann genau, steht unter dem großen Foto.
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
{:else}
	<p>Todos sind Dinge, die irgendwann erledigt werden müssen – geordnet in Listen.</p>
	<h3>Meine Todos</h3>
	<p>
		Oben stehen alle offenen Todos, für die du zuständig bist, aus allen Listen. Mit dem Kreis hakst
		du sie direkt ab.
	</p>
	<p>
		Am Familiengerät heißt der Bereich <strong>Alle Todos</strong> und zeigt die offenen Todos der ganzen
		Familie, auch die ohne Zuständige.
	</p>
	<h3>Listen</h3>
	<ul>
		<li>Eine Liste antippen öffnet sie. Die Zahl rechts zeigt die offenen Todos.</li>
		<li>
			Die Reihenfolge änderst du, indem du eine Liste am Griff
			<Icon name="grip" class="inline size-4" strokeWidth={3} /> nach oben oder unten ziehst.
		</li>
		<li>
			Unter <strong>Neue Liste</strong> legst du weitere Listen an, z. B. „Schule“ oder „Garten“.
		</li>
		<li>
			<strong>Bearbeiten</strong> neben der Überschrift: Listen umbenennen, mit Pfeilen umsortieren oder
			löschen (samt allen Einträgen).
		</li>
	</ul>
{/if}

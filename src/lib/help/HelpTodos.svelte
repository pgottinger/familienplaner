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
			Unter <strong>Datum, Zuständige, Notiz</strong> legst du gleich Fälligkeit, Personen und eine Notiz
			fest.
		</li>
	</ul>
	<h3>Abhaken und bearbeiten</h3>
	<ul>
		<li>Den Kreis links antippen hakt ein Todo ab – noch einmal antippen öffnet es wieder.</li>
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
			erledigt hat.
		</li>
		<li><strong>Fällig am</strong> leer lassen für ein Todo ohne Datum.</li>
		<li>
			<strong>Zuständig</strong> – die Personen, bei denen das Todo unter „Meine Todos“ erscheint.
		</li>
		<li>Über <strong>Liste</strong> verschiebst du das Todo in eine andere Liste.</li>
		<li>
			<strong>Todo löschen</strong> entfernt es sofort; in der Liste erscheint kurz
			<strong>Rückgängig</strong>.
		</li>
	</ul>
{:else}
	<p>Todos sind Dinge, die irgendwann erledigt werden müssen – geordnet in Listen.</p>
	<h3>Meine Todos</h3>
	<p>
		Oben stehen alle offenen Todos, für die du zuständig bist, aus allen Listen. Mit dem Kreis hakst
		du sie direkt ab.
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

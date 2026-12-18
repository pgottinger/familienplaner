<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
</script>

<svelte:head>
	<title>Finanzen · Familienplaner</title>
</svelte:head>

<!-- Seitentitel steht in der Kopfzeile der App-Hülle. Stufe 0: Bereich ist angelegt
     und geschützt, die Inhalte kommen mit den nächsten Ausbaustufen (Issue #114). -->
<div class="mx-auto max-w-xl">
	<div class="ui-empty">
		<Icon name="wallet" class="mx-auto size-10 text-teal-700 dark:text-teal-300" />
		<p class="mt-2 font-medium">Noch keine Finanzen eingetragen</p>
		<p class="mt-1">Plan, Konten und Kredite kommen mit den nächsten Ausbaustufen.</p>
	</div>
</div>

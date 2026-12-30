<!--
	Die Demo zum Cookie gibt es nicht mehr (Issue #222): Neustart der App oder lange nicht
	benutzt. Bewusst ein eigener Schritt zurück zu den echten Daten.
-->
<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
</script>

<svelte:head>
	<title>Demo beendet · Familienplaner</title>
</svelte:head>

<main class="flex min-h-dvh flex-col items-center justify-center gap-4 pt-safe px-safe text-center">
	<p class="text-teal-700 dark:text-teal-300" aria-hidden="true">
		<Icon name="demo" class="size-14" />
	</p>
	<h1 class="text-xl font-semibold">Die Demo ist beendet</h1>
	<p class="max-w-sm text-slate-600 dark:text-slate-400">
		Sie wurde länger nicht benutzt oder die App ist neu gestartet. Deine eigenen Daten sind
		unverändert.
	</p>
	<form method="POST" action="?/end">
		<button type="submit" class="mt-2 ui-btn-primary">Zur App</button>
	</form>
</main>

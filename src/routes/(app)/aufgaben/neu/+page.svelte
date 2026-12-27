<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import BackLink from '#lib/components/BackLink.svelte';
	import ChoreForm from '#lib/components/ChoreForm.svelte';
	import { CHORE_FILTER, keepQuery } from '#lib/keep-query.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	/** Woche und Filter der Liste, aus der man kam. */
	const query = $derived(keepQuery(page.url.searchParams, CHORE_FILTER));
</script>

<svelte:head>
	<title>Neue Aufgabe · Familienplaner</title>
</svelte:head>

<!-- eslint-disable svelte/no-navigation-without-resolve -- Pfade aus resolve(), nur Query ergänzt -->
<div class="mx-auto max-w-xl space-y-4">
	<div>
		<BackLink href="{resolve('/(app)/aufgaben')}{query}">Wochenaufgaben</BackLink>
		<h2 class="mt-1 text-2xl font-bold">Neue Aufgabe</h2>
	</div>
	<ChoreForm
		values={form?.values ?? data.values}
		errors={form?.errors}
		persons={data.persons}
		submitLabel="Aufgabe anlegen"
	/>
</div>
<!-- eslint-enable svelte/no-navigation-without-resolve -->

<script lang="ts">
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import ChoreForm from '#lib/components/ChoreForm.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<svelte:head>
	<title>Neue Aufgabe · Familienplaner</title>
</svelte:head>

<div class="mx-auto max-w-xl space-y-4">
	<div>
		<BackLink href={resolve('/(app)/aufgaben')}>Wochenaufgaben</BackLink>
		<h2 class="mt-1 text-2xl font-bold">Neue Aufgabe</h2>
	</div>
	<ChoreForm
		values={form?.values ?? data.values}
		errors={form?.errors}
		persons={data.persons}
		submitLabel="Aufgabe anlegen"
	/>
</div>

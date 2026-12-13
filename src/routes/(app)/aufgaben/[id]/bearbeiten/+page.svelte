<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import ChoreForm from '#lib/components/ChoreForm.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<svelte:head>
	<title>{data.values.name} · Wochenaufgaben · Familienplaner</title>
</svelte:head>

<div class="mx-auto max-w-xl space-y-4">
	<div>
		<BackLink href={resolve('/(app)/aufgaben/[id]', { id: data.id })}>{data.values.name}</BackLink>
		<h2 class="mt-1 text-2xl font-bold">Aufgabe bearbeiten</h2>
	</div>

	{#key data.id}
		<ChoreForm
			values={form?.values ?? data.values}
			errors={form?.errors}
			persons={data.persons}
			submitLabel="Speichern"
			action="?/save"
		/>
	{/key}

	<form
		method="POST"
		action="?/delete"
		class="space-y-3 border-t border-slate-200 pt-6 dark:border-slate-800"
		use:enhance={({ cancel }) => {
			if (!confirm(`Aufgabe „${data.values.name}“ löschen?`)) cancel();
		}}
	>
		<p class="text-sm text-slate-600 dark:text-slate-400">
			Löscht die Aufgabe samt allem, was schon abgehakt wurde.
		</p>
		<button type="submit" class="ui-btn-danger w-full">
			<Icon name="trash" class="size-5" /> Aufgabe löschen
		</button>
	</form>
</div>

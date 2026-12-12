<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import RecipeForm from '#lib/components/RecipeForm.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<svelte:head>
	<title>{data.title} bearbeiten · Familienplaner</title>
</svelte:head>

<div class="mx-auto max-w-xl space-y-4">
	<div>
		<BackLink href={resolve('/(app)/essen/rezepte/[id]', { id: data.id })}>{data.title}</BackLink>
		<h2 class="mt-1 text-2xl font-bold">Rezept bearbeiten</h2>
	</div>

	<RecipeForm
		values={form?.values ?? data.values}
		errors={form?.errors}
		allTags={data.tags}
		submitLabel="Speichern"
		action="?/save"
	/>

	<form
		method="POST"
		action="?/delete"
		class="ui-card"
		use:enhance={({ cancel }) => {
			if (!confirm(`Rezept „${data.title}“ wirklich löschen?`)) cancel();
		}}
	>
		<p class="mb-3 ui-hint">
			Geplante Tage behalten den Namen des Gerichts als Text; Bewertungen werden gelöscht.
		</p>
		<button type="submit" class="ui-btn-danger w-full">Rezept löschen</button>
	</form>
</div>

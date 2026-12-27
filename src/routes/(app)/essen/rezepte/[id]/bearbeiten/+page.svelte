<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { actionUrl } from '#lib/chores/links.ts';
	import BackLink from '#lib/components/BackLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import RecipeForm from '#lib/components/RecipeForm.svelte';
	import { keepQuery, RECIPE_FILTER } from '#lib/keep-query.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	/** Suche und Tags der Liste, aus der man kam. */
	const query = $derived(keepQuery(page.url.searchParams, RECIPE_FILTER));
</script>

<svelte:head>
	<title>{data.title} bearbeiten · Familienplaner</title>
</svelte:head>

<!-- eslint-disable svelte/no-navigation-without-resolve -- Pfade aus resolve(), nur Query ergänzt -->
<div class="mx-auto max-w-xl space-y-4">
	<div>
		<BackLink href="{resolve('/(app)/essen/rezepte/[id]', { id: data.id })}{query}">
			{data.title}
		</BackLink>
		<h2 class="mt-1 text-2xl font-bold">Rezept bearbeiten</h2>
	</div>

	<RecipeForm
		values={form?.values ?? data.values}
		errors={form?.errors}
		allTags={data.tags}
		submitLabel="Speichern"
		action={actionUrl(query, 'save')}
	/>

	<form
		method="POST"
		action={actionUrl(query, 'delete')}
		class="ui-card"
		use:enhance={({ cancel }) => {
			if (!confirm(`Rezept „${data.title}“ wirklich löschen?`)) cancel();
		}}
	>
		<p class="mb-3 ui-hint">
			Geplante Tage behalten den Namen des Gerichts als Text; Bewertungen werden gelöscht.
		</p>
		<button type="submit" class="ui-btn-danger w-full">
			<Icon name="trash" class="size-5" /> Rezept löschen
		</button>
	</form>
</div>
<!-- eslint-enable svelte/no-navigation-without-resolve -->

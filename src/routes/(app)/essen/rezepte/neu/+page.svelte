<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import BackLink from '#lib/components/BackLink.svelte';
	import RecipeForm from '#lib/components/RecipeForm.svelte';
	import { keepQuery, RECIPE_FILTER } from '#lib/keep-query.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	/** Suche und Tags der Liste, aus der man kam. */
	const query = $derived(keepQuery(page.url.searchParams, RECIPE_FILTER));

	const empty = { title: '', sourceUrl: '', ingredients: '', instructions: '', tags: '' };
</script>

<svelte:head>
	<title>Neues Rezept · Familienplaner</title>
</svelte:head>

<!-- eslint-disable svelte/no-navigation-without-resolve -- Pfade aus resolve(), nur Query ergänzt -->
<div class="mx-auto max-w-xl space-y-4">
	<div>
		<BackLink href="{resolve('/(app)/essen/rezepte')}{query}">Rezepte</BackLink>
		<h2 class="mt-1 text-2xl font-bold">Neues Rezept</h2>
	</div>
	<RecipeForm
		values={form?.values ?? empty}
		errors={form?.errors}
		allTags={data.tags}
		submitLabel="Rezept anlegen"
	/>
</div>
<!-- eslint-enable svelte/no-navigation-without-resolve -->

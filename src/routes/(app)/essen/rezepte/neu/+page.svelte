<script lang="ts">
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import RecipeForm from '#lib/components/RecipeForm.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const empty = { title: '', sourceUrl: '', ingredients: '', instructions: '', tags: '' };
</script>

<svelte:head>
	<title>Neues Rezept · Familienplaner</title>
</svelte:head>

<div class="mx-auto max-w-xl space-y-4">
	<div>
		<BackLink href={resolve('/(app)/essen/rezepte')}>Rezepte</BackLink>
		<h2 class="mt-1 text-2xl font-bold">Neues Rezept</h2>
	</div>
	<RecipeForm
		values={form?.values ?? empty}
		errors={form?.errors}
		allTags={data.tags}
		submitLabel="Rezept anlegen"
	/>
</div>

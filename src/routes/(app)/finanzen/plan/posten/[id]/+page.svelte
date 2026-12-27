<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import BackLink from '#lib/components/BackLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import ItemForm from '#lib/components/finance/ItemForm.svelte';
	import { planBlockHash, planQuery } from '#lib/finance/plan-links.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	// Zurück in dieselbe Ansicht mit Filter, aus der man kam.
	const planHref = $derived(
		resolve('/(app)/finanzen/plan') + planQuery(data.version.id, page.url.searchParams)
	);
	const blockHash = $derived(planBlockHash(page.url.searchParams, data.values.categoryId));
</script>

<svelte:head>
	<title>{data.values.name} · Finanzen · Familienplaner</title>
</svelte:head>

<div class="max-w-xl space-y-4 lg:max-w-5xl">
	<div>
		<BackLink href="{planHref}{blockHash}">Plan {data.version.name}</BackLink>
		<h2 class="mt-1 text-2xl font-bold">
			{data.values.name}{data.version.locked ? '' : ' bearbeiten'}
		</h2>
	</div>
	{#if data.version.locked}
		<p class="ui-alert-warning">
			Diese Version ist gesperrt. Zum Ändern bitte erst unter Versionen entsperren.
		</p>
	{/if}
	{#key data.id}
		<ItemForm
			values={form?.values ?? data.values}
			errors={form?.errors}
			categories={data.categories}
			accounts={data.accounts}
			loans={data.loans}
			disabled={data.version.locked}
			submitLabel="Speichern"
		/>
	{/key}

	{#if !data.version.locked}
		<!-- Ohne use:enhance: Die Seite wechselt zum Plan, dort steht „Rückgängig“ (UX-Richtlinien). -->
		<form
			method="POST"
			action="{planHref}&/deleteItem"
			class="max-w-xl space-y-3 border-t border-slate-200 pt-6 dark:border-slate-800"
		>
			<input type="hidden" name="id" value={data.id} />
			<p class="text-sm text-slate-600 dark:text-slate-400">
				Löscht den Posten aus dieser Version.
			</p>
			<button type="submit" class="ui-btn-danger w-full">
				<Icon name="trash" class="size-5" /> Posten löschen
			</button>
		</form>
	{/if}
</div>

<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import SpecialForm from '#lib/components/finance/SpecialForm.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const listHref = $derived(
		resolve('/(app)/finanzen/kredite/[id]/sondertilgungen', { id: data.loan.id })
	);
</script>

<svelte:head>
	<title>Sondertilgung · {data.loan.name} · Finanzen · Familienplaner</title>
</svelte:head>

<div class="max-w-xl space-y-4">
	<div>
		<BackLink href={listHref}>Sondertilgungen</BackLink>
		<h2 class="mt-1 text-2xl font-bold">Sondertilgung bearbeiten</h2>
	</div>
	{#key data.values.loaded}
		<SpecialForm
			values={form && 'values' in form && form.values ? form.values : data.values}
			errors={form && 'errors' in form ? form.errors : undefined}
			submitLabel="Speichern"
		/>
	{/key}

	<!-- Nach dem Löschen geht es zur Liste, dort steht „Rückgängig“ (Weiterleitung, damit
	     Neuladen nichts erneut sendet). -->
	<form
		method="POST"
		action="?/delete"
		use:enhance
		class="space-y-3 border-t border-slate-200 pt-6 dark:border-slate-800"
	>
		<input type="hidden" name="loaded" value={data.values.loaded} />
		{#if form && 'deleteError' in form && form.deleteError}
			<p role="alert" class="ui-alert-error">{form.deleteError}</p>
		{/if}
		<p class="text-sm text-slate-600 dark:text-slate-400">
			Löscht die Sondertilgung aus dem Tilgungsplan.
		</p>
		<button type="submit" class="ui-btn-danger w-full">
			<Icon name="trash" class="size-5" /> Sondertilgung löschen
		</button>
	</form>
</div>

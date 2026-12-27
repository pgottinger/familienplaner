<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import PeriodForm from '#lib/components/finance/PeriodForm.svelte';
	import { monthShort } from '#lib/finance/months.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const listHref = $derived(
		resolve('/(app)/finanzen/kredite/[id]/abschnitte', { id: data.loan.id })
	);
</script>

<svelte:head>
	<title>Abschnitt · {data.loan.name} · Finanzen · Familienplaner</title>
</svelte:head>

<div class="max-w-xl space-y-4">
	<div>
		<BackLink href={listHref}>Anschlussfinanzierung</BackLink>
		<h2 class="mt-1 text-2xl font-bold">
			Abschnitt ab {monthShort(data.values.fromMonth)} bearbeiten
		</h2>
	</div>
	{#key data.values.loaded}
		<PeriodForm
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
			Löscht den Abschnitt aus dem Tilgungsplan.
		</p>
		<button type="submit" class="ui-btn-danger w-full">
			<Icon name="trash" class="size-5" /> Abschnitt löschen
		</button>
	</form>
</div>

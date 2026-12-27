<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import LoanForm from '#lib/components/finance/LoanForm.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const count = (n: number, one: string, many: string) =>
		n === 0 ? '' : n === 1 ? `1 ${one}` : `${n} ${many}`;
	/** Folgen des Löschens (US-21). */
	const consequences = $derived(
		[
			count(data.usage.specials, 'Sondertilgung', 'Sondertilgungen'),
			count(data.usage.actuals, 'Restschuld laut Bank', 'Bankständen'),
			count(data.usage.periods, 'Abschnitt', 'Abschnitten')
		]
			.filter(Boolean)
			.join(', ')
	);
	const items = $derived(
		data.usage.items === 0
			? ''
			: data.usage.items === 1
				? '1 Posten im Plan verliert den Verweis.'
				: `${data.usage.items} Posten im Plan verlieren den Verweis.`
	);
</script>

<svelte:head>
	<title>{data.values.name} · Finanzen · Familienplaner</title>
</svelte:head>

<div class="max-w-xl space-y-4 lg:max-w-5xl">
	<div>
		<BackLink href={resolve('/(app)/finanzen/kredite/[id]', { id: data.id })}>
			{data.values.name}
		</BackLink>
		<h2 class="mt-1 text-2xl font-bold">{data.values.name} bearbeiten</h2>
	</div>
	{#key data.values.loaded}
		<LoanForm
			values={form && 'values' in form && form.values ? form.values : data.values}
			errors={form && 'errors' in form ? form.errors : undefined}
			accounts={data.accounts}
			submitLabel="Speichern"
		/>
	{/key}

	<form
		method="POST"
		action="?/delete"
		class="max-w-xl space-y-3 border-t border-slate-200 pt-6 dark:border-slate-800"
		use:enhance={({ cancel }) => {
			const what = consequences ? ` mit ${consequences}` : '';
			if (!confirm(`Kredit „${data.values.name}“${what} löschen?${items ? ` ${items}` : ''}`)) {
				cancel();
			}
		}}
	>
		<input type="hidden" name="loaded" value={data.values.loaded} />
		<p class="text-sm text-slate-600 dark:text-slate-400">
			Löscht den Kredit{consequences ? ` mit ${consequences}` : ''}. {items}
		</p>
		{#if form && 'deleteError' in form}<p role="alert" class="ui-alert-error">
				{form.deleteError}
			</p>{/if}
		<button type="submit" class="ui-btn-danger w-full">
			<Icon name="trash" class="size-5" /> Kredit löschen
		</button>
	</form>
</div>

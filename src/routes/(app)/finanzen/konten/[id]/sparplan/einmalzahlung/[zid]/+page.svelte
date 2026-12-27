<script lang="ts">
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import DepositForm from '#lib/components/finance/DepositForm.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const planHref = $derived(
		resolve('/(app)/finanzen/konten/[id]/sparplan', { id: data.account.id })
	);
</script>

<svelte:head>
	<title>Einmalzahlung · {data.account.name} · Finanzen · Familienplaner</title>
</svelte:head>

<div class="max-w-xl space-y-4">
	<div>
		<BackLink href={planHref}>Sparplan {data.account.name}</BackLink>
		<h2 class="mt-1 text-2xl font-bold">Einmalzahlung bearbeiten</h2>
	</div>
	{#key data.id}
		<DepositForm
			values={form?.values ?? data.values}
			errors={form?.errors}
			submitLabel="Speichern"
		/>
	{/key}

	<!-- Ohne use:enhance: Die Seite wechselt zum Sparplan, dort steht „Rückgängig“. -->
	<form
		method="POST"
		action="{planHref}?/deleteDeposit"
		class="space-y-3 border-t border-slate-200 pt-6 dark:border-slate-800"
	>
		<input type="hidden" name="id" value={data.id} />
		<p class="text-sm text-slate-600 dark:text-slate-400">
			Löscht die Einmalzahlung aus dem Sparplan.
		</p>
		<button type="submit" class="ui-btn-danger w-full">
			<Icon name="trash" class="size-5" /> Einmalzahlung löschen
		</button>
	</form>
</div>

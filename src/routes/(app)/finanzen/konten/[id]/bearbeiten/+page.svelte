<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import AccountForm from '#lib/components/finance/AccountForm.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	/** Folgen des Löschens (US-21): Sparplan und Einmalzahlungen gehen mit (E1). */
	const consequences = $derived(
		[data.sectionCount && 'dem Sparplan', data.depositCount && 'den Einmalzahlungen']
			.filter(Boolean)
			.join(' und ')
	);
</script>

<svelte:head>
	<title>{data.values.name} · Finanzen · Familienplaner</title>
</svelte:head>

<div class="max-w-xl space-y-4 lg:max-w-5xl">
	<div>
		<BackLink href={resolve('/(app)/finanzen/konten/[id]', { id: data.id })}>
			{data.values.name}
		</BackLink>
		<h2 class="mt-1 text-2xl font-bold">{data.values.name} bearbeiten</h2>
	</div>
	{#key data.id}
		<AccountForm
			values={form && 'values' in form && form.values ? form.values : data.values}
			errors={form && 'errors' in form ? form.errors : undefined}
			persons={data.persons}
			submitLabel="Speichern"
		/>
	{/key}

	<section class="max-w-xl space-y-3 border-t border-slate-200 pt-6 dark:border-slate-800">
		{#if data.archived}
			<form method="POST" action="?/unarchive" use:enhance>
				<button type="submit" class="ui-btn-secondary w-full">Zurückholen</button>
			</form>
		{:else}
			<form method="POST" action="?/archive" use:enhance>
				{#if form && 'archiveError' in form}<p role="alert" class="mb-2 ui-alert-error">
						{form.archiveError}
					</p>{/if}
				<p class="mb-2 text-sm text-slate-600 dark:text-slate-400">
					Archivierte Konten bleiben in alten Versionen sichtbar, neue Posten buchen nicht mehr
					darauf.
				</p>
				<button type="submit" class="ui-btn-secondary w-full">Archivieren</button>
			</form>
		{/if}
		{#if data.legCount === 0 && data.balanceCount === 0}
			<form
				method="POST"
				action="?/delete"
				use:enhance={({ cancel }) => {
					const what = consequences ? ` mit ${consequences}` : '';
					if (!confirm(`Konto „${data.values.name}“${what} löschen?`)) cancel();
				}}
			>
				<p class="mb-2 text-sm text-slate-600 dark:text-slate-400">
					Löscht das Konto{consequences ? ` mit ${consequences}` : ''}. Es hat keine Buchungen im
					Plan und keine Monatsstände.
				</p>
				{#if form && 'deleteError' in form}<p role="alert" class="mb-2 ui-alert-error">
						{form.deleteError}
					</p>{/if}
				<button type="submit" class="ui-btn-danger w-full">
					<Icon name="trash" class="size-5" /> Konto löschen
				</button>
			</form>
		{:else}
			<p class="text-sm text-slate-600 dark:text-slate-400">
				Das Konto hat {[
					data.legCount ? `${data.legCount} Buchungen im Plan` : '',
					data.balanceCount === 1
						? '1 Monatsstand'
						: data.balanceCount
							? `${data.balanceCount} Monatsstände`
							: ''
				]
					.filter(Boolean)
					.join(' und ')} und lässt sich deshalb nur archivieren.
			</p>
		{/if}
	</section>
</div>

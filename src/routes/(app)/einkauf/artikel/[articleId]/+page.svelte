<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import ShoppingListSelect from '#lib/components/ShoppingListSelect.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const a = $derived(data.article);
	const values = $derived(form?.values ?? { ...a, intervalDays: a.intervalDays?.toString() ?? '' });
	// Checkbox-Zustand lokal, damit das Intervallfeld mitgeht (ohne JS immer sichtbar).
	let recurring = $derived(values.recurring);
</script>

<svelte:head>
	<title>{a.name} bearbeiten · Familienplaner</title>
</svelte:head>

<div class="mx-auto max-w-xl space-y-6">
	<div>
		<BackLink href={resolve('/(app)/einkauf/stammartikel')}>Stammartikel</BackLink>
		<h2 class="mt-1 text-2xl font-bold break-words">{a.name} bearbeiten</h2>
		<p class="mt-1 ui-hint">
			{#if a.daysSince === null}Noch nie gekauft.
			{:else if a.daysSince === 0}Heute gekauft.
			{:else if a.daysSince === 1}Gestern gekauft.
			{:else}Zuletzt vor {a.daysSince} Tagen gekauft.{/if}
		</p>
	</div>

	<form method="POST" action="?/save" class="space-y-4 ui-card" use:enhance>
		<div>
			<label for="article-name" class="ui-label">Name</label>
			<input
				id="article-name"
				name="name"
				value={values.name}
				required
				maxlength="100"
				autocomplete="off"
				class="ui-input"
			/>
			{#if form?.errors.name}<p class="mt-1 ui-field-error">{form.errors.name}</p>{/if}
		</div>
		<div>
			<label for="article-quantity" class="ui-label">Übliche Menge</label>
			<input
				id="article-quantity"
				name="defaultQuantity"
				value={values.defaultQuantity ?? ''}
				placeholder="z. B. 2 l"
				maxlength="30"
				autocomplete="off"
				class="ui-input"
			/>
			{#if form?.errors.defaultQuantity}
				<p class="mt-1 ui-field-error">{form.errors.defaultQuantity}</p>
			{/if}
		</div>
		<label class="flex items-center gap-3 py-1">
			<input type="checkbox" name="recurring" bind:checked={recurring} class="ui-checkbox" />
			<span>
				<span class="block font-medium">Stammartikel</span>
				<span class="block ui-hint">Regelmäßig als Vorschlag anzeigen</span>
			</span>
		</label>
		<div class={recurring ? '' : 'opacity-50'}>
			<label for="article-interval" class="ui-label">Alle … Tage</label>
			<input
				id="article-interval"
				name="intervalDays"
				type="number"
				inputmode="numeric"
				min="1"
				max="365"
				step="1"
				value={values.intervalDays || (recurring ? '7' : '')}
				required={recurring}
				class="ui-input"
			/>
			{#if form?.errors.intervalDays}
				<p class="mt-1 ui-field-error">{form.errors.intervalDays}</p>
			{/if}
		</div>
		<ShoppingListSelect
			id="article-list"
			lists={data.lists}
			value={values.listId}
			error={form?.errors.listId}
		/>
		<button type="submit" class="ui-btn-primary w-full">Speichern</button>
	</form>

	<form
		method="POST"
		action="?/delete"
		class="space-y-3 ui-card"
		use:enhance={({ cancel }) => {
			if (!confirm(`„${a.name}“ aus dem Katalog löschen?`)) cancel();
		}}
	>
		<h3 class="text-lg font-semibold">Aus dem Katalog löschen</h3>
		<p class="text-sm text-slate-600 dark:text-slate-400">
			Der Artikel wird nicht mehr vorgeschlagen. Einträge auf Listen bleiben stehen.
		</p>
		<button type="submit" class="ui-btn-danger w-full">
			<Icon name="trash" class="size-5" /> Artikel löschen
		</button>
	</form>
</div>

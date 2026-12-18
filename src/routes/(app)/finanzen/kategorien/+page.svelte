<!-- Kategorien des Plans (Issue #114, E-9): Name und Stufe in der Kaskade, sortierbar. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import SortableList from '#lib/components/SortableList.svelte';
	import Toast from '#lib/components/Toast.svelte';
	import { live } from '#lib/live.svelte.ts';
	import { STAGE_LABELS, STAGES } from '#lib/finance/plan.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	live('finance');
	type Row = (typeof data.categories)[number];
	const updateErrors = (id: string): Record<string, string> =>
		form && 'update' in form && form.update?.id === id ? form.update.errors : {};
	const createErrors = $derived<Record<string, string>>(
		form && 'create' in form ? (form.create?.errors ?? {}) : {}
	);
</script>

<svelte:head>
	<title>Kategorien · Finanzen · Familienplaner</title>
</svelte:head>

{#snippet stageSelect(id: string, value: string)}
	<select
		{id}
		name="stage"
		class="ui-input mt-0 w-auto py-2 text-sm"
		aria-label="Stufe in der Kaskade"
	>
		{#each STAGES as s (s)}
			<option value={s} selected={value === s}>{STAGE_LABELS[s]}</option>
		{/each}
	</select>
{/snippet}

{#snippet row(c: Row)}
	{@const errors = updateErrors(c.id)}
	<div class="flex flex-wrap items-center gap-2 py-2 pr-3 pl-1">
		<form
			method="POST"
			action="?/update"
			class="flex min-w-0 flex-1 flex-wrap items-center gap-2"
			use:enhance={() =>
				async ({ update }) =>
					update({ reset: false })}
		>
			<input type="hidden" name="id" value={c.id} />
			<input
				name="name"
				value={c.label}
				maxlength="40"
				aria-label="Name"
				class="ui-input mt-0 min-w-32 flex-1 py-2"
			/>
			{@render stageSelect(`stage-${c.id}`, c.stage)}
			<button
				type="submit"
				class="flex size-11 items-center justify-center rounded-lg text-teal-700 hover:bg-slate-100 dark:text-teal-300 dark:hover:bg-slate-800"
				aria-label="„{c.label}“ speichern"
			>
				<Icon name="check" class="size-5" />
			</button>
			{#if errors.name}<p class="w-full ui-field-error">{errors.name}</p>{/if}
		</form>
		{#if c.items === 0}
			<form
				method="POST"
				action="?/delete"
				use:enhance={({ cancel }) => {
					if (!confirm(`Kategorie „${c.label}“ löschen?`)) cancel();
				}}
			>
				<input type="hidden" name="id" value={c.id} />
				<button
					type="submit"
					class="flex size-11 items-center justify-center rounded-lg text-red-700 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950"
					aria-label="„{c.label}“ löschen"
				>
					<Icon name="trash" class="size-5" />
				</button>
			</form>
		{:else}
			<span class="w-full pl-1 text-xs text-slate-500 sm:w-auto dark:text-slate-400">
				{c.items} Posten
			</span>
		{/if}
	</div>
{/snippet}

<div class="mx-auto max-w-xl space-y-4">
	<div>
		<BackLink href={resolve('/(app)/finanzen')}>Übersicht</BackLink>
		<h2 class="mt-1 text-2xl font-bold">Kategorien</h2>
	</div>

	<form method="POST" action="?/create" class="flex flex-wrap items-start gap-2" use:enhance>
		<label for="new-category" class="sr-only">Neue Kategorie</label>
		<input
			id="new-category"
			name="name"
			maxlength="40"
			placeholder="Neue Kategorie"
			class="ui-input mt-0 min-w-40 flex-1"
			aria-describedby={createErrors.name ? 'new-category-error' : undefined}
		/>
		{@render stageSelect('new-stage', 'other')}
		<button type="submit" class="ui-btn-primary py-2">
			<Icon name="plus" class="size-5" /> Hinzufügen
		</button>
		{#if createErrors.name}<p id="new-category-error" class="w-full ui-field-error">
				{createErrors.name}
			</p>{/if}
	</form>

	{#if form && 'deleteError' in form}<p role="alert" class="ui-alert-error">
			{form.deleteError}
		</p>{/if}

	<SortableList items={data.categories} action="?/reorder" {row} label="Kategorien" />
</div>

<Toast message={form && 'saved' in form ? (form.saved ?? null) : null} />

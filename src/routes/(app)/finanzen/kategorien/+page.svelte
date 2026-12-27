<!-- Kategorien des Plans (Issue #114, E-9): Name und Stufe in der Kaskade, sortierbar. Ein Tipp
     auf eine Zeile bearbeitet sie an Ort und Stelle (`?bearbeiten=<id>`, geht ohne JavaScript). -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { goto } from '$app/navigation';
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
	const base = resolve('/(app)/finanzen/kategorien');
	/** Eingaben und Fehler der bearbeiteten Zeile, wenn der Server sie abgelehnt hat. */
	const updateFailed = (id: string) =>
		form && 'update' in form && form.update?.id === id ? form.update : null;
	const focusField = (input: HTMLInputElement) => input.focus();
	/** Zeile schließen, ohne dass die Seite springt. */
	async function close(saved: boolean) {
		await goto(base, { reset: false, refreshAll: saved });
	}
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
		class="ui-input mt-0 w-auto min-w-0 flex-1 py-2 text-sm sm:flex-none"
		aria-label="Stufe in der Kaskade"
	>
		{#each STAGES as s (s)}
			<option value={s} selected={value === s}>{STAGE_LABELS[s]}</option>
		{/each}
	</select>
{/snippet}

{#snippet row(c: Row)}
	{#if data.editing === c.id}
		{@const failed = updateFailed(c.id)}
		<div class="flex flex-wrap items-center gap-x-1 gap-y-2 py-2 pr-2 pl-1">
			<form
				method="POST"
				action="?bearbeiten={c.id}&/update"
				class="flex min-w-0 flex-1 flex-wrap items-center gap-x-1 gap-y-2"
				use:enhance={() =>
					async ({ result, update }) => {
						if (result.type === 'redirect') await close(true);
						else await update({ reset: false });
					}}
			>
				<input type="hidden" name="id" value={c.id} />
				<input
					name="name"
					value={failed?.values.name ?? c.label}
					maxlength="40"
					required
					aria-label="Name"
					aria-describedby={failed?.errors.name ? 'category-error' : undefined}
					class="ui-input mt-0 min-w-32 flex-1 basis-full py-2 sm:basis-0"
					onkeydown={(e) => {
						if (e.key === 'Escape') void close(false);
					}}
					{@attach focusField}
				/>
				{@render stageSelect(`stage-${c.id}`, failed?.values.stage ?? c.stage)}
				<button
					type="submit"
					class="flex size-11 items-center justify-center rounded-lg text-teal-700 hover:bg-slate-100 dark:text-teal-300 dark:hover:bg-slate-800"
					aria-label="„{c.label}“ speichern"
					title="Speichern"
				>
					<Icon name="check" class="size-5" />
				</button>
				<a
					href={base}
					data-sveltekit-reset="false"
					class="flex size-11 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
					aria-label="Bearbeiten abbrechen"
					title="Abbrechen"
				>
					<Icon name="x" class="size-5" />
				</a>
				{#if c.items === 0}
					<button
						type="submit"
						form="delete-{c.id}"
						class="flex size-11 items-center justify-center rounded-lg text-red-700 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950"
						aria-label="„{c.label}“ löschen"
						title="Löschen"
					>
						<Icon name="trash" class="size-5" />
					</button>
				{/if}
				{#if failed?.errors.name}<p id="category-error" class="w-full ui-field-error">
						{failed.errors.name}
					</p>{/if}
			</form>
			{#if c.items === 0}
				<!-- Eigenes Formular; sein Knopf steht oben in der Zeile (`form=`). -->
				<form
					id="delete-{c.id}"
					method="POST"
					action="?/delete"
					class="hidden"
					use:enhance={({ cancel }) => {
						if (!confirm(`Kategorie „${c.label}“ löschen?`)) cancel();
					}}
				>
					<input type="hidden" name="id" value={c.id} />
				</form>
			{/if}
		</div>
	{:else}
		<a
			href="{base}?bearbeiten={c.id}"
			data-sveltekit-reset="false"
			class="flex min-h-14 items-center gap-3 py-2 pr-4 pl-1 hover:bg-slate-50 dark:hover:bg-slate-800/50"
		>
			<span class="min-w-0 flex-1">
				<span class="block font-medium break-words">{c.label}</span>
				<span class="block text-sm text-slate-600 dark:text-slate-400">
					{STAGE_LABELS[c.stage]} · {c.items} Posten
				</span>
			</span>
			<Icon name="pencil" class="size-4 shrink-0 text-slate-400" />
		</a>
	{/if}
{/snippet}

<div class="max-w-xl space-y-4">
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
			class="ui-input mt-0 min-w-40 flex-1 basis-full sm:basis-0"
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

	{#if data.categories.length}
		<SortableList items={data.categories} action="?/reorder" {row} label="Kategorien" />
	{:else}
		<div class="ui-empty">
			<p class="font-medium">Noch keine Kategorien</p>
			<p class="mt-1">Oben die erste anlegen, z. B. „Einnahmen“.</p>
		</div>
	{/if}
</div>

<Toast message={form && 'saved' in form ? (form.saved ?? null) : null} />

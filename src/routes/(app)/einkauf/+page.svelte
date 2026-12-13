<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { flip } from 'svelte/animate';
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import DragHandle from '#lib/components/DragHandle.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { live } from '#lib/live.svelte.ts';
	import { DRAGGING_CLASS, Sortable } from '#lib/sortable.svelte.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	live('shopping');

	// Listen sortieren per Ziehen (ohne JavaScript: Bearbeiten-Modus mit ↑↓).
	let mounted = $state(false);
	onMount(() => (mounted = true));
	let reorderForm: HTMLFormElement | undefined = $state();
	let reorderIds = $state<string[]>([]);
	const sorter = new Sortable({
		onSave: (_id, order) => {
			reorderIds = order;
			void tick().then(() => reorderForm?.requestSubmit());
		}
	});
	const lists = $derived(sorter.order(data.lists, (l) => l.id));
	const listIds = $derived(lists.map((l) => l.id));
</script>

<svelte:head>
	<title>Einkaufslisten · Familienplaner</title>
</svelte:head>

<div
	class="mx-auto max-w-xl space-y-6 lg:grid lg:max-w-6xl lg:grid-cols-[minmax(0,1fr)_24rem] lg:items-start lg:space-y-0 lg:gap-x-8"
>
	<div class="space-y-6">
		<div class="flex items-center justify-between gap-3">
			<h2 class="text-2xl font-bold">Listen</h2>
			<a
				href={data.editing ? resolve('/(app)/einkauf') : resolve('/(app)/einkauf?bearbeiten')}
				class="px-2 py-2 ui-link"
			>
				{data.editing ? 'Fertig' : 'Bearbeiten'}
			</a>
		</div>

		{#if form?.deleteError}
			<p role="alert" class="ui-alert-error">{form.deleteError}</p>
		{/if}

		{#if data.editing}
			<ul class="space-y-3">
				{#each data.lists as list, i (list.id)}
					{@const renameErrors = form?.rename?.id === list.id ? form.rename.errors : undefined}
					<li class="space-y-3 ui-card">
						<form
							method="POST"
							action="?bearbeiten&/rename"
							use:enhance={() =>
								({ update }) =>
									update({ reset: false })}
						>
							<input type="hidden" name="id" value={list.id} />
							<label for="name-{list.id}" class="ui-label">Name</label>
							<div class="mt-1 flex gap-2">
								<input
									id="name-{list.id}"
									name="name"
									value={list.name}
									required
									maxlength="50"
									autocomplete="off"
									class="ui-input mt-0 min-w-0 flex-1"
								/>
								<button type="submit" class="ui-btn-secondary shrink-0">Speichern</button>
							</div>
						</form>
						{#if renameErrors?.name}<p class="ui-field-error">{renameErrors.name}</p>{/if}
						{#if form?.renamed === list.id}<p role="status" class="ui-hint">Gespeichert.</p>{/if}
						<div class="flex items-center gap-2">
							{#each [{ dir: 'up', icon: 'chevronUp', label: 'nach oben', off: i === 0 }, { dir: 'down', icon: 'chevronDown', label: 'nach unten', off: i === data.lists.length - 1 }] as const as m (m.dir)}
								<form method="POST" action="?bearbeiten&/move" use:enhance>
									<input type="hidden" name="id" value={list.id} />
									<input type="hidden" name="dir" value={m.dir} />
									<button
										type="submit"
										disabled={m.off}
										aria-label="{list.name} {m.label}"
										class="ui-btn-secondary size-11 p-0 disabled:opacity-30"
									>
										<Icon name={m.icon} class="size-5" />
									</button>
								</form>
							{/each}
							<form
								method="POST"
								action="?bearbeiten&/delete"
								class="flex-1"
								use:enhance={({ cancel }) => {
									const extra =
										list.openCount > 0 ? ` Sie enthält noch ${list.openCount} offene Artikel.` : '';
									if (!confirm(`Liste „${list.name}“ wirklich löschen?${extra}`)) cancel();
								}}
							>
								<input type="hidden" name="id" value={list.id} />
								<button type="submit" class="ui-btn-danger h-11 w-full py-0 text-sm">
									Liste löschen
								</button>
							</form>
						</div>
					</li>
				{/each}
			</ul>
		{:else}
			<form
				bind:this={reorderForm}
				method="POST"
				action="?/reorder"
				class="hidden"
				use:enhance={() =>
					async ({ update }) => {
						await update();
						sorter.settled();
					}}
			>
				{#each reorderIds as id (id)}<input type="hidden" name="order" value={id} />{/each}
			</form>
			<ul
				class="divide-y divide-slate-200 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900"
			>
				{#each lists as list (list.id)}
					<li
						{...sorter.item(list.id)}
						animate:flip={{ duration: sorter.flipDuration }}
						class={['flex items-stretch', sorter.isDragging(list.id) && DRAGGING_CLASS]}
					>
						{#if mounted}
							<DragHandle {sorter} id={list.id} ids={listIds} label={list.name} class="pl-1" />
						{/if}
						<a
							href={resolve('/(app)/einkauf/[id]', { id: list.id })}
							class={[
								'flex min-h-14 min-w-0 flex-1 items-center gap-3 py-3 pr-4 hover:bg-slate-50 dark:hover:bg-slate-800',
								mounted ? 'pl-1' : 'pl-4'
							]}
						>
							<Icon name="cart" class="size-5 shrink-0 text-teal-700 dark:text-teal-300" />
							<span class="min-w-0 flex-1 truncate text-lg font-medium">{list.name}</span>
							<span class="ui-hint">
								{list.openCount === 0 ? 'leer' : `${list.openCount} offen`}
							</span>
							<Icon name="chevronRight" class="size-5 shrink-0 text-slate-400" />
						</a>
					</li>
				{/each}
			</ul>
		{/if}
	</div>

	<div class="space-y-6">
		<form method="POST" action="?/create" class="space-y-3 ui-card" use:enhance>
			<h3 class="text-lg font-semibold">Neue Liste</h3>
			<div class="flex items-end gap-2">
				<div class="min-w-0 flex-1">
					<label for="new-list" class="sr-only">Name der neuen Liste</label>
					<input
						id="new-list"
						name="name"
						placeholder="z. B. Rewe, dm, Wochenmarkt"
						value={form?.create?.values.name ?? ''}
						required
						maxlength="50"
						autocomplete="off"
						class="ui-input"
					/>
				</div>
				<button type="submit" class="ui-btn-primary">Anlegen</button>
			</div>
			{#if form?.create?.errors.name}<p class="ui-field-error">{form.create.errors.name}</p>{/if}
		</form>

		<a
			href={resolve('/(app)/einkauf/stammartikel')}
			class="flex items-center justify-between ui-card hover:bg-slate-50 dark:hover:bg-slate-800"
		>
			<span>
				<span class="block font-medium">Stammartikel</span>
				<span class="block ui-hint">Was regelmäßig gekauft wird</span>
			</span>
			<Icon name="chevronRight" class="size-5 text-slate-400" />
		</a>

		<a
			href={resolve('/(app)/einkauf/statistik')}
			class="flex items-center gap-3 ui-card hover:bg-slate-50 dark:hover:bg-slate-800"
		>
			<span
				class="flex size-10 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700 dark:bg-teal-950 dark:text-teal-300"
			>
				<Icon name="chart" class="size-5" />
			</span>
			<span class="min-w-0 flex-1">
				<span class="block font-medium">Einkaufsstatistik</span>
				<span class="block ui-hint">Meistgekaufte Artikel, wie oft eingekauft wird</span>
			</span>
			<Icon name="chevronRight" class="size-5 text-slate-400" />
		</a>
	</div>
</div>

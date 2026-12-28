<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { flip } from 'svelte/animate';
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import DragHandle from '#lib/components/DragHandle.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Toast from '#lib/components/Toast.svelte';
	import TodoItemRow from '#lib/components/TodoItemRow.svelte';
	import { live } from '#lib/live.svelte.ts';
	import { DRAGGING_CLASS, Sortable } from '#lib/sortable.svelte.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	live('todos');

	// Listen sortieren per Ziehen.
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

	/** Reihenfolge, in der die Listen an Stelle `i` und `j` getauscht sind (für ↑↓). */
	function swapped(i: number, j: number): string[] {
		const ids = data.lists.map((l) => l.id);
		if (j < 0 || j >= ids.length) return ids;
		[ids[i], ids[j]] = [ids[j], ids[i]];
		return ids;
	}
	const listIds = $derived(lists.map((l) => l.id));

	const listClass = 'ui-list';
</script>

<svelte:head>
	<title>Todos · Familienplaner</title>
</svelte:head>

<div
	class="mx-auto max-w-xl space-y-8 lg:grid lg:max-w-6xl lg:grid-cols-2 lg:items-start lg:gap-8 lg:space-y-0"
>
	{#if form?.toggleError}
		<p role="alert" class="ui-alert-error lg:col-span-2">{form.toggleError}</p>
	{/if}
	<section class="space-y-3" aria-labelledby="todos-heading">
		<h2 id="todos-heading" class="text-xl font-bold">
			{data.device ? 'Alle Todos' : 'Meine Todos'}
			{#if data.todos.length > 0}
				<span class="font-normal text-slate-500 dark:text-slate-400">({data.todos.length})</span>
			{/if}
		</h2>
		{#if data.todos.length > 0}
			<ul class={listClass}>
				{#each data.todos as item (item.id)}
					<TodoItemRow
						{item}
						href={resolve('/(app)/todos/[id]/[itemId]', { id: item.listId, itemId: item.id })}
						context={item.listName}
						highlightOverdue
						viewer={data}
					/>
				{/each}
			</ul>
		{:else}
			<p class="ui-hint">
				{data.device ? 'Gerade ist nichts offen.' : 'Dir ist gerade nichts zugewiesen.'}
			</p>
		{/if}
	</section>

	<section class="space-y-3" aria-labelledby="lists-heading">
		<div class="flex items-center justify-between gap-3">
			<h2 id="lists-heading" class="text-xl font-bold">Listen</h2>
			<a
				href={data.editing ? resolve('/(app)/todos') : resolve('/(app)/todos?bearbeiten')}
				class="ui-link-tap px-2"
			>
				{data.editing ? 'Fertig' : 'Bearbeiten'}
			</a>
		</div>
		<form
			bind:this={reorderForm}
			method="POST"
			action="?/reorderLists"
			class="hidden"
			use:enhance={() =>
				async ({ update }) => {
					await update();
					sorter.settled();
				}}
		>
			{#each reorderIds as id (id)}<input type="hidden" name="order" value={id} />{/each}
		</form>
		{#if data.editing}
			<ul class="space-y-3">
				{#each data.lists as list, i (list.id)}
					{@const renameError = form?.rename?.id === list.id ? form.rename.error : undefined}
					<li class="space-y-3 ui-card">
						<form
							method="POST"
							action="?bearbeiten&/renameList"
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
									value={form?.rename?.id === list.id ? form.rename.name : list.name}
									required
									maxlength="60"
									autocomplete="off"
									aria-invalid={renameError ? 'true' : undefined}
									class="ui-input mt-0 min-w-0 flex-1"
								/>
								<button type="submit" class="ui-btn-secondary shrink-0">Speichern</button>
							</div>
						</form>
						{#if renameError}<p class="ui-field-error">{renameError}</p>{/if}
						<div class="flex items-center gap-2">
							{#each [{ dir: -1, icon: 'chevronUp', label: 'nach oben' }, { dir: 1, icon: 'chevronDown', label: 'nach unten' }] as const as m (m.dir)}
								{@const to = i + m.dir}
								<!-- Ohne JavaScript: neue Reihenfolge mit getauschtem Nachbarn senden. -->
								<form method="POST" action="?bearbeiten&/reorderLists" use:enhance>
									{#each swapped(i, to) as id (id)}
										<input type="hidden" name="order" value={id} />
									{/each}
									<button
										type="submit"
										disabled={to < 0 || to >= data.lists.length}
										aria-label="{list.name} {m.label}"
										class="ui-btn-secondary size-11 p-0 disabled:opacity-30"
									>
										<Icon name={m.icon} class="size-5" />
									</button>
								</form>
							{/each}
							<form
								method="POST"
								action="?bearbeiten&/deleteList"
								class="flex-1"
								use:enhance={({ cancel }) => {
									const extra =
										list.openCount > 0 ? ` Sie enthält noch ${list.openCount} offene Todos.` : '';
									if (!confirm(`Liste „${list.name}“ mit allen Einträgen löschen?${extra}`))
										cancel();
								}}
							>
								<input type="hidden" name="id" value={list.id} />
								<button type="submit" class="ui-btn-danger h-11 w-full py-0 text-sm">
									<Icon name="trash" class="size-5" /> Liste löschen
								</button>
							</form>
						</div>
					</li>
				{/each}
			</ul>
		{:else}
			<ul class={listClass}>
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
							href={resolve('/(app)/todos/[id]', { id: list.id })}
							class={[
								'flex min-h-14 min-w-0 flex-1 items-center gap-3 py-3 pr-4 hover:bg-slate-50 dark:hover:bg-slate-800',
								mounted ? 'pl-1' : 'pl-4'
							]}
						>
							<span class="min-w-0 flex-1 truncate font-medium">{list.name}</span>
							<span
								class={[
									'rounded-full px-2.5 py-0.5 text-sm font-semibold',
									list.openCount > 0
										? 'bg-teal-50 text-teal-800 dark:bg-teal-950 dark:text-teal-200'
										: 'text-slate-600 dark:text-slate-400'
								]}
							>
								{list.openCount}
								<span class="sr-only">offen</span>
							</span>
							<Icon name="chevronRight" class="size-5 text-slate-400" />
						</a>
					</li>
				{/each}
			</ul>
		{/if}

		<form method="POST" action="?/createList" use:enhance class="ui-card">
			<label for="new-list" class="ui-label">Neue Liste</label>
			<div class="flex gap-2">
				<input
					id="new-list"
					name="name"
					type="text"
					required
					maxlength="60"
					autocomplete="off"
					placeholder="z. B. Schule, Garten …"
					value={form?.createList?.name ?? ''}
					aria-invalid={form?.createList?.error ? 'true' : undefined}
					class="ui-input min-w-0 flex-1"
				/>
				<button type="submit" class="mt-1 ui-btn-primary">Anlegen</button>
			</div>
			{#if form?.createList?.error}
				<p class="mt-1 ui-field-error">{form.createList.error}</p>
			{/if}
		</form>
	</section>
</div>

<Toast message={form?.renamed ? 'Gespeichert.' : null} />

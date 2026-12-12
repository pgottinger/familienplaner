<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import Icon from '#lib/components/Icon.svelte';
	import TodoItemRow from '#lib/components/TodoItemRow.svelte';
	import { live } from '#lib/live.svelte.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	live('todos');

	const listClass =
		'divide-y divide-slate-200 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900';
</script>

<svelte:head>
	<title>Todos · Familienplaner</title>
</svelte:head>

<div
	class="mx-auto max-w-xl space-y-8 lg:grid lg:max-w-6xl lg:grid-cols-2 lg:items-start lg:gap-8 lg:space-y-0"
>
	<section class="space-y-3" aria-labelledby="mine-heading">
		<h2 id="mine-heading" class="text-xl font-bold">
			Meine Todos
			{#if data.mine.length > 0}
				<span class="font-normal text-slate-500 dark:text-slate-400">({data.mine.length})</span>
			{/if}
		</h2>
		{#if data.mine.length > 0}
			<ul class={listClass}>
				{#each data.mine as item (item.id)}
					<TodoItemRow
						{item}
						href={resolve('/(app)/todos/[id]/[itemId]', { id: item.listId, itemId: item.id })}
						context={item.listName}
						highlightOverdue
					/>
				{/each}
			</ul>
		{:else}
			<p class="ui-hint">Dir ist gerade nichts zugewiesen.</p>
		{/if}
	</section>

	<section class="space-y-3" aria-labelledby="lists-heading">
		<h2 id="lists-heading" class="text-xl font-bold">Listen</h2>
		<ul class={listClass}>
			{#each data.lists as list (list.id)}
				<li>
					<a
						href={resolve('/(app)/todos/[id]', { id: list.id })}
						class="flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800"
					>
						<span class="min-w-0 flex-1 truncate font-medium">{list.name}</span>
						<span
							class={[
								'rounded-full px-2.5 py-0.5 text-sm font-semibold',
								list.openCount > 0
									? 'bg-teal-50 text-teal-800 dark:bg-teal-950 dark:text-teal-200'
									: 'text-slate-400 dark:text-slate-500'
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

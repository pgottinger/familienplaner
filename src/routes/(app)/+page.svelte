<!--
	Startseite „Mein Tag“: persönlicher Überblick der angemeldeten Person.
	Abschnitte erscheinen in der Reihenfolge, in der man morgens draufschaut:
	Termine (ab Phase 2), eigene Todos, Einkauf. Aktualisiert sich live.
-->
<script lang="ts">
	import { resolve } from '$app/paths';
	import { live } from '#lib/live.svelte.ts';
	import Icon from '#lib/components/Icon.svelte';
	import TodoItemRow from '#lib/components/TodoItemRow.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	live('todos', 'shopping');

	const dateLabel = $derived(
		new Intl.DateTimeFormat('de-DE', {
			weekday: 'long',
			day: 'numeric',
			month: 'long',
			timeZone: 'Europe/Berlin'
		}).format(new Date(`${data.today}T12:00:00Z`))
	);

	const shoppingOpen = $derived(data.shopping.reduce((sum, l) => sum + l.openCount, 0));

	const listClass =
		'divide-y divide-slate-200 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900';
	const sectionHead = 'flex items-baseline justify-between gap-3';
</script>

<div class="mx-auto max-w-xl space-y-8">
	<div>
		<h2 class="text-2xl font-bold">Hallo {data.person?.name ?? ''}!</h2>
		<p class="mt-1 text-slate-600 dark:text-slate-400">{dateLabel}</p>
	</div>

	<!-- Termine: Platzhalter bis Phase 2 -->
	<section class="space-y-3" aria-labelledby="termine-heading">
		<div class={sectionHead}>
			<h3 id="termine-heading" class="text-lg font-bold">Termine</h3>
		</div>
		<p
			class="flex items-center gap-3 rounded-2xl border border-dashed border-slate-300 px-4 py-3 text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400"
		>
			<Icon name="calendar" class="size-5 shrink-0" />
			Deine Termine aus dem Familienkalender erscheinen hier ab Phase 2.
		</p>
	</section>

	<!-- Eigene Todos: überfällig und in den nächsten Tagen fällig -->
	<section class="space-y-3" aria-labelledby="todos-heading">
		<div class={sectionHead}>
			<h3 id="todos-heading" class="text-lg font-bold">
				Meine Todos
				{#if data.todos.length > 0}
					<span class="font-normal text-slate-500 dark:text-slate-400">({data.todos.length})</span>
				{/if}
			</h3>
			<a href={resolve('/(app)/todos')} class="text-sm ui-link">Alle Todos</a>
		</div>

		{#if data.todos.length > 0}
			<ul class={listClass}>
				{#each data.todos as item (item.id)}
					<TodoItemRow
						{item}
						href={resolve('/(app)/todos/[id]/[itemId]', { id: item.listId, itemId: item.id })}
						context={item.listName}
						highlightOverdue
					/>
				{/each}
			</ul>
		{:else}
			<p class="ui-hint">
				In den nächsten {data.todoHorizonDays} Tagen ist für dich nichts fällig.
			</p>
		{/if}

		{#if data.todosLaterCount > 0}
			<p class="text-sm text-slate-600 dark:text-slate-400">
				<a href={resolve('/(app)/todos')} class="ui-link">
					{data.todosLaterCount}
					{data.todosLaterCount === 1 ? 'weiteres Todo' : 'weitere Todos'}
				</a>
				später oder ohne Datum.
			</p>
		{/if}
	</section>

	<!-- Einkauf: offene Artikel und Vorschläge je Liste -->
	<section class="space-y-3" aria-labelledby="einkauf-heading">
		<div class={sectionHead}>
			<h3 id="einkauf-heading" class="text-lg font-bold">
				Einkauf
				{#if shoppingOpen > 0}
					<span class="font-normal text-slate-500 dark:text-slate-400">({shoppingOpen})</span>
				{/if}
			</h3>
			<a href={resolve('/(app)/einkauf')} class="text-sm ui-link">Alle Listen</a>
		</div>

		{#if data.shopping.length > 0}
			<ul class={listClass}>
				{#each data.shopping as list (list.id)}
					<li>
						<a
							href={resolve('/(app)/einkauf/[id]', { id: list.id })}
							class="flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/60"
						>
							<Icon name="cart" class="size-5 shrink-0 text-teal-700 dark:text-teal-300" />
							<span class="min-w-0 flex-1">
								<span class="block truncate font-medium">{list.name}</span>
								<span class="block text-sm text-slate-600 dark:text-slate-400">
									{#if list.openCount === 0}
										nichts offen
									{:else}
										{list.openCount} Artikel offen
									{/if}
									{#if list.suggestionCount > 0}
										<span class="text-amber-700 dark:text-amber-400">
											· {list.suggestionCount}
											{list.suggestionCount === 1 ? 'Vorschlag' : 'Vorschläge'}
										</span>
									{/if}
								</span>
							</span>
							<Icon name="chevronRight" class="size-5 shrink-0 text-slate-400" />
						</a>
					</li>
				{/each}
			</ul>
		{:else}
			<p class="ui-hint">Noch keine Einkaufsliste angelegt.</p>
		{/if}
	</section>

	<p class="text-center text-xs text-slate-500 dark:text-slate-500">
		Essensplan und Wochenaufgaben erscheinen hier, sobald sie fertig sind (Phase 3 und 4).
	</p>
</div>

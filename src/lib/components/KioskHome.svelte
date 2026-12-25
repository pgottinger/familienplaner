<!--
	Startseite am Familiengerät (Kioskmodus): Überblick für die ganze Familie statt
	„Mein Tag“ – Termine aller heute und die nächsten 7 Tage, aktuelle Aufgaben mit Zuständigen
	(zum Abhaken), Schule heute/morgen, fällige Todos aller, Essen und Einkauf. Wer abhakt, wählt sich über „Wer bist du?“.
-->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import Avatar from './Avatar.svelte';
	import Icon from './Icon.svelte';
	import TodoCheck from './TodoCheck.svelte';
	import TodoItemRow from './TodoItemRow.svelte';
	import SchoolCard from './school/SchoolCard.svelte';
	import type { CardEntry } from '#lib/school/card.ts';
	import { OFFLINE_OFF } from '#lib/connection.svelte.ts';
	import { FAMILY_COLOR, colorsFor, stripe } from '#lib/calendar/colors.ts';
	import { chipTime, relativeDay } from '#lib/calendar/format.ts';
	import type { CalendarEvent } from '#lib/calendar/types.ts';
	import { doneChores, doneDetail } from '#lib/chores/done.ts';
	import { occurrenceLabel } from '#lib/chores/format.ts';
	import { addDays } from '#lib/dates.ts';
	import type { Period } from '#lib/chores/periods.ts';

	type PersonRef = { id: string; name: string; kuerzel: string; farbe: string };

	interface Props {
		today: string;
		dateLabel: string;
		persons: PersonRef[];
		days: { date: string; events: CalendarEvent[] }[] | null;
		chores: {
			id: string;
			name: string;
			frequency: Period;
			occurrence: {
				periodStart: string;
				periodEnd: string;
				assignees: PersonRef[];
				done: boolean;
				doneBy: PersonRef | null;
				doneAt: number | null;
			};
		}[];
		todos: {
			upcoming: {
				id: string;
				listId: string;
				listName: string;
				title: string;
				note: string | null;
				due: { label: string; tone: 'overdue' | 'today' | 'soon' | 'later' } | null;
				assignees: PersonRef[];
				done: boolean;
				doneByName: string | null;
			}[];
			laterCount: number;
		};
		meals: { date: string; title: string | null; isText: boolean; recipeId: string | null }[];
		shopping: { id: string; name: string; openCount: number }[];
		/** Schule (Issue #66): je Kind mit Plan die nächsten Werktage. */
		school: CardEntry[];
		/** Ohne Verbindung: alles außer Einkauf ausgegraut und nicht bedienbar. */
		offline?: boolean;
	}

	let {
		today,
		dateLabel,
		persons,
		days,
		chores,
		todos,
		meals,
		shopping,
		school,
		offline = false
	}: Props = $props();

	// Nur Einkaufslisten mit offenen Artikeln
	const shoppingFilled = $derived(shopping.filter((l) => l.openCount > 0));

	// Heute und morgen immer zeigen – auch ohne Termine (an der Wand klarer);
	// die weiteren Tage nur, wenn etwas ansteht.
	const calendarDays = $derived.by(() => {
		if (!days) return null;
		const tomorrow = addDays(today, 1);
		const fixed = [today, tomorrow].map((date) => ({
			date,
			events: days.find((d) => d.date === date)?.events ?? []
		}));
		return [...fixed, ...days.filter((d) => d.date > tomorrow)];
	});

	const openChores = $derived(chores.filter((c) => !c.occurrence.done));
	const done = $derived(doneChores(chores));

	function colorsOf(event: CalendarEvent): string[] {
		const c = colorsFor(event.personIds, persons);
		return c.length ? c : [FAMILY_COLOR];
	}
	const eventPersons = (event: CalendarEvent) =>
		persons.filter((p) => event.personIds.includes(p.id));

	const listClass = 'ui-list';
	const sectionHead = 'flex items-baseline justify-between gap-3';
</script>

<div class="space-y-6">
	<div>
		<h2 class="text-3xl font-bold">{dateLabel}</h2>
	</div>

	<!--
		Feste Spalten statt Fließtext-Spalten, damit an der Wand alles an seinem Platz bleibt:
		quer (ab lg) Termine | Aufgaben + Todos | Essen + Einkauf; hochkant (md) zwei Spalten,
		Essen und Einkauf darunter nebeneinander; am Handy untereinander.
	-->
	<div class={['grid items-start gap-8 md:grid-cols-2', days && 'lg:grid-cols-3']}>
		{#if days}
			<div class="space-y-8">
				<!-- Termine aller: heute, morgen und die weiteren Tage bis heute + 7 -->
				<section
					class={['space-y-3', offline && OFFLINE_OFF]}
					inert={offline}
					aria-labelledby="k-termine"
				>
					<div class={sectionHead}>
						<h3 id="k-termine" class="text-lg font-bold">Termine</h3>
						<a href={resolve('/(app)/kalender')} class="text-sm ui-link">Kalender</a>
					</div>
					{#if calendarDays}
						<ul class={listClass}>
							{#each calendarDays as day (day.date)}
								<li
									class={[
										'bg-slate-50 px-4 py-1.5 text-xs font-semibold tracking-wide uppercase dark:bg-slate-800/60',
										day.date === today
											? 'text-teal-800 dark:text-teal-200'
											: 'text-slate-500 dark:text-slate-400'
									]}
								>
									{relativeDay(day.date, today)}
								</li>
								{#if day.events.length === 0}
									<li class="px-4 py-3 text-sm text-slate-500 dark:text-slate-400">
										Keine Termine
									</li>
								{/if}
								{#each day.events as event (event.id)}
									{@const time = chipTime(event, day.date)}
									{@const who = eventPersons(event)}
									<li class="relative flex min-h-14 items-center gap-3 py-2.5 pr-4 pl-5">
										<span
											class="absolute inset-y-0 left-0 w-1.5"
											style:background={stripe(colorsOf(event))}
										></span>
										<span
											class="w-14 shrink-0 text-sm font-semibold text-slate-700 tabular-nums dark:text-slate-300"
										>
											{#if time}{time}{:else}<span class="text-xs font-normal">ganztägig</span>{/if}
										</span>
										<span class="min-w-0 flex-1">
											<span class="block font-medium break-words">{event.title}</span>
											{#if event.location}
												<span class="block truncate text-sm text-slate-600 dark:text-slate-400">
													{event.location}
												</span>
											{/if}
										</span>
										{#if who.length > 0}
											<span class="flex shrink-0 -space-x-1">
												{#each who as p (p.id)}
													<Avatar
														person={p}
														size="sm"
														class="ring-2 ring-white dark:ring-slate-900"
													/>
												{/each}
											</span>
										{:else}
											<span class="shrink-0 text-xs text-slate-500 dark:text-slate-400">
												Familie
											</span>
										{/if}
									</li>
								{/each}
							{/each}
						</ul>
					{/if}
				</section>
			</div>
		{/if}
		<div class="space-y-8">
			<!-- Schule heute/morgen für alle Kinder: aus um, Mitnehmen (bleibt offline sichtbar) -->
			<SchoolCard entries={school} large headingId="k-schule" />
			<!-- Aufgaben im aktuellen Zeitraum -->
			<section
				class={['space-y-3', offline && OFFLINE_OFF]}
				inert={offline}
				aria-labelledby="k-aufgaben"
			>
				<div class={sectionHead}>
					<h3 id="k-aufgaben" class="text-lg font-bold">
						Aufgaben
						{#if openChores.length > 0}
							<span class="font-normal text-slate-500 dark:text-slate-400">
								({openChores.length})
							</span>
						{/if}
					</h3>
					<a href={resolve('/(app)/aufgaben')} class="text-sm ui-link">Wochenaufgaben</a>
				</div>
				{#if openChores.length > 0}
					<ul class={listClass}>
						{#each openChores as chore (chore.id)}
							{@const occ = chore.occurrence}
							<li class="flex items-center gap-2 py-2 pr-4 pl-1">
								<form method="POST" action="?/choreDone" use:enhance>
									<input type="hidden" name="chore" value={chore.id} />
									<input type="hidden" name="start" value={occ.periodStart} />
									<input type="hidden" name="done" value="1" />
									<button
										type="submit"
										class="group flex size-12 items-center justify-center"
										aria-label="{chore.name} abhaken"
									>
										<TodoCheck checked={false} />
									</button>
								</form>
								<span class="min-w-0 flex-1">
									<a
										href={resolve('/(app)/aufgaben/[id]', { id: chore.id })}
										class="block font-medium break-words hover:underline"
									>
										{chore.name}
									</a>
									<span class="block text-sm text-slate-600 dark:text-slate-400">
										{occurrenceLabel(chore.frequency, occ.periodStart, occ.periodEnd, today)}
									</span>
								</span>
								{#if occ.assignees.length > 0}
									<span class="flex shrink-0 -space-x-1">
										{#each occ.assignees as p (p.id)}
											<Avatar person={p} size="md" class="ring-2 ring-white dark:ring-slate-900" />
										{/each}
									</span>
								{:else}
									<span class="shrink-0 text-sm font-medium text-amber-700 dark:text-amber-400">
										offen
									</span>
								{/if}
							</li>
						{/each}
					</ul>
				{:else if chores.length > 0}
					<p class="ui-hint">Alles erledigt!</p>
				{:else}
					<p class="ui-hint">Noch keine Aufgaben angelegt.</p>
				{/if}
				<!--
					Erledigtes zugeklappt (Issue #83, Muster „Erledigtes“ der UX-Richtlinien).
					<details> geht ohne JS, und der Zustand bleibt beim Live-Neuladen erhalten.
				-->
				{#if done.length > 0}
					<details class="group open:space-y-3">
						<summary
							class="flex min-h-11 cursor-pointer list-none items-center gap-1 px-1 ui-section-title [&::-webkit-details-marker]:hidden"
						>
							<Icon name="chevronRight" class="size-4 transition-transform group-open:rotate-90" />
							Erledigt ({done.length})
						</summary>
						<ul class={listClass} aria-label="Erledigte Aufgaben">
							{#each done as entry (entry.id)}
								{@const detail = doneDetail(entry, today)}
								<li class="flex min-h-14 items-center gap-3 px-4 py-2.5">
									<span class="min-w-0 flex-1">
										<a
											href={resolve('/(app)/aufgaben/[id]', { id: entry.id })}
											class="block font-medium break-words text-slate-700 hover:underline dark:text-slate-300"
										>
											{entry.name}
										</a>
										{#if detail}
											<span class="block text-sm text-slate-600 dark:text-slate-400">{detail}</span>
										{/if}
									</span>
									{#if entry.doneBy}
										<Avatar
											person={entry.doneBy}
											size="md"
											class="shrink-0 ring-2 ring-white dark:ring-slate-900"
										/>
									{/if}
								</li>
							{/each}
						</ul>
					</details>
				{/if}
			</section>
			<!-- Fällige Todos aller (überfällig und die nächsten 7 Tage) -->
			<section
				class={['space-y-3', offline && OFFLINE_OFF]}
				inert={offline}
				aria-labelledby="k-todos"
			>
				<div class={sectionHead}>
					<h3 id="k-todos" class="text-lg font-bold">
						Todos
						{#if todos.upcoming.length > 0}
							<span class="font-normal text-slate-500 dark:text-slate-400">
								({todos.upcoming.length})
							</span>
						{/if}
					</h3>
					<a href={resolve('/(app)/todos')} class="text-sm ui-link">Alle Todos</a>
				</div>
				{#if todos.upcoming.length > 0}
					<ul class={listClass}>
						{#each todos.upcoming as item (item.id)}
							<TodoItemRow
								{item}
								href={resolve('/(app)/todos/[id]/[itemId]', { id: item.listId, itemId: item.id })}
								context={item.listName}
								highlightOverdue
							/>
						{/each}
					</ul>
				{:else}
					<p class="ui-hint">In den nächsten 7 Tagen ist nichts fällig.</p>
				{/if}
				{#if todos.laterCount > 0}
					<p class="text-sm text-slate-600 dark:text-slate-400">
						<a href={resolve('/(app)/todos')} class="ui-link">
							{todos.laterCount}
							{todos.laterCount === 1 ? 'weiteres Todo' : 'weitere Todos'}
						</a>
						später oder ohne Datum.
					</p>
				{/if}
			</section>
		</div>
		<div
			class={[
				'grid content-start gap-8',
				days && 'md:col-span-2 md:grid-cols-2 lg:col-span-1 lg:grid-cols-1'
			]}
		>
			<!-- Essen der nächsten 5 Tage -->
			<section
				class={['space-y-3', offline && OFFLINE_OFF]}
				inert={offline}
				aria-labelledby="k-essen"
			>
				<div class={sectionHead}>
					<h3 id="k-essen" class="text-lg font-bold">Essen</h3>
					<a href={resolve('/(app)/essen')} class="text-sm ui-link">Essensplan</a>
				</div>
				<ul class={listClass}>
					{#each meals as meal (meal.date)}
						<li>
							<a
								href={meal.recipeId
									? resolve('/(app)/essen/rezepte/[id]', { id: meal.recipeId })
									: resolve('/(app)/essen/tag/[date]', { date: meal.date })}
								class="flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/60"
							>
								<Icon name="meal" class="size-5 shrink-0 text-teal-700 dark:text-teal-300" />
								<span class="w-24 shrink-0 text-sm text-slate-600 dark:text-slate-400">
									{relativeDay(meal.date, today)}
								</span>
								<span
									class={[
										'min-w-0 flex-1 truncate',
										meal.title ? 'font-medium' : 'text-slate-500 dark:text-slate-400',
										meal.isText && 'italic'
									]}
								>
									{meal.title ?? 'noch nichts geplant'}
								</span>
							</a>
						</li>
					{/each}
				</ul>
			</section>
			<!-- Einkauf -->
			{#if shopping.length > 0}
				<section class="space-y-3" aria-labelledby="k-einkauf">
					<div class={sectionHead}>
						<h3 id="k-einkauf" class="text-lg font-bold">Einkauf</h3>
						<a href={resolve('/(app)/einkauf')} class="text-sm ui-link">Alle Listen</a>
					</div>
					{#if shoppingFilled.length > 0}
						<ul class={listClass}>
							{#each shoppingFilled as list (list.id)}
								<li>
									<a
										href={resolve('/(app)/einkauf/[id]', { id: list.id })}
										class="flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/60"
									>
										<Icon name="cart" class="size-5 shrink-0 text-teal-700 dark:text-teal-300" />
										<span class="min-w-0 flex-1 truncate font-medium">{list.name}</span>
										<span class="text-sm text-slate-600 dark:text-slate-400">
											{list.openCount} offen
										</span>
									</a>
								</li>
							{/each}
						</ul>
					{:else}
						<p class="ui-hint">Nichts einzukaufen.</p>
					{/if}
				</section>
			{/if}
		</div>
	</div>
</div>

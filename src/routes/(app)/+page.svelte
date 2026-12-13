<!--
	Startseite „Mein Tag“: persönlicher Überblick der angemeldeten Person.
	Abschnitte erscheinen in der Reihenfolge, in der man morgens draufschaut:
	Termine, eigene Todos, Aufgaben, Essen, Einkauf. Aktualisiert sich live.
-->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { untrack } from 'svelte';
	import { live } from '#lib/live.svelte.ts';
	import {
		cacheOfflinePages,
		checkConnection,
		startOfflineSync
	} from '#lib/shopping/offline.svelte.ts';
	import Icon from '#lib/components/Icon.svelte';
	import KioskHome from '#lib/components/KioskHome.svelte';
	import TodoCheck from '#lib/components/TodoCheck.svelte';
	import TodoItemRow from '#lib/components/TodoItemRow.svelte';
	import { occurrenceLabel } from '#lib/chores/format.ts';
	import { FAMILY_COLOR, colorsFor, stripe } from '#lib/calendar/colors.ts';
	import { chipTime, relativeDay, untilLabel } from '#lib/calendar/format.ts';
	import type { CalendarEvent } from '#lib/calendar/types.ts';
	import { groupUpcoming } from '#lib/calendar/upcoming.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	live('todos', 'shopping', 'calendar', 'meals', 'chores');

	// Offline (Issue #32): Startseite und Einkaufslisten für offline speichern lassen,
	// Verbindung prüfen (auch wenn nur der Pi nicht antwortet) und wartende
	// Einkaufsänderungen übertragen.
	/** Server erreichbar? Eigener Zustand: der Einkaufs-Abgleich meldet bei leerer
	 * Warteschlange „fertig“, ohne den Server gefragt zu haben. */
	let reachable = $state(true);
	const check = () =>
		checkConnection().then((online) => {
			reachable = online;
			return online;
		});

	$effect(() => {
		const stop = startOfflineSync();
		void check().then((online) => {
			if (online) {
				cacheOfflinePages([
					'/',
					'/einkauf',
					...untrack(() => data.shopping).map((l) => `/einkauf/${l.id}`)
				]);
			}
		});
		const onVisible = () => {
			if (document.visibilityState === 'visible') void check();
		};
		const onOnline = () => void check();
		const onOffline = () => (reachable = false);
		document.addEventListener('visibilitychange', onVisible);
		window.addEventListener('online', onOnline);
		window.addEventListener('offline', onOffline);
		return () => {
			stop();
			document.removeEventListener('visibilitychange', onVisible);
			window.removeEventListener('online', onOnline);
			window.removeEventListener('offline', onOffline);
		};
	});

	/** Offline gesperrte Bereiche: sichtbar zum Nachsehen, aber ausgegraut und nicht bedienbar. */
	const OFFLINE_OFF = 'opacity-50 grayscale select-none';

	const loadedTime = $derived(
		new Intl.DateTimeFormat('de-DE', {
			weekday: 'short',
			hour: '2-digit',
			minute: '2-digit',
			timeZone: 'Europe/Berlin'
		}).format(new Date(data.loadedAt))
	);

	const upcoming = $derived(
		data.calendar ? groupUpcoming(data.calendar.mine, data.calendar.family, data.today) : []
	);

	function colorsOf(event: CalendarEvent): string[] {
		const c = colorsFor(event.personIds, data.calendar?.persons ?? []);
		return c.length ? c : [FAMILY_COLOR];
	}

	/** „mit Ben, Clara“ bei gemeinsamen Terminen. */
	function withOthers(event: CalendarEvent): string {
		const others = (data.calendar?.persons ?? []).filter(
			(p) => p.id !== data.person?.id && event.personIds.includes(p.id)
		);
		return others.length ? `mit ${others.map((p) => p.name).join(', ')}` : '';
	}

	/** Detailansicht im Kalender (Monat des angezeigten Tags). */
	function eventHref(event: CalendarEvent, date: string): string {
		const month = date.slice(0, 7);
		const query = month === data.today.slice(0, 7) ? '' : `monat=${month}&`;
		return `${resolve('/(app)/kalender')}?${query}termin=${encodeURIComponent(event.id)}`;
	}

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

{#if !reachable}
	<p
		role="status"
		class="mx-auto mb-4 flex max-w-xl items-center gap-2 rounded-lg bg-slate-200 px-3 py-2 text-sm font-medium text-slate-800 lg:max-w-none dark:bg-slate-800 dark:text-slate-200"
	>
		<Icon name="offline" class="size-5 shrink-0" />
		<span>
			Offline – Stand von {loadedTime}. Nur die Einkaufslisten gehen ohne Verbindung, Änderungen
			werden später übertragen.
		</span>
	</p>
{/if}

{#if data.kiosk}
	<!-- Familiengerät: Überblick für alle statt „Mein Tag“ -->
	<KioskHome
		today={data.today}
		{dateLabel}
		persons={data.calendar?.persons ?? []}
		days={data.kiosk.days}
		chores={data.kiosk.chores}
		todos={data.kiosk.todos}
		meals={data.kiosk.meals}
		offline={!reachable}
		shopping={data.shopping}
	/>
{:else}
	<div class="mx-auto max-w-xl space-y-8 lg:max-w-none">
		<div>
			<h2 class="text-2xl font-bold">Hallo {data.person?.name ?? ''}!</h2>
			<p class="mt-1 text-slate-600 dark:text-slate-400">{dateLabel}</p>
		</div>

		<!-- Abschnitte: am Handy untereinander, auf breiten Bildschirmen in 2 bzw. 3 Spalten -->
		<div
			class="space-y-8 lg:columns-2 lg:gap-8 lg:space-y-0 2xl:columns-3 [&>section]:break-inside-avoid lg:[&>section]:mb-8"
		>
			<!-- Termine: eigene (heute + 7 Tage) und heutige Familientermine -->
			{#if data.calendar}
				<section
					class={['space-y-3', !reachable && OFFLINE_OFF]}
					inert={!reachable}
					aria-labelledby="termine-heading"
				>
					<div class={sectionHead}>
						<h3 id="termine-heading" class="text-lg font-bold">Meine Termine</h3>
						<a href={resolve('/(app)/kalender')} class="text-sm ui-link">Kalender</a>
					</div>

					{#if upcoming.length > 0}
						<ul class={listClass}>
							{#each upcoming as group (group.date)}
								<li
									class={[
										'bg-slate-50 px-4 py-1.5 text-xs font-semibold tracking-wide uppercase dark:bg-slate-800/60',
										group.date === data.today
											? 'text-teal-800 dark:text-teal-200'
											: 'text-slate-500 dark:text-slate-400'
									]}
								>
									{relativeDay(group.date, data.today)}
								</li>
								{#each group.events as event (event.id)}
									{@const colors = colorsOf(event)}
									{@const time = chipTime(event, group.date)}
									<li>
										<!-- eslint-disable svelte/no-navigation-without-resolve -- Pfad aus resolve(), nur Query ergänzt -->
										<a
											href={eventHref(event, group.date)}
											class="relative flex min-h-14 items-center gap-3 py-2.5 pr-4 pl-5 hover:bg-slate-50 dark:hover:bg-slate-800/60"
										>
											<span
												class="absolute inset-y-0 left-0 w-1.5"
												style:background={stripe(colors)}
											></span>
											<span
												class="w-14 shrink-0 text-sm font-semibold text-slate-700 tabular-nums dark:text-slate-300"
											>
												{#if time}{time}{:else}<span class="text-xs font-normal">
														ganztägig
													</span>{/if}
											</span>
											<span class="min-w-0 flex-1">
												<span class="block font-medium break-words">{event.title}</span>
												{#if event.location || untilLabel(event) || event.personIds.length !== 1}
													<span class="block truncate text-sm text-slate-600 dark:text-slate-400">
														{[
															event.personIds.length === 0 ? 'Familie' : withOthers(event),
															untilLabel(event),
															event.location
														]
															.filter(Boolean)
															.join(' · ')}
													</span>
												{/if}
											</span>
											<Icon name="chevronRight" class="size-5 shrink-0 text-slate-400" />
										</a>
										<!-- eslint-enable svelte/no-navigation-without-resolve -->
									</li>
								{/each}
							{/each}
						</ul>
					{:else}
						<p class="ui-hint">
							Heute und in den nächsten {data.calendar.horizonDays} Tagen hast du keine Termine.
						</p>
					{/if}
				</section>
			{/if}

			<!-- Eigene Todos: überfällig und in den nächsten Tagen fällig -->
			<section
				class={['space-y-3', !reachable && OFFLINE_OFF]}
				inert={!reachable}
				aria-labelledby="todos-heading"
			>
				<div class={sectionHead}>
					<h3 id="todos-heading" class="text-lg font-bold">
						Meine Todos
						{#if data.todos.length > 0}
							<span class="font-normal text-slate-500 dark:text-slate-400">
								({data.todos.length})
							</span>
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

			<!-- Eigene Aufgaben im aktuellen Zeitraum und offene zum Übernehmen -->
			<section
				class={['space-y-3', !reachable && OFFLINE_OFF]}
				inert={!reachable}
				aria-labelledby="aufgaben-heading"
			>
				<div class={sectionHead}>
					<h3 id="aufgaben-heading" class="text-lg font-bold">
						Meine Aufgaben
						{#if data.chores.mine.length > 0}
							<span class="font-normal text-slate-500 dark:text-slate-400">
								({data.chores.mine.length})
							</span>
						{/if}
					</h3>
					<a href={resolve('/(app)/aufgaben')} class="text-sm ui-link">Wochenaufgaben</a>
				</div>

				{#if data.chores.mine.length > 0}
					<ul class={listClass}>
						{#each data.chores.mine as chore (chore.id)}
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
										{occurrenceLabel(chore.frequency, occ.periodStart, occ.periodEnd, data.today)}
										{#if occ.assignees.length > 1}
											· mit {occ.assignees
												.filter((p) => p.id !== data.person?.id)
												.map((p) => p.name)
												.join(', ')}
										{/if}
									</span>
								</span>
							</li>
						{/each}
					</ul>
				{:else}
					<p class="ui-hint">Gerade ist keine Aufgabe für dich offen.</p>
				{/if}

				{#if data.chores.unassigned > 0}
					<p class="text-sm text-slate-600 dark:text-slate-400">
						<a href={resolve('/(app)/aufgaben')} class="ui-link">
							{data.chores.unassigned}
							{data.chores.unassigned === 1 ? 'Aufgabe' : 'Aufgaben'}
						</a>
						{data.chores.unassigned === 1 ? 'hat' : 'haben'} noch niemanden – magst du übernehmen?
					</p>
				{/if}
			</section>

			<!-- Essen heute und morgen -->
			<section
				class={['space-y-3', !reachable && OFFLINE_OFF]}
				inert={!reachable}
				aria-labelledby="essen-heading"
			>
				<div class={sectionHead}>
					<h3 id="essen-heading" class="text-lg font-bold">Essen</h3>
					<a href={resolve('/(app)/essen')} class="text-sm ui-link">Essensplan</a>
				</div>
				<ul class={listClass}>
					{#each data.meals as meal, i (meal.date)}
						<li>
							<a
								href={meal.recipeId
									? resolve('/(app)/essen/rezepte/[id]', { id: meal.recipeId })
									: resolve('/(app)/essen/tag/[date]', { date: meal.date })}
								class="flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/60"
							>
								<Icon name="meal" class="size-5 shrink-0 text-teal-700 dark:text-teal-300" />
								<span class="w-16 shrink-0 text-sm text-slate-600 dark:text-slate-400">
									{i === 0 ? 'Heute' : 'Morgen'}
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
								<Icon name="chevronRight" class="size-5 shrink-0 text-slate-400" />
							</a>
						</li>
					{/each}
				</ul>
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
		</div>
	</div>
{/if}

<!--
	Wochenaufgaben: eine Woche (Mo–So) mit allen Aufgaben, gruppiert nach Häufigkeit.
	Tägliche Aufgaben zeigen sieben Tage zum Abhaken, alle anderen ein Mal pro Zeitraum.
	Offene Aufgaben kann jede Person übernehmen. Aktualisiert sich live.
-->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { onMount, tick } from 'svelte';
	import { flip } from 'svelte/animate';
	import Avatar from '#lib/components/Avatar.svelte';
	import DragHandle from '#lib/components/DragHandle.svelte';
	import { DRAGGING_CLASS, Sortable } from '#lib/sortable.svelte.ts';
	import Icon from '#lib/components/Icon.svelte';
	import TodoCheck from '#lib/components/TodoCheck.svelte';
	import { live } from '#lib/live.svelte.ts';
	import { addDays } from '#lib/chores/periods.ts';
	import { occurrenceLabel, weekRangeLabel, weekdayShort } from '#lib/chores/format.ts';
	import { reopenLock } from '#lib/score/undo.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	live('chores');

	type ChoreView = (typeof data.chores)[number];

	const groups = $derived(
		(
			[
				['day', 'Täglich'],
				['week', 'Wöchentlich'],
				['month', 'Monatlich']
			] as const
		)
			.map(([unit, title]) => ({
				unit,
				title,
				chores: data.chores.filter((c) => c.frequency.unit === unit)
			}))
			.filter((g) => g.chores.length > 0)
	);

	const base = resolve('/(app)/aufgaben');
	function weekHref(monday: string, onlyMine: boolean): string {
		const parts = [
			monday !== data.currentMonday ? `woche=${monday}` : '',
			onlyMine ? 'meine' : ''
		].filter(Boolean);
		return parts.length ? `${base}?${parts.join('&')}` : base;
	}
	/** Action-URL, die Woche und Filter behält (auch ohne JavaScript). */
	function act(name: 'done' | 'take' | 'reorder'): string {
		const q = weekHref(data.monday, data.onlyMine).slice(base.length);
		return q ? `${q}&/${name}` : `?/${name}`;
	}
	const detailHref = (id: string) => resolve('/(app)/aufgaben/[id]', { id });
	const names = (persons: { name: string }[]) => persons.map((p) => p.name).join(', ');
	/** Von jemand anderem erledigt: nur diese Person und Eltern öffnen wieder (TM-06). */
	const lockOf = (occ: ChoreView['occurrences'][number]) =>
		occ.done ? reopenLock(occ.doneBy, data) : null;

	function dayLabel(chore: ChoreView, occ: ChoreView['occurrences'][number]): string {
		const who = occ.done
			? `erledigt${occ.doneBy ? ` von ${occ.doneBy.name}` : ''}`
			: occ.assignees.length
				? names(occ.assignees)
				: 'offen';
		return `${chore.name}, ${weekdayShort(occ.periodStart)} ${occ.periodStart.slice(8, 10)}.${occ.periodStart.slice(5, 7)}.: ${who}`;
	}

	// Ziehen und Ablegen innerhalb einer Gruppe (gemeinsames Verhalten, #lib/sortable.svelte.ts).
	type Unit = 'day' | 'week' | 'month';
	let mounted = $state(false);
	onMount(() => (mounted = true));
	let reorderForm: HTMLFormElement | undefined = $state();
	let reorderId = $state('');
	let reorderBefore = $state('');
	let reorderAfter = $state('');
	/** Zuletzt gespeicherte Gruppe – deren Reihenfolge gilt bis zur Antwort des Servers. */
	let savedUnit: Unit | null = null;

	function save(unit: Unit, id: string, order: string[]) {
		const to = order.indexOf(id);
		savedUnit = unit;
		reorderId = id;
		// Nachbarn aus der sichtbaren Liste; bei „Meine“ fehlen ggf. Aufgaben dazwischen.
		reorderBefore = order[to + 1] ?? '';
		reorderAfter = order[to - 1] ?? '';
		// Erst nach dem Aktualisieren der versteckten Felder abschicken.
		void tick().then(() => reorderForm?.requestSubmit());
	}
	const sorters: Record<Unit, Sortable> = {
		day: new Sortable({ onSave: (id, order) => save('day', id, order) }),
		week: new Sortable({ onSave: (id, order) => save('week', id, order) }),
		month: new Sortable({ onSave: (id, order) => save('month', id, order) })
	};

	/** `ids` mit dem Eintrag von Stelle `from` an Stelle `to` (für die ↑↓-Knöpfe ohne JavaScript). */
	function moved(ids: string[], from: number, to: number): string[] {
		const order = [...ids];
		if (to < 0 || to >= order.length) return order;
		order.splice(to, 0, ...order.splice(from, 1));
		return order;
	}

	/** Aufgaben einer Gruppe in der (beim Ziehen lokal umgestellten) Reihenfolge. */
	const shown = (unit: Unit, chores: ChoreView[]) => sorters[unit].order(chores, (c) => c.id);

	const listClass = 'ui-list';
	/** Symbol-Knopf „Übernehmen“ (teal) bzw. „Abgeben“ (grau). */
	const takeBtn = (mine: boolean) => [
		'flex size-10 shrink-0 items-center justify-center rounded-lg border border-slate-300 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800',
		mine ? 'text-slate-600 dark:text-slate-300' : 'text-teal-700 dark:text-teal-300'
	];
</script>

{#snippet grip(unit: Unit, ids: string[], chore: ChoreView)}
	{#if mounted}
		<DragHandle sorter={sorters[unit]} id={chore.id} {ids} label={chore.name} class="pl-1" />
	{:else}
		<!-- Ohne JavaScript: eine Stelle nach oben bzw. unten (Nachbarn wie beim Ziehen). -->
		{@const i = ids.indexOf(chore.id)}
		<div class="flex w-8 shrink-0 flex-col justify-center pl-1">
			{#each [{ to: i - 1, icon: 'chevronUp', label: 'nach oben' }, { to: i + 1, icon: 'chevronDown', label: 'nach unten' }] as const as m (m.icon)}
				{@const order = moved(ids, i, m.to)}
				<form method="POST" action={act('reorder')}>
					<input type="hidden" name="id" value={chore.id} />
					<input type="hidden" name="beforeId" value={order[m.to + 1] ?? ''} />
					<input type="hidden" name="afterId" value={order[m.to - 1] ?? ''} />
					<button
						type="submit"
						disabled={m.to < 0 || m.to >= ids.length}
						aria-label="„{chore.name}“ {m.label}"
						class="flex h-9 w-7 items-center justify-center text-slate-500 disabled:opacity-30"
					>
						<Icon name={m.icon} class="size-5" />
					</button>
				</form>
			{/each}
		</div>
	{/if}
{/snippet}

<svelte:head>
	<title>Wochenaufgaben · Familienplaner</title>
</svelte:head>

<!-- eslint-disable svelte/no-navigation-without-resolve -- Pfade aus resolve(), nur Query ergänzt -->
<div class="mx-auto max-w-xl space-y-6 lg:max-w-6xl">
	<div class="flex items-center justify-between gap-2">
		<a
			href={weekHref(addDays(data.monday, -7), data.onlyMine)}
			class="rounded-full p-2 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
			aria-label="Vorige Woche"
		>
			<Icon name="chevronLeft" class="size-6" />
		</a>
		<div class="text-center">
			<h2 class="text-xl font-bold">KW {data.kw}</h2>
			<p class="text-sm text-slate-600 dark:text-slate-400">
				{weekRangeLabel(data.monday, data.sunday)}
			</p>
		</div>
		<a
			href={weekHref(addDays(data.monday, 7), data.onlyMine)}
			class="rounded-full p-2 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
			aria-label="Nächste Woche"
		>
			<Icon name="chevronRight" class="size-6" />
		</a>
	</div>

	<div class="flex flex-wrap items-center gap-2">
		<!-- Am Familiengerät gibt es kein „Meine“ (niemand ist fest angemeldet). -->
		{#if !data.device}
			<a
				href={weekHref(data.monday, false)}
				class={['ui-chip', data.onlyMine ? 'ui-chip-off' : 'ui-chip-on']}
				aria-current={!data.onlyMine ? 'page' : undefined}
			>
				{#if !data.onlyMine}<Icon name="check" class="size-4" strokeWidth={2.5} />{/if}
				Alle
			</a>
			<a
				href={weekHref(data.monday, true)}
				class={['ui-chip', data.onlyMine ? 'ui-chip-on' : 'ui-chip-off']}
				aria-current={data.onlyMine ? 'page' : undefined}
			>
				{#if data.onlyMine}<Icon name="check" class="size-4" strokeWidth={2.5} />{/if}
				Meine
			</a>
		{/if}
		{#if data.monday !== data.currentMonday}
			<a href={weekHref(data.currentMonday, data.onlyMine)} class="ml-1 text-sm ui-link">
				Diese Woche
			</a>
		{/if}
		<a href={resolve('/(app)/aufgaben/neu')} class="ml-auto ui-btn-primary py-2 text-sm">
			<Icon name="plus" class="size-5" /> Neue Aufgabe
		</a>
	</div>

	{#if form?.choreError}
		<p role="alert" class="ui-alert-error">{form.choreError}</p>
	{/if}

	{#if data.chores.length === 0}
		<div class="space-y-2 ui-empty">
			{#if data.onlyMine}
				<p class="ui-hint">Diese Woche ist dir keine Aufgabe zugeteilt.</p>
			{:else}
				<p class="font-medium">Noch keine Aufgaben.</p>
				<p class="ui-hint">
					Lege Aufgaben wie „Müll rausbringen“ oder „Bad putzen“ an und bestimme, wer sie macht:
					reihum, fest oder wer gerade Zeit hat.
				</p>
			{/if}
		</div>
	{/if}

	<form
		bind:this={reorderForm}
		method="POST"
		action={act('reorder')}
		class="hidden"
		use:enhance={() =>
			async ({ update }) => {
				await update({ reset: false });
				if (savedUnit) sorters[savedUnit].settled();
			}}
	>
		<input type="hidden" name="id" value={reorderId} />
		<input type="hidden" name="beforeId" value={reorderBefore} />
		<input type="hidden" name="afterId" value={reorderAfter} />
	</form>

	<div
		class="space-y-8 lg:columns-2 lg:gap-8 lg:space-y-0 [&>section]:break-inside-avoid lg:[&>section]:mb-8"
	>
		{#each groups as group (group.unit)}
			{@const sorter = sorters[group.unit]}
			{@const list = shown(group.unit, group.chores)}
			{@const ids = list.map((c) => c.id)}
			<section class="space-y-3" aria-labelledby="gruppe-{group.unit}">
				<h3 id="gruppe-{group.unit}" class="px-1 ui-section-title">{group.title}</h3>
				<ul class={listClass}>
					{#each list as chore (chore.id)}
						<li
							{...sorter.item(chore.id)}
							animate:flip={{ duration: sorter.flipDuration }}
							class={['relative flex items-stretch', sorter.isDragging(chore.id) && DRAGGING_CLASS]}
						>
							{@render grip(group.unit, ids, chore)}
							{#if group.unit === 'day'}
								<!-- Täglich: Name oben, darunter sieben Tage zum Abhaken -->
								<div class="min-w-0 flex-1 space-y-2 py-3 pr-2 pl-1">
									<a href={detailHref(chore.id)} class="group block min-w-0">
										<span class="block font-medium break-words group-hover:underline">
											{chore.name}
										</span>
										<span class="block text-sm text-slate-600 dark:text-slate-400">
											{chore.frequencyLabel} · {chore.modeLabel}
										</span>
									</a>
									<div class="grid grid-cols-7 gap-1">
										{#each chore.occurrences as occ (occ.periodStart)}
											{@const person = occ.assignees[0]}
											{@const isToday = occ.periodStart === data.today}
											{@const locked = lockOf(occ)}
											<form method="POST" action={act('done')} use:enhance class="contents">
												<input type="hidden" name="chore" value={chore.id} />
												<input type="hidden" name="start" value={occ.periodStart} />
												<input type="hidden" name="done" value={occ.done ? '0' : '1'} />
												<button
													type="submit"
													disabled={!!locked}
													class="flex flex-col items-center gap-1 rounded-lg py-1 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:bg-transparent dark:hover:bg-slate-800/60"
													aria-label={locked
														? `${dayLabel(chore, occ)}. ${locked}`
														: dayLabel(chore, occ)}
													aria-pressed={occ.done}
													title={locked ?? dayLabel(chore, occ)}
												>
													<span
														class={[
															'text-xs',
															isToday
																? 'font-bold text-teal-800 dark:text-teal-200'
																: 'text-slate-500 dark:text-slate-400'
														]}
													>
														{weekdayShort(occ.periodStart)}
													</span>
													{#if occ.done}
														<span
															class="flex size-9 items-center justify-center rounded-full bg-teal-700 text-white dark:bg-teal-500 dark:text-slate-950"
														>
															<Icon name="check" class="size-5" strokeWidth={3} />
														</span>
													{:else if person}
														<span
															class={[
																'flex size-9 items-center justify-center rounded-full border-2 text-xs font-semibold',
																isToday &&
																	'ring-2 ring-teal-600 ring-offset-2 dark:ring-offset-slate-900'
															]}
															style:border-color={person.farbe}
														>
															{occ.assignees.length > 1
																? `${occ.assignees.length}`
																: person.kuerzel}
														</span>
													{:else}
														<span
															class={[
																'size-9 rounded-full border-2 border-dashed border-slate-300 dark:border-slate-600',
																isToday &&
																	'ring-2 ring-teal-600 ring-offset-2 dark:ring-offset-slate-900'
															]}
														></span>
													{/if}
												</button>
											</form>
										{/each}
									</div>
								</div>
							{:else}
								<div class="min-w-0 flex-1 divide-y divide-slate-200 dark:divide-slate-800">
									{#each chore.occurrences as occ (occ.periodStart)}
										{@const locked = lockOf(occ)}
										<div class="flex items-center gap-2 py-2 pr-2 pl-1">
											<form method="POST" action={act('done')} use:enhance>
												<input type="hidden" name="chore" value={chore.id} />
												<input type="hidden" name="start" value={occ.periodStart} />
												<input type="hidden" name="done" value={occ.done ? '0' : '1'} />
												<button
													type="submit"
													disabled={!!locked}
													title={locked ?? undefined}
													class="group flex size-12 items-center justify-center disabled:cursor-not-allowed disabled:opacity-60"
													aria-label={locked
														? `${chore.name}: ${locked}`
														: occ.done
															? `${chore.name} wieder öffnen`
															: `${chore.name} abhaken`}
												>
													<TodoCheck checked={occ.done} />
												</button>
											</form>
											<div class="min-w-0 flex-1">
												<a
													href={detailHref(chore.id)}
													class={[
														'font-medium break-words hover:underline',
														occ.done && 'text-slate-500 line-through dark:text-slate-400'
													]}
												>
													{chore.name}
												</a>
												<p
													class="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm text-slate-600 dark:text-slate-400"
												>
													{#if occ.done}
														<span>erledigt{occ.doneBy ? ` von ${occ.doneBy.name}` : ''}</span>
													{:else if occ.assignees.length > 0}
														<span class="flex -space-x-1">
															{#each occ.assignees as p (p.id)}
																<Avatar
																	person={p}
																	size="sm"
																	class="ring-2 ring-white dark:ring-slate-900"
																/>
															{/each}
														</span>
														<span>{names(occ.assignees)}{occ.taken ? ' (übernommen)' : ''}</span>
													{:else}
														<span class="font-medium text-amber-700 dark:text-amber-400">
															offen
														</span>
													{/if}
													<span aria-hidden="true">·</span>
													<span>
														{occurrenceLabel(
															chore.frequency,
															occ.periodStart,
															occ.periodEnd,
															data.today
														)}
													</span>
												</p>
											</div>
											<!-- Übernehmen, wenn ich nicht zuständig bin; Abgeben, wenn ich übernommen habe -->
											{#if !occ.done && (!occ.mine || occ.taken)}
												<form method="POST" action={act('take')} use:enhance>
													<input type="hidden" name="chore" value={chore.id} />
													<input type="hidden" name="start" value={occ.periodStart} />
													<input type="hidden" name="take" value={occ.mine ? '0' : '1'} />
													<button
														type="submit"
														class={takeBtn(occ.mine)}
														aria-label="„{chore.name}“ {occ.mine ? 'abgeben' : 'übernehmen'}"
														title={occ.mine ? 'Abgeben' : 'Übernehmen'}
													>
														<Icon name={occ.mine ? 'userMinus' : 'userPlus'} class="size-5" />
													</button>
												</form>
											{/if}
										</div>
									{/each}
								</div>
							{/if}
						</li>
					{/each}
				</ul>
			</section>
		{/each}
	</div>
</div>
<!-- eslint-enable svelte/no-navigation-without-resolve -->

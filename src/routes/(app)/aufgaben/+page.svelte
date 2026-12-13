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
	import Icon from '#lib/components/Icon.svelte';
	import TodoCheck from '#lib/components/TodoCheck.svelte';
	import { live } from '#lib/live.svelte.ts';
	import { addDays } from '#lib/chores/periods.ts';
	import { occurrenceLabel, weekRangeLabel, weekdayShort } from '#lib/chores/format.ts';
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
	const editHref = (id: string) => resolve('/(app)/aufgaben/[id]/bearbeiten', { id });
	const names = (persons: { name: string }[]) => persons.map((p) => p.name).join(', ');

	function dayLabel(chore: ChoreView, occ: ChoreView['occurrences'][number]): string {
		const who = occ.done
			? `erledigt${occ.doneBy ? ` von ${occ.doneBy.name}` : ''}`
			: occ.assignees.length
				? names(occ.assignees)
				: 'offen';
		return `${chore.name}, ${weekdayShort(occ.periodStart)} ${occ.periodStart.slice(8, 10)}.${occ.periodStart.slice(5, 7)}.: ${who}`;
	}

	// Ziehen und Ablegen (innerhalb einer Gruppe): Während des Ziehens wird die Reihenfolge
	// lokal umgestellt, die anderen Aufgaben rücken animiert nach; beim Loslassen gespeichert.
	type Unit = 'day' | 'week' | 'month';
	let mounted = $state(false);
	onMount(() => (mounted = true));
	let drag = $state<{
		unit: Unit;
		id: string;
		order: string[];
		x: number;
		y: number;
		startY: number;
		from: number;
	} | null>(null);
	/** Gespeicherte, aber noch nicht vom Server bestätigte Reihenfolge. */
	let pending = $state<{ unit: Unit; order: string[] } | null>(null);
	let reorderForm: HTMLFormElement | undefined = $state();
	let reorderId = $state('');
	let reorderBefore = $state('');
	let reorderAfter = $state('');
	let scrollFrame = 0;

	/** Aufgaben einer Gruppe in der (beim Ziehen lokal umgestellten) Reihenfolge. */
	function shown(unit: Unit, chores: ChoreView[]): ChoreView[] {
		const order = drag?.unit === unit ? drag.order : pending?.unit === unit ? pending.order : null;
		if (!order) return chores;
		const byId = new Map(chores.map((c) => [c.id, c]));
		const sorted = order.map((id) => byId.get(id)).filter((c): c is ChoreView => !!c);
		// Neu hinzugekommene (z. B. live von anderen) hinten anhängen.
		return [...sorted, ...chores.filter((c) => !order.includes(c.id))];
	}

	function startDrag(event: PointerEvent, unit: Unit, id: string, chores: ChoreView[]) {
		if (event.button !== 0) return;
		event.preventDefault();
		(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
		const order = shown(unit, chores).map((c) => c.id);
		drag = {
			unit,
			id,
			order,
			x: event.clientX,
			y: event.clientY,
			startY: event.clientY,
			from: order.indexOf(id)
		};
		navigator.vibrate?.(10);
		autoScroll();
	}

	/** Zeile unter dem Zeiger; bei Überqueren ihrer Mitte rückt die gezogene Aufgabe dorthin. */
	function updateDragTarget() {
		if (!drag) return;
		const el = document.elementFromPoint(drag.x, drag.y);
		const row = el instanceof HTMLElement ? el.closest<HTMLElement>('[data-chore-id]') : null;
		const targetId = row?.dataset.choreId;
		if (!row || !targetId || targetId === drag.id) return;
		const from = drag.order.indexOf(drag.id);
		const to = drag.order.indexOf(targetId);
		if (to < 0) return; // andere Gruppe
		const rect = row.getBoundingClientRect();
		const mid = rect.top + rect.height / 2;
		if ((to > from && drag.y > mid) || (to < from && drag.y < mid)) {
			const order = [...drag.order];
			order.splice(from, 1);
			order.splice(to, 0, drag.id);
			drag.order = order;
		}
	}

	function moveDrag(event: PointerEvent) {
		if (!drag) return;
		drag.x = event.clientX;
		drag.y = event.clientY;
		updateDragTarget();
	}

	// Am oberen/unteren Rand automatisch scrollen.
	function autoScroll() {
		cancelAnimationFrame(scrollFrame);
		scrollFrame = requestAnimationFrame(() => {
			if (!drag) return;
			// Erst nach einer echten Bewegung scrollen – nicht schon beim Anfassen am Rand.
			const moved = Math.abs(drag.y - drag.startY) > 12;
			const top = 90;
			const bottom = window.innerHeight - (window.innerWidth < 768 ? 150 : 90);
			const dy = !moved ? 0 : drag.y < top ? -10 : drag.y > bottom ? 10 : 0;
			if (dy) {
				window.scrollBy(0, dy);
				updateDragTarget();
			}
			autoScroll();
		});
	}

	function endDrag(cancelled = false) {
		if (!drag) return;
		cancelAnimationFrame(scrollFrame);
		const { unit, id, order, from } = drag;
		drag = null;
		if (!cancelled && order.indexOf(id) !== from) save(unit, id, order);
	}

	/** Pfeiltasten am Griff: eine Stelle nach oben bzw. unten. */
	function keyMove(event: KeyboardEvent, unit: Unit, id: string, chores: ChoreView[]) {
		if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
		event.preventDefault();
		const order = shown(unit, chores).map((c) => c.id);
		const from = order.indexOf(id);
		const to = from + (event.key === 'ArrowUp' ? -1 : 1);
		if (to < 0 || to >= order.length) return;
		order.splice(from, 1);
		order.splice(to, 0, id);
		save(unit, id, order);
	}

	function save(unit: Unit, id: string, order: string[]) {
		const to = order.indexOf(id);
		pending = { unit, order };
		reorderId = id;
		// Nachbarn aus der sichtbaren Liste; bei „Meine“ fehlen ggf. Aufgaben dazwischen.
		reorderBefore = order[to + 1] ?? '';
		reorderAfter = order[to - 1] ?? '';
		// Erst nach dem Aktualisieren der versteckten Felder abschicken.
		void tick().then(() => reorderForm?.requestSubmit());
	}

	const listClass =
		'divide-y divide-slate-200 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900';
	const chip =
		'inline-flex min-h-10 items-center rounded-full border px-4 text-sm font-medium transition-colors';
	const chipOn =
		'border-teal-600 bg-teal-50 text-teal-900 dark:border-teal-400 dark:bg-teal-950 dark:text-teal-100';
	const chipOff =
		'border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800';
	/** Symbol-Knopf „Übernehmen“ (teal) bzw. „Abgeben“ (grau). */
	const takeBtn = (mine: boolean) => [
		'flex size-10 shrink-0 items-center justify-center rounded-lg border border-slate-300 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800',
		mine ? 'text-slate-600 dark:text-slate-300' : 'text-teal-700 dark:text-teal-300'
	];
</script>

{#snippet editLink(chore: ChoreView)}
	<a
		href={editHref(chore.id)}
		class="flex size-10 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
		aria-label="„{chore.name}“ bearbeiten oder löschen"
		title="Bearbeiten oder löschen"
	>
		<Icon name="pencil" class="size-5" />
	</a>
{/snippet}

{#snippet grip(unit: Unit, chores: ChoreView[], chore: ChoreView)}
	{#if mounted}
		<button
			type="button"
			onpointerdown={(e) => startDrag(e, unit, chore.id, chores)}
			onkeydown={(e) => keyMove(e, unit, chore.id, chores)}
			aria-label="„{chore.name}“ verschieben (Pfeiltasten)"
			title="Ziehen zum Sortieren"
			class="flex w-8 shrink-0 cursor-grab touch-none items-center justify-center pl-1 text-slate-400 select-none active:cursor-grabbing dark:text-slate-500"
		>
			<Icon name="grip" class="size-5" strokeWidth={3} />
		</button>
	{/if}
{/snippet}

<svelte:window
	onpointermove={moveDrag}
	onpointerup={() => endDrag()}
	onpointercancel={() => endDrag(true)}
/>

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
				class={[chip, data.onlyMine ? chipOff : chipOn]}
				aria-current={!data.onlyMine ? 'page' : undefined}
			>
				Alle
			</a>
			<a
				href={weekHref(data.monday, true)}
				class={[chip, data.onlyMine ? chipOn : chipOff]}
				aria-current={data.onlyMine ? 'page' : undefined}
			>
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
		<div class="space-y-2 py-6 text-center">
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
				pending = null;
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
			<section class="space-y-3" aria-labelledby="gruppe-{group.unit}">
				<h3 id="gruppe-{group.unit}" class="text-lg font-bold">{group.title}</h3>
				<ul class={listClass}>
					{#each shown(group.unit, group.chores) as chore (chore.id)}
						<li
							data-chore-id={chore.id}
							animate:flip={{ duration: drag ? 150 : 0 }}
							class={[
								'relative flex items-stretch',
								drag?.id === chore.id &&
									'z-10 bg-teal-50 shadow-lg ring-2 ring-teal-600 dark:bg-teal-950 dark:ring-teal-400'
							]}
						>
							{@render grip(group.unit, group.chores, chore)}
							{#if group.unit === 'day'}
								<!-- Täglich: Name oben, darunter sieben Tage zum Abhaken -->
								<div class={['min-w-0 flex-1 space-y-2 py-3 pr-2', mounted ? 'pl-1' : 'pl-4']}>
									<div class="flex items-start gap-2">
										<div class="min-w-0 flex-1">
											<a
												href={detailHref(chore.id)}
												class="font-medium break-words hover:underline"
											>
												{chore.name}
											</a>
											<p class="text-sm text-slate-600 dark:text-slate-400">
												{chore.frequencyLabel} · {chore.modeLabel}
											</p>
										</div>
										{@render editLink(chore)}
									</div>
									<div class="grid grid-cols-7 gap-1">
										{#each chore.occurrences as occ (occ.periodStart)}
											{@const person = occ.assignees[0]}
											{@const isToday = occ.periodStart === data.today}
											<form method="POST" action={act('done')} use:enhance class="contents">
												<input type="hidden" name="chore" value={chore.id} />
												<input type="hidden" name="start" value={occ.periodStart} />
												<input type="hidden" name="done" value={occ.done ? '0' : '1'} />
												<button
													type="submit"
													class="flex flex-col items-center gap-1 rounded-lg py-1 hover:bg-slate-50 dark:hover:bg-slate-800/60"
													aria-label={dayLabel(chore, occ)}
													aria-pressed={occ.done}
													title={dayLabel(chore, occ)}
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
										<div class="flex items-center gap-2 py-2 pr-2 pl-1">
											<form method="POST" action={act('done')} use:enhance>
												<input type="hidden" name="chore" value={chore.id} />
												<input type="hidden" name="start" value={occ.periodStart} />
												<input type="hidden" name="done" value={occ.done ? '0' : '1'} />
												<button
													type="submit"
													class="group flex size-12 items-center justify-center"
													aria-label={occ.done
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
											{@render editLink(chore)}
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

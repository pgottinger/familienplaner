<!--
	Wochenaufgaben: eine Woche (Mo–So) mit allen Aufgaben, gruppiert nach Häufigkeit.
	Tägliche Aufgaben zeigen sieben Tage zum Abhaken, alle anderen ein Mal pro Zeitraum.
	Offene Aufgaben kann jede Person übernehmen. Aktualisiert sich live.
-->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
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
	function act(name: 'done' | 'take'): string {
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

	const listClass =
		'divide-y divide-slate-200 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900';
	const chip =
		'inline-flex min-h-10 items-center rounded-full border px-4 text-sm font-medium transition-colors';
	const chipOn =
		'border-teal-600 bg-teal-50 text-teal-900 dark:border-teal-400 dark:bg-teal-950 dark:text-teal-100';
	const chipOff =
		'border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800';
	const smallBtn =
		'shrink-0 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800';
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

	<div
		class="space-y-8 lg:columns-2 lg:gap-8 lg:space-y-0 [&>section]:break-inside-avoid lg:[&>section]:mb-8"
	>
		{#each groups as group (group.unit)}
			<section class="space-y-3" aria-labelledby="gruppe-{group.unit}">
				<h3 id="gruppe-{group.unit}" class="text-lg font-bold">{group.title}</h3>
				<ul class={listClass}>
					{#each group.chores as chore (chore.id)}
						{#if group.unit === 'day'}
							<!-- Täglich: Name oben, darunter sieben Tage zum Abhaken -->
							<li class="space-y-2 py-3 pr-2 pl-4">
								<div class="flex items-start gap-2">
									<div class="min-w-0 flex-1">
										<a href={detailHref(chore.id)} class="font-medium break-words hover:underline">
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
														{occ.assignees.length > 1 ? `${occ.assignees.length}` : person.kuerzel}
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
							</li>
						{:else}
							{#each chore.occurrences as occ (occ.periodStart)}
								<li class="flex items-center gap-2 py-2 pr-2 pl-1">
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
												<span class="font-medium text-amber-700 dark:text-amber-400">offen</span>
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
											<button type="submit" class={smallBtn}>
												{occ.mine ? 'Abgeben' : 'Übernehmen'}
											</button>
										</form>
									{/if}
									{@render editLink(chore)}
								</li>
							{/each}
						{/if}
					{/each}
				</ul>
			</section>
		{/each}
	</div>
</div>
<!-- eslint-enable svelte/no-navigation-without-resolve -->

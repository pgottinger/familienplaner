<!--
	Todo-Statistik (Issue #28): Erledigtes aus dem Protokoll, offener Bestand aus den Listen.
	Gleicher Aufbau wie die Einkaufsstatistik (Zeitraum, Kennzahlen, Verlauf, Anteile).
-->
<script lang="ts">
	import { resolve } from '$app/paths';
	import BucketChart from '#lib/components/BucketChart.svelte';
	import PersonBars from '#lib/components/PersonBars.svelte';
	import StatsPeriodNav from '#lib/components/StatsPeriodNav.svelte';
	import StatsColumns from '#lib/components/StatsColumns.svelte';
	import { live } from '#lib/live.svelte.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	live('todos');

	const s = $derived(data.stats);
	const fmt = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 });
	const fullDateFmt = new Intl.DateTimeFormat('de-DE', {
		day: 'numeric',
		month: 'long',
		year: 'numeric',
		timeZone: 'Europe/Berlin'
	});
	const dueFmt = new Intl.DateTimeFormat('de-DE', {
		day: 'numeric',
		month: 'numeric',
		timeZone: 'UTC'
	});

	const onTimePct = $derived(
		s.doneWithDue > 0 ? Math.round((s.doneOnTime / s.doneWithDue) * 100) : null
	);
	const maxList = $derived(Math.max(1, ...s.byList.map((l) => l.done + l.open)));
	const pct = (value: number, max: number) => `${(value / max) * 100}%`;
	const todos = (n: number) => (n === 1 ? 'Todo' : 'Todos');
	const age = (days: number) =>
		days <= 0 ? 'seit heute' : days === 1 ? 'seit gestern' : `seit ${days} Tagen`;
</script>

<svelte:head>
	<title>Todo-Statistik · Familienplaner</title>
</svelte:head>

<div class="space-y-6">
	<StatsPeriodNav
		periods={data.periods}
		current={data.period}
		href={resolve('/(app)/statistik/todos')}
	/>

	{#if s.done === 0 && s.open === 0}
		<div class="space-y-2 ui-empty">
			<p class="font-medium">Noch keine Todos in diesem Zeitraum.</p>
			<p class="ui-hint">Die Statistik füllt sich, sobald Todos abgehakt werden.</p>
		</div>
	{:else}
		<!-- Kennzahlen -->
		<dl class="grid grid-cols-2 gap-3 lg:grid-cols-4">
			<div class="ui-card">
				<dt class="ui-hint">Erledigt</dt>
				<dd class="mt-1 text-3xl font-bold tabular-nums">{s.done}</dd>
			</div>
			<div class="ui-card">
				<dt class="ui-hint">pro Woche</dt>
				<dd class="mt-1 text-3xl font-bold tabular-nums">{fmt.format(s.donePerWeek)}</dd>
			</div>
			<div class="ui-card">
				<dt class="ui-hint">Pünktlich erledigt</dt>
				<dd class="mt-1 text-3xl font-bold tabular-nums">
					{onTimePct === null ? '–' : `${onTimePct} %`}
				</dd>
				<dd class="mt-1 text-xs text-slate-500 dark:text-slate-400">
					{#if s.doneWithDue > 0}
						{s.doneOnTime} von {s.doneWithDue} mit Datum
					{:else}
						keine mit Fälligkeit
					{/if}
				</dd>
			</div>
			<div class="ui-card">
				<dt class="ui-hint">Jetzt offen</dt>
				<dd class="mt-1 text-3xl font-bold tabular-nums">{s.open}</dd>
				{#if s.overdue > 0}
					<dd class="mt-1 text-xs font-medium text-red-700 dark:text-red-400">
						davon {s.overdue} überfällig
					</dd>
				{/if}
			</div>
		</dl>

		<StatsColumns>
			<!-- Verlauf -->
			<section class="space-y-3 ui-card" aria-labelledby="verlauf-heading">
				<div>
					<h3 id="verlauf-heading" class="font-bold">Erledigt im Verlauf</h3>
					<p class="ui-hint">Abgehakte Todos pro {s.granularity === 'week' ? 'Woche' : 'Monat'}</p>
				</div>
				<BucketChart
					buckets={s.buckets.map((b) => ({ start: b.start, values: [b.value] }))}
					granularity={s.granularity}
					series={['erledigt']}
					label="Erledigte Todos pro {s.granularity === 'week' ? 'Woche' : 'Monat'}"
				/>
			</section>

			<!-- Wer erledigt -->
			{#if s.byPerson.length > 0}
				<section class="space-y-3 ui-card" aria-labelledby="person-heading">
					<h3 id="person-heading" class="font-bold">Wer erledigt</h3>
					<PersonBars items={s.byPerson} unit={todos} />
				</section>
			{/if}

			<!-- Nach Liste: erledigt (teal) und offen (grau) -->
			{#if s.byList.length > 0}
				<section class="space-y-3 ui-card" aria-labelledby="list-heading">
					<div>
						<h3 id="list-heading" class="font-bold">Nach Liste</h3>
						<p class="ui-hint">Erledigt im Zeitraum und jetzt offen</p>
					</div>
					<ul class="space-y-3">
						{#each s.byList as l (l.name)}
							<li>
								<div class="flex items-baseline justify-between gap-3">
									<span class="min-w-0 truncate font-medium">{l.name}</span>
									<span class="shrink-0 text-sm tabular-nums">
										<span class="font-semibold">{l.done}</span> erledigt · {l.open} offen
									</span>
								</div>
								<div class="mt-1 flex h-2 gap-px" aria-hidden="true">
									{#if l.done > 0}
										<div
											class="h-full rounded-l bg-teal-600"
											style:width={pct(l.done, maxList)}
										></div>
									{/if}
									{#if l.open > 0}
										<div
											class="h-full rounded-r bg-slate-300 dark:bg-slate-600"
											style:width={pct(l.open, maxList)}
										></div>
									{/if}
								</div>
							</li>
						{/each}
					</ul>
				</section>
			{/if}

			<!-- Am längsten offen -->
			{#if s.oldestOpen.length > 0}
				<section class="space-y-3" aria-labelledby="alt-heading">
					<h3 id="alt-heading" class="ui-section-title">Am längsten offen</h3>
					<ol class="ui-list">
						{#each s.oldestOpen as t, i (i)}
							<li class="px-4 py-2.5">
								<span class="block truncate font-medium">{t.title}</span>
								<span class="block text-xs text-slate-500 dark:text-slate-400">
									{t.listName} · {age(t.ageDays)}
									{#if t.dueDate}· fällig {dueFmt.format(new Date(`${t.dueDate}T00:00:00Z`))}{/if}
								</span>
							</li>
						{/each}
					</ol>
				</section>
			{/if}
		</StatsColumns>

		{#if s.firstDoneAt}
			<p class="text-center text-xs text-slate-500 dark:text-slate-400">
				Erfasst seit {fullDateFmt.format(s.firstDoneAt)}. Gezählt wird beim Abhaken – auch wenn
				Erledigtes später gelöscht wird.
			</p>
		{/if}
	{/if}
</div>

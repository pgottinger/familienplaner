<!--
	Aufgabenstatistik (Issue #28): wie oft jede Wochenaufgabe im Zeitraum anfiel und
	erledigt wurde, von wem, und Erledigungen im Verlauf. Aufbau wie die Einkaufsstatistik.
-->
<script lang="ts">
	import { resolve } from '$app/paths';
	import Avatar from '#lib/components/Avatar.svelte';
	import BucketChart from '#lib/components/BucketChart.svelte';
	import PersonBars from '#lib/components/PersonBars.svelte';
	import StatsPeriodNav from '#lib/components/StatsPeriodNav.svelte';
	import StatsColumns from '#lib/components/StatsColumns.svelte';
	import { live } from '#lib/live.svelte.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	live('chores');

	const s = $derived(data.stats);
	const fullDateFmt = new Intl.DateTimeFormat('de-DE', {
		day: 'numeric',
		month: 'long',
		year: 'numeric',
		timeZone: 'UTC'
	});

	const percent = (done: number, due: number) => (due > 0 ? Math.round((done / due) * 100) : null);
	const overall = $derived(percent(s.done, s.due));
	const times = () => 'Mal';
	const takenOf = (id: string) => {
		const n = s.byPerson.find((p) => p.id === id)?.takenOver ?? 0;
		return n > 0 ? ` · ${n} übernommen` : '';
	};
</script>

<svelte:head>
	<title>Aufgabenstatistik · Familienplaner</title>
</svelte:head>

<div class="space-y-6">
	<StatsPeriodNav
		periods={data.periods}
		current={data.period}
		href={resolve('/(app)/statistik/aufgaben')}
	/>

	{#if s.chores.length === 0 && s.done === 0}
		<div class="space-y-2 ui-empty">
			<p class="font-medium">Noch keine Wochenaufgaben.</p>
			<p class="ui-hint">Die Statistik füllt sich, sobald Aufgaben angelegt und abgehakt werden.</p>
		</div>
	{:else}
		<!-- Kennzahlen -->
		<dl class="grid grid-cols-2 gap-3 lg:grid-cols-4">
			<div class="ui-card">
				<dt class="ui-hint">Erledigt</dt>
				<dd class="mt-1 text-3xl font-bold tabular-nums">
					{overall === null ? '–' : `${overall} %`}
				</dd>
				<dd class="mt-1 text-xs text-slate-500 dark:text-slate-400">
					{s.done} von {s.due} fälligen Malen
				</dd>
			</div>
			<div class="ui-card">
				<dt class="ui-hint">Übernommen</dt>
				<dd class="mt-1 text-3xl font-bold tabular-nums">{s.takenOver}</dd>
				<dd class="mt-1 text-xs text-slate-500 dark:text-slate-400">für jemand anderen erledigt</dd>
			</div>
			<div class="ui-card">
				<dt class="ui-hint">Liegen geblieben</dt>
				<dd class="mt-1 text-3xl font-bold tabular-nums">{s.due - s.done}</dd>
				<dd class="mt-1 text-xs text-slate-500 dark:text-slate-400">fällige Male ohne Haken</dd>
			</div>
			<div class="ui-card">
				<dt class="ui-hint">Aufgaben</dt>
				<dd class="mt-1 text-3xl font-bold tabular-nums">{s.chores.length}</dd>
				<dd class="mt-1 text-xs text-slate-500 dark:text-slate-400">aktuell angelegt</dd>
			</div>
		</dl>

		<StatsColumns>
			<!-- Verlauf -->
			<section class="space-y-3 ui-card" aria-labelledby="verlauf-heading">
				<div>
					<h3 id="verlauf-heading" class="font-bold">Erledigt im Verlauf</h3>
					<p class="ui-hint">
						Abgehakte Aufgaben pro {s.granularity === 'week' ? 'Woche' : 'Monat'}
					</p>
				</div>
				<BucketChart
					buckets={s.buckets.map((b) => ({ start: b.start, values: [b.value] }))}
					granularity={s.granularity}
					series={['erledigt']}
					label="Erledigte Aufgaben pro {s.granularity === 'week' ? 'Woche' : 'Monat'}"
				/>
			</section>

			<!-- Wer erledigt -->
			{#if s.byPerson.length > 0}
				<section class="space-y-3 ui-card" aria-labelledby="person-heading">
					<h3 id="person-heading" class="font-bold">Wer erledigt</h3>
					<PersonBars items={s.byPerson} unit={times} detail={takenOf} />
				</section>
			{/if}

			<!-- Je Aufgabe -->
			{#if s.chores.length > 0}
				<section class="space-y-3 ui-card" aria-labelledby="aufgaben-heading">
					<div>
						<h3 id="aufgaben-heading" class="font-bold">Je Aufgabe</h3>
						<p class="ui-hint">Am seltensten erledigte zuerst</p>
					</div>
					<ul class="space-y-4">
						{#each s.chores as c (c.id)}
							{@const p = percent(c.done, c.due)}
							<li>
								<div class="flex items-baseline justify-between gap-3">
									<a
										href={resolve('/(app)/aufgaben/[id]', { id: c.id })}
										class="min-w-0 truncate font-medium hover:underline"
									>
										{c.name}
									</a>
									<span class="shrink-0 text-sm tabular-nums">
										{#if c.due === 0}
											<span class="text-slate-500 dark:text-slate-400">noch nicht fällig</span>
										{:else}
											<span class="font-semibold">{c.done}</span> von {c.due}
											<span class="text-slate-500 dark:text-slate-400">({p} %)</span>
										{/if}
									</span>
								</div>
								<div class="mt-1 h-2 rounded bg-slate-200 dark:bg-slate-700" aria-hidden="true">
									{#if c.done > 0}
										<div class="h-full rounded bg-teal-600" style:width="{p}%"></div>
									{/if}
								</div>
								<p class="mt-1 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
									<span>{c.frequencyLabel}</span>
									{#each c.doneBy as d (d.id)}
										<span class="inline-flex items-center gap-1">
											<Avatar person={d} size="sm" class="size-5! text-[0.55rem]!" />
											{d.count}×
										</span>
									{/each}
									{#if c.takenOver > 0}
										<span>· {c.takenOver} übernommen</span>
									{/if}
								</p>
							</li>
						{/each}
					</ul>
				</section>
			{/if}
		</StatsColumns>

		{#if s.countedSince}
			<p class="text-center text-xs text-slate-500 dark:text-slate-400">
				Gezählt seit {fullDateFmt.format(new Date(`${s.countedSince}T00:00:00Z`))}. Fällig sind alle
				vergangenen Male; das laufende zählt erst, wenn es erledigt ist.
			</p>
		{/if}
	{/if}
</div>

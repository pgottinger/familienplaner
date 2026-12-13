<!--
	Einkaufsstatistik aus der Kaufhistorie (Tabelle `purchase`).
	Diagramme: einfarbige Balken (teal-600, in hell und dunkel per Validator geprüft),
	direkte Beschriftung statt Legende (je nur eine Reihe), Tabellenansicht für den Verlauf.
-->
<script lang="ts">
	import { resolve } from '$app/paths';
	import Avatar from '#lib/components/Avatar.svelte';
	import BucketChart from '#lib/components/BucketChart.svelte';
	import StatsPeriodNav from '#lib/components/StatsPeriodNav.svelte';
	import StatsColumns from '#lib/components/StatsColumns.svelte';
	import { live } from '#lib/live.svelte.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	live('shopping');

	const s = $derived(data.stats);
	const fmt = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 });
	const fullDateFmt = new Intl.DateTimeFormat('de-DE', {
		day: 'numeric',
		month: 'long',
		year: 'numeric',
		timeZone: 'Europe/Berlin'
	});

	const maxCount = $derived(Math.max(1, ...s.topArticles.map((a) => a.count)));
	const maxListTrips = $derived(Math.max(1, ...s.byList.map((l) => l.trips)));
	const maxPersonTrips = $derived(Math.max(1, ...s.byPerson.map((p) => p.trips)));

	function lastBought(date: Date): string {
		const days = Math.floor((Date.now() - date.getTime()) / 864e5);
		if (days <= 0) return 'zuletzt heute';
		if (days === 1) return 'zuletzt gestern';
		return `zuletzt vor ${days} Tagen`;
	}

	const pct = (value: number, max: number) => `${Math.max(2, (value / max) * 100)}%`;
	const bar = 'rounded-r bg-teal-600';
</script>

<svelte:head>
	<title>Einkaufsstatistik · Familienplaner</title>
</svelte:head>

<div class="space-y-6">
	<!-- Zeitraum -->
	<StatsPeriodNav
		periods={data.periods}
		current={data.period}
		href={resolve('/(app)/statistik/einkauf')}
	/>

	{#if s.totalItems === 0}
		<div class="space-y-2 ui-card text-center">
			<p class="font-medium">Noch keine Einkäufe in diesem Zeitraum.</p>
			<p class="ui-hint">
				Die Statistik füllt sich, sobald ein Einkauf mit „Einkauf abschließen“ beendet wird.
				{#if s.firstPurchaseAt}
					Erster erfasster Einkauf: {fullDateFmt.format(s.firstPurchaseAt)}.
				{/if}
			</p>
		</div>
	{:else}
		<!-- Kennzahlen -->
		<dl class="grid grid-cols-2 gap-3 lg:grid-cols-4">
			<div class="ui-card">
				<dt class="ui-hint">Einkäufe</dt>
				<dd class="mt-1 text-3xl font-bold tabular-nums">{s.totalTrips}</dd>
			</div>
			<div class="ui-card">
				<dt class="ui-hint">pro Woche</dt>
				<dd class="mt-1 text-3xl font-bold tabular-nums">{fmt.format(s.tripsPerWeek)}</dd>
				{#if s.shortHistory}
					<dd class="mt-1 text-xs text-slate-500 dark:text-slate-400">erst wenige Tage erfasst</dd>
				{/if}
			</div>
			<div class="ui-card">
				<dt class="ui-hint">Artikel gekauft</dt>
				<dd class="mt-1 text-3xl font-bold tabular-nums">{s.totalItems}</dd>
			</div>
			<div class="ui-card">
				<dt class="ui-hint">Artikel je Einkauf</dt>
				<dd class="mt-1 text-3xl font-bold tabular-nums">{fmt.format(s.itemsPerTrip)}</dd>
			</div>
		</dl>

		<StatsColumns>
			<!-- Am meisten gekauft -->
			<section class="space-y-3 ui-card" aria-labelledby="top-heading">
				<h3 id="top-heading" class="font-bold">Am meisten gekauft</h3>
				<ol class="space-y-3">
					{#each s.topArticles as a, i (a.name)}
						<li>
							<div class="flex items-baseline justify-between gap-3">
								<span class="min-w-0 truncate font-medium">
									<span class="text-slate-500 tabular-nums dark:text-slate-400">{i + 1}.</span>
									{a.name}
								</span>
								<span class="shrink-0 text-sm font-semibold tabular-nums">{a.count}×</span>
							</div>
							<div class="mt-1 h-2" aria-hidden="true">
								<div class="h-full {bar}" style:width={pct(a.count, maxCount)}></div>
							</div>
							<p class="mt-1 text-xs text-slate-500 dark:text-slate-400">
								{#if a.avgIntervalDays !== null}
									im Schnitt alle {a.avgIntervalDays}
									{a.avgIntervalDays === 1 ? 'Tag' : 'Tage'} ·
								{/if}
								{lastBought(a.lastBoughtAt)}
							</p>
						</li>
					{/each}
				</ol>
			</section>

			<!-- Einkaufshäufigkeit -->
			<section class="space-y-3 ui-card" aria-labelledby="freq-heading">
				<div>
					<h3 id="freq-heading" class="font-bold">Einkaufshäufigkeit</h3>
					<p class="ui-hint">
						Einkäufe pro {s.granularity === 'week' ? 'Woche' : 'Monat'} · ein Einkauf = alle Käufe einer
						Liste an einem Tag
					</p>
				</div>

				<BucketChart
					buckets={s.buckets.map((b) => ({ start: b.start, values: [b.trips, b.items] }))}
					granularity={s.granularity}
					series={['Einkäufe', 'Artikel']}
					label="Einkäufe pro {s.granularity === 'week' ? 'Woche' : 'Monat'}"
				/>
			</section>

			<!-- Nach Geschäft -->
			<section class="space-y-3 ui-card" aria-labelledby="list-heading">
				<h3 id="list-heading" class="font-bold">Nach Geschäft</h3>
				<ul class="space-y-3">
					{#each s.byList as l (l.id ?? l.name)}
						<li>
							<div class="flex items-baseline justify-between gap-3">
								<span class="min-w-0 truncate font-medium">{l.name}</span>
								<span class="shrink-0 text-sm tabular-nums">
									<span class="font-semibold">{l.trips}</span>
									{l.trips === 1 ? 'Einkauf' : 'Einkäufe'} · {l.items} Artikel
								</span>
							</div>
							<div class="mt-1 h-2" aria-hidden="true">
								<div class="h-full {bar}" style:width={pct(l.trips, maxListTrips)}></div>
							</div>
						</li>
					{/each}
				</ul>
			</section>

			<!-- Wer kauft ein -->
			{#if s.byPerson.length > 0}
				<section class="space-y-3 ui-card" aria-labelledby="person-heading">
					<h3 id="person-heading" class="font-bold">Wer kauft ein</h3>
					<ul class="space-y-3">
						{#each s.byPerson as p (p.id)}
							<li class="flex items-center gap-3">
								{#if p.farbe && p.kuerzel}
									<Avatar person={{ name: p.name, farbe: p.farbe, kuerzel: p.kuerzel }} size="sm" />
								{/if}
								<div class="min-w-0 flex-1">
									<div class="flex items-baseline justify-between gap-3">
										<span class="truncate font-medium">{p.name}</span>
										<span class="shrink-0 text-sm tabular-nums">
											<span class="font-semibold">{p.trips}</span>
											{p.trips === 1 ? 'Einkauf' : 'Einkäufe'} · {p.items} Artikel
										</span>
									</div>
									<div class="mt-1 h-2" aria-hidden="true">
										<div class="h-full {bar}" style:width={pct(p.trips, maxPersonTrips)}></div>
									</div>
								</div>
							</li>
						{/each}
					</ul>
				</section>
			{/if}
		</StatsColumns>

		{#if s.firstPurchaseAt}
			<p class="text-center text-xs text-slate-500 dark:text-slate-400">
				Erfasst seit {fullDateFmt.format(s.firstPurchaseAt)}. Gezählt wird beim Abschließen eines
				Einkaufs.
			</p>
		{/if}
	{/if}
</div>

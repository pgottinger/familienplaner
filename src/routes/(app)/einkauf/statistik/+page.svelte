<!--
	Einkaufsstatistik aus der Kaufhistorie (Tabelle `purchase`).
	Diagramme: einfarbige Balken (teal-600, in hell und dunkel per Validator geprüft),
	direkte Beschriftung statt Legende (je nur eine Reihe), Tabellenansicht für den Verlauf.
-->
<script lang="ts">
	import { resolve } from '$app/paths';
	import Avatar from '#lib/components/Avatar.svelte';
	import BackLink from '#lib/components/BackLink.svelte';
	import { live } from '#lib/live.svelte.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	live('shopping');

	const s = $derived(data.stats);
	const fmt = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 });
	const dayFmt = new Intl.DateTimeFormat('de-DE', {
		day: 'numeric',
		month: 'numeric',
		timeZone: 'UTC'
	});
	const monthFmt = new Intl.DateTimeFormat('de-DE', { month: 'short', timeZone: 'UTC' });
	const fullDateFmt = new Intl.DateTimeFormat('de-DE', {
		day: 'numeric',
		month: 'long',
		year: 'numeric',
		timeZone: 'Europe/Berlin'
	});

	const parse = (day: string) => new Date(`${day}T00:00:00Z`);
	/** Kurze Achsenbeschriftung eines Abschnitts. */
	const bucketLabel = (start: string) =>
		s.granularity === 'week' ? dayFmt.format(parse(start)) : monthFmt.format(parse(start));
	/** Ausführliche Beschriftung für Tooltip und Tabelle. */
	function bucketTitle(start: string): string {
		if (s.granularity === 'month') {
			return new Intl.DateTimeFormat('de-DE', {
				month: 'long',
				year: 'numeric',
				timeZone: 'UTC'
			}).format(parse(start));
		}
		const end = new Date(parse(start).getTime() + 6 * 864e5);
		return `Woche ${dayFmt.format(parse(start))}–${dayFmt.format(end)}`;
	}

	const maxTrips = $derived(Math.max(1, ...s.buckets.map((b) => b.trips)));
	const maxCount = $derived(Math.max(1, ...s.topArticles.map((a) => a.count)));
	const maxListTrips = $derived(Math.max(1, ...s.byList.map((l) => l.trips)));
	const maxPersonTrips = $derived(Math.max(1, ...s.byPerson.map((p) => p.trips)));
	/** Nur jede n-te Achsenbeschriftung zeigen, damit nichts überlappt. */
	const labelEvery = $derived(Math.ceil(s.buckets.length / 7));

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

<div class="mx-auto max-w-xl space-y-6">
	<div>
		<BackLink href={resolve('/(app)/einkauf')}>Alle Listen</BackLink>
		<h2 class="mt-1 text-2xl font-bold">Einkaufsstatistik</h2>
	</div>

	<!-- Zeitraum -->
	<nav aria-label="Zeitraum" class="flex gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
		{#each data.periods as p (p.key)}
			{@const active = p.key === data.period}
			<a
				href={resolve(`/(app)/einkauf/statistik?zeitraum=${p.key}`)}
				aria-current={active ? 'page' : undefined}
				data-sveltekit-noscroll
				class={[
					'flex-1 rounded-lg px-2 py-2 text-center text-sm font-medium',
					active
						? 'bg-white text-teal-800 shadow-sm dark:bg-slate-900 dark:text-teal-200'
						: 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
				]}
			>
				{p.label}
			</a>
		{/each}
	</nav>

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
		<dl class="grid grid-cols-2 gap-3">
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

			<div class="relative pt-5">
				<div
					class="flex h-36 items-end gap-1 border-b border-slate-300 dark:border-slate-700"
					role="img"
					aria-label="Einkäufe pro {s.granularity === 'week'
						? 'Woche'
						: 'Monat'}, Werte in der Tabelle darunter"
				>
					{#each s.buckets as b (b.start)}
						<div class="group relative flex h-full flex-1 items-end justify-center">
							{#if b.trips > 0}
								<div
									class="w-full max-w-8 rounded-t bg-teal-600"
									style:height={pct(b.trips, maxTrips)}
								></div>
							{/if}
							<!-- Tooltip bei Hover/Fokus -->
							<span
								class="pointer-events-none absolute bottom-full z-10 mb-1 hidden w-max max-w-48 rounded-lg bg-slate-900 px-2 py-1 text-xs text-white shadow group-hover:block dark:bg-slate-100 dark:text-slate-900"
							>
								{bucketTitle(b.start)}: {b.trips}
								{b.trips === 1 ? 'Einkauf' : 'Einkäufe'}, {b.items} Artikel
							</span>
						</div>
					{/each}
				</div>
				<span class="absolute top-0 left-0 text-xs text-slate-500 tabular-nums dark:text-slate-400">
					max. {maxTrips}
				</span>
				<div class="mt-1 flex gap-1 text-[0.65rem] text-slate-500 dark:text-slate-400">
					{#each s.buckets as b, i (b.start)}
						<span class="flex-1 text-center tabular-nums">
							{i % labelEvery === 0 || i === s.buckets.length - 1 ? bucketLabel(b.start) : ''}
						</span>
					{/each}
				</div>
			</div>

			<details class="text-sm">
				<summary class="cursor-pointer ui-link">Als Tabelle anzeigen</summary>
				<table class="mt-2 w-full text-left">
					<thead class="text-slate-500 dark:text-slate-400">
						<tr>
							<th class="py-1 font-medium">{s.granularity === 'week' ? 'Woche' : 'Monat'}</th>
							<th class="py-1 text-right font-medium">Einkäufe</th>
							<th class="py-1 text-right font-medium">Artikel</th>
						</tr>
					</thead>
					<tbody class="tabular-nums">
						{#each s.buckets as b (b.start)}
							<tr class="border-t border-slate-200 dark:border-slate-800">
								<td class="py-1">{bucketTitle(b.start)}</td>
								<td class="py-1 text-right">{b.trips}</td>
								<td class="py-1 text-right">{b.items}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</details>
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

		{#if s.firstPurchaseAt}
			<p class="text-center text-xs text-slate-500 dark:text-slate-400">
				Erfasst seit {fullDateFmt.format(s.firstPurchaseAt)}. Gezählt wird beim Abschließen eines
				Einkaufs.
			</p>
		{/if}
	{/if}
</div>

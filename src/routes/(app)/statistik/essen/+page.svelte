<!--
	Essensstatistik (Issue #28) aus Essensplan und Bewertungen: was am häufigsten auf den
	Tisch kam, was neu war, welche Lieblingsgerichte lange nicht dran waren, wer wie bewertet.
-->
<script lang="ts">
	import { resolve } from '$app/paths';
	import Avatar from '#lib/components/Avatar.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import StatsPeriodNav from '#lib/components/StatsPeriodNav.svelte';
	import StatsColumns from '#lib/components/StatsColumns.svelte';
	import { live } from '#lib/live.svelte.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	live('meals');

	const s = $derived(data.stats);
	const dayFmt = new Intl.DateTimeFormat('de-DE', {
		day: 'numeric',
		month: 'numeric',
		timeZone: 'UTC'
	});
	const fullDateFmt = new Intl.DateTimeFormat('de-DE', {
		day: 'numeric',
		month: 'long',
		year: 'numeric',
		timeZone: 'UTC'
	});
	const fmtDay = (d: string) => dayFmt.format(new Date(`${d}T00:00:00Z`));

	const plannedPct = $derived(Math.round((s.plannedDays / s.days) * 100));
	const maxCooked = $derived(Math.max(1, ...s.topRecipes.map((r) => r.count)));
	const maxTag = $derived(Math.max(1, ...s.byTag.map((t) => t.count)));
	const pct = (value: number, max: number) => `${Math.max(2, (value / max) * 100)}%`;
	const bar = 'rounded-r bg-teal-600';

	function since(daysAgo: number | null): string {
		if (daysAgo === null) return 'noch nie im Plan';
		if (daysAgo < 60) return `vor ${daysAgo} Tagen`;
		return `vor ${Math.round(daysAgo / 30)} Monaten`;
	}
</script>

<svelte:head>
	<title>Essensstatistik · Familienplaner</title>
</svelte:head>

<div class="space-y-6">
	<StatsPeriodNav
		periods={data.periods}
		current={data.period}
		href={resolve('/(app)/statistik/essen')}
	/>

	{#if s.plannedDays === 0 && s.ratingsByPerson.length === 0}
		<div class="space-y-2 ui-empty">
			<p class="font-medium">Noch kein Essen in diesem Zeitraum geplant.</p>
			<p class="ui-hint">
				Die Statistik füllt sich mit dem
				<a href={resolve('/(app)/essen')} class="ui-link">Essensplan</a> und den Bewertungen.
			</p>
		</div>
	{:else}
		<!-- Kennzahlen -->
		<dl class="grid grid-cols-2 gap-3 lg:grid-cols-4">
			<div class="ui-card">
				<dt class="ui-hint">Tage geplant</dt>
				<dd class="mt-1 text-3xl font-bold tabular-nums">{plannedPct} %</dd>
				<dd class="mt-1 text-xs text-slate-500 dark:text-slate-400">
					{s.plannedDays} von {s.days} Tagen
				</dd>
			</div>
			<div class="ui-card">
				<dt class="ui-hint">Verschiedene Gerichte</dt>
				<dd class="mt-1 text-3xl font-bold tabular-nums">{s.distinctRecipes}</dd>
				<dd class="mt-1 text-xs text-slate-500 dark:text-slate-400">
					an {s.recipeDays}
					{s.recipeDays === 1 ? 'Tag' : 'Tagen'} mit Rezept
				</dd>
			</div>
			<div class="ui-card">
				<dt class="ui-hint">Neu ausprobiert</dt>
				<dd class="mt-1 text-3xl font-bold tabular-nums">{s.newRecipes.length}</dd>
			</div>
			<div class="ui-card">
				<dt class="ui-hint">Noch unbewertet</dt>
				<dd class="mt-1 text-3xl font-bold tabular-nums">{s.unratedCount}</dd>
				<dd class="mt-1 text-xs text-slate-500 dark:text-slate-400">
					von {s.recipeCount} Rezepten
				</dd>
			</div>
		</dl>

		<StatsColumns>
			<!-- Am häufigsten gegessen -->
			{#if s.topRecipes.length > 0}
				<section class="space-y-3 ui-card" aria-labelledby="top-heading">
					<h3 id="top-heading" class="font-bold">Am häufigsten gegessen</h3>
					<ol class="space-y-3">
						{#each s.topRecipes as r, i (r.id)}
							<li>
								<div class="flex items-baseline justify-between gap-3">
									<a
										href={resolve('/(app)/essen/rezepte/[id]', { id: r.id })}
										class="min-w-0 truncate font-medium hover:underline"
									>
										<span class="text-slate-500 tabular-nums dark:text-slate-400">{i + 1}.</span>
										{r.title}
									</a>
									<span class="shrink-0 text-sm font-semibold tabular-nums">{r.count}×</span>
								</div>
								<div class="mt-1 h-2" aria-hidden="true">
									<div class="h-full {bar}" style:width={pct(r.count, maxCooked)}></div>
								</div>
								<p class="mt-1 text-xs text-slate-500 dark:text-slate-400">
									zuletzt am {fmtDay(r.lastDate)}
								</p>
							</li>
						{/each}
					</ol>
					{#if s.topTexts.length > 0}
						<p
							class="border-t border-slate-200 pt-3 text-sm text-slate-600 dark:border-slate-800 dark:text-slate-400"
						>
							Ohne Rezept:
							{s.topTexts.map((t) => `${t.text} ${t.count}×`).join(' · ')}
						</p>
					{/if}
				</section>
			{/if}

			<!-- Lange nicht gegessen (unabhängig vom Zeitraum) -->
			{#if s.missed.length > 0}
				<section class="space-y-3" aria-labelledby="missed-heading">
					<div>
						<h3 id="missed-heading" class="ui-section-title">Mal wieder kochen?</h3>
						<p class="ui-hint">Gern gegessen, aber lange nicht im Plan</p>
					</div>
					<ul class="ui-list">
						{#each s.missed as r (r.id)}
							<li>
								<a
									href={resolve('/(app)/essen/rezepte/[id]', { id: r.id })}
									class="flex min-h-12 items-center gap-3 px-4 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/60"
								>
									<Icon name="thumbUp" class="size-4 shrink-0 text-teal-700 dark:text-teal-300" />
									<span class="min-w-0 flex-1 truncate font-medium">{r.title}</span>
									<span class="shrink-0 text-sm text-slate-500 dark:text-slate-400">
										{since(r.daysAgo)}
									</span>
								</a>
							</li>
						{/each}
					</ul>
				</section>
			{/if}

			<!-- Neu ausprobiert -->
			{#if s.newRecipes.length > 0}
				<section class="space-y-3" aria-labelledby="new-heading">
					<h3 id="new-heading" class="ui-section-title">Zum ersten Mal gekocht</h3>
					<ul class="ui-list">
						{#each s.newRecipes as r (r.id)}
							<li>
								<a
									href={resolve('/(app)/essen/rezepte/[id]', { id: r.id })}
									class="flex min-h-12 items-center gap-3 px-4 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/60"
								>
									<span class="min-w-0 flex-1 truncate font-medium">{r.title}</span>
									<span class="shrink-0 text-sm text-slate-500 tabular-nums dark:text-slate-400">
										{fmtDay(r.date)}
									</span>
								</a>
							</li>
						{/each}
					</ul>
				</section>
			{/if}

			<!-- Nach Tag -->
			{#if s.byTag.length > 0}
				<section class="space-y-3 ui-card" aria-labelledby="tag-heading">
					<div>
						<h3 id="tag-heading" class="font-bold">Nach Tag</h3>
						<p class="ui-hint">Wie oft Gerichte mit diesem Tag geplant waren</p>
					</div>
					<ul class="space-y-3">
						{#each s.byTag as t (t.name)}
							<li>
								<div class="flex items-baseline justify-between gap-3">
									<span class="min-w-0 truncate font-medium">{t.name}</span>
									<span class="shrink-0 text-sm font-semibold tabular-nums">{t.count}×</span>
								</div>
								<div class="mt-1 h-2" aria-hidden="true">
									<div class="h-full {bar}" style:width={pct(t.count, maxTag)}></div>
								</div>
							</li>
						{/each}
					</ul>
				</section>
			{/if}

			<!-- Bewertungen je Person (gesamt) -->
			{#if s.ratingsByPerson.length > 0}
				<section class="space-y-3 ui-card" aria-labelledby="rating-heading">
					<div>
						<h3 id="rating-heading" class="font-bold">Wer bewertet wie</h3>
						<p class="ui-hint">Alle Bewertungen, unabhängig vom Zeitraum</p>
					</div>
					<ul class="space-y-3">
						{#each s.ratingsByPerson as p (p.id)}
							<li class="flex items-center gap-3">
								<Avatar person={p} size="sm" />
								<span class="min-w-0 flex-1 truncate font-medium">{p.name}</span>
								<span class="flex shrink-0 items-center gap-3 text-sm tabular-nums">
									<span class="inline-flex items-center gap-1 text-teal-700 dark:text-teal-300">
										<Icon name="thumbUp" class="size-4" label="gern wieder" />{p.counts.gern}
									</span>
									<span class="inline-flex items-center gap-1 text-slate-600 dark:text-slate-400">
										<Icon name="meh" class="size-4" label="geht so" />{p.counts.geht}
									</span>
									<span class="inline-flex items-center gap-1 text-red-700 dark:text-red-400">
										<Icon name="thumbDown" class="size-4" label="nicht wieder" />{p.counts.nicht}
									</span>
								</span>
							</li>
						{/each}
					</ul>
				</section>
			{/if}
		</StatsColumns>

		{#if s.firstPlanDate}
			<p class="text-center text-xs text-slate-500 dark:text-slate-400">
				Essensplan seit {fullDateFmt.format(new Date(`${s.firstPlanDate}T00:00:00Z`))}. Gezählt
				werden vergangene Tage bis heute.
			</p>
		{/if}
	{/if}
</div>

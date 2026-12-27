<!-- Versionen des Plans (Issue #114, US-7, Bild 4): Zeitraum, Zustand, Vergleich mit der
     Vorversion. -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { live } from '#lib/live.svelte.ts';
	import { formatEuro } from '#lib/finance/money.ts';
	import { monthShort } from '#lib/finance/months.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	live('finance');

	const FIELD = {
		amount: 'Betrag',
		basis: 'Monat/Jahr',
		accounts: 'Konto',
		bookingDay: 'Buchungstag',
		validity: 'Gültigkeit',
		category: 'Kategorie',
		kind: 'Art'
	} as const;
	const CASCADE = {
		income: 'Einnahmen',
		running: 'Laufende Kosten',
		afterRunning: 'Nach laufenden Kosten',
		saving: 'Sparen',
		afterSaving: 'Nach Sparen',
		other: 'Sonstige Ausgaben',
		free: 'Frei verfügbar'
	} as const;
	const per = (basis: string) => (basis === 'year' ? '/ Jahr' : '/ Monat');
	const range = (v: (typeof data.versions)[number]) =>
		`${monthShort(v.validFrom)}–${v.validTo ? monthShort(v.validTo) : 'offen'}`;
</script>

<svelte:head>
	<title>Versionen · Finanzen · Familienplaner</title>
</svelte:head>

<!-- eslint-disable svelte/no-navigation-without-resolve -- Pfade aus resolve(), nur Query ergänzt -->
<div class="space-y-4">
	<div class="flex items-end justify-between gap-2">
		<div>
			<BackLink href={resolve('/(app)/finanzen/plan')}>Plan</BackLink>
			<h2 class="mt-1 text-2xl font-bold">Versionen</h2>
		</div>
		<a href={resolve('/(app)/finanzen/plan/versionen/neu')} class="ui-btn-primary py-2">
			<Icon name="plus" class="size-5" /> Neue Version
		</a>
	</div>

	<div class="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
		{#if data.versions.length === 0}
			<div class="ui-empty">Noch keine Version. Die erste Version beginnt meist im Januar.</div>
		{:else}
			<ul class="ui-list">
				{#each data.versions as v (v.id)}
					<li>
						<a
							href={resolve('/(app)/finanzen/plan/versionen/[id]', { id: v.id })}
							class="flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/50"
						>
							<span class="min-w-0 flex-1">
								<span class="block font-semibold">{v.name}</span>
								<span class="block text-sm text-slate-600 dark:text-slate-400">
									{range(v)} · {v.itemCount} Posten
								</span>
							</span>
							<span
								class={[
									'rounded-full px-2.5 py-0.5 text-xs font-semibold',
									v.status === 'current'
										? 'bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300'
										: v.status === 'future'
											? 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300'
											: 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
								]}
							>
								{v.locked ? '🔒 ' : ''}{v.status === 'current'
									? 'gilt jetzt'
									: v.status === 'future'
										? `ab ${monthShort(v.validFrom)}`
										: 'abgeschlossen'}
							</span>
							<Icon name="chevronRight" class="size-4 text-slate-400" />
						</a>
					</li>
				{/each}
			</ul>
		{/if}

		{#if data.comparison}
			{@const c = data.comparison}
			<section class="space-y-3 ui-card" aria-labelledby="vergleich-titel">
				<h3 id="vergleich-titel" class="font-semibold">{c.to} gegenüber {c.from}</h3>
				{#if data.versions.length > 2}
					<div class="flex flex-wrap gap-2">
						{#each data.versions.slice(0, -1) as v (v.id)}
							<a
								href="?vergleich={v.id}"
								class={['ui-chip', v.id === c.toId ? 'ui-chip-on' : 'ui-chip-off']}
							>
								{v.name}
							</a>
						{/each}
					</div>
				{/if}
				{#if !c.added.length && !c.removed.length && !c.changed.length}
					<p class="ui-hint">Keine Unterschiede.</p>
				{/if}
				<ul class="divide-y divide-slate-200 text-sm dark:divide-slate-800">
					{#each c.changed as x, i (i)}
						<li class="flex justify-between gap-3 py-2">
							<span>
								{x.name}
								<span class="text-slate-600 dark:text-slate-400">
									({x.fields.map((f) => FIELD[f]).join(', ')})
								</span>
							</span>
							{#if x.delta}<span class="shrink-0 tabular-nums">
									{formatEuro(x.delta, { plus: true })}
									{per(x.basis)}
								</span>{/if}
						</li>
					{/each}
					{#each c.added as x, i (i)}
						<li class="flex justify-between gap-3 py-2">
							<span>
								{x.name}
								<span
									class="rounded bg-green-100 px-1 text-xs text-green-800 dark:bg-green-950 dark:text-green-300"
								>
									neu
								</span>
							</span>
							<span class="shrink-0 tabular-nums">{formatEuro(x.delta)} {per(x.basis)}</span>
						</li>
					{/each}
					{#each c.removed as x, i (i)}
						<li class="flex justify-between gap-3 py-2">
							<span>
								{x.name}
								<span class="rounded bg-slate-200 px-1 text-xs dark:bg-slate-800">entfällt</span>
							</span>
							<span class="shrink-0 tabular-nums">{formatEuro(x.delta)} {per(x.basis)}</span>
						</li>
					{/each}
				</ul>
				<table class="w-full text-sm tabular-nums">
					<caption class="sr-only">Kaskade je Monat vorher und nachher</caption>
					<thead>
						<tr class="text-slate-600 dark:text-slate-400">
							<th scope="col" class="py-1 text-left font-medium">Kaskade je Monat</th>
							<th scope="col" class="py-1 pl-2 text-right font-medium sm:pl-3">{c.from}</th>
							<th scope="col" class="py-1 pl-2 text-right font-medium sm:pl-3">{c.to}</th>
							<th scope="col" class="py-1 pl-2 text-right font-medium sm:pl-3">Änderung</th>
						</tr>
					</thead>
					<tbody class="divide-y divide-slate-200 dark:divide-slate-800">
						{#each c.cascade as row (row.key)}
							{@const strong =
								row.key === 'afterRunning' || row.key === 'afterSaving' || row.key === 'free'}
							<tr class={strong ? 'font-semibold' : ''}>
								<th scope="row" class="py-1.5 text-left font-[inherit] break-words hyphens-auto">
									{CASCADE[row.key]}
								</th>
								<td class="py-1.5 pl-2 text-right whitespace-nowrap sm:pl-3">
									{row.before === null ? '–' : formatEuro(row.before, { symbol: false })}
								</td>
								<td class="py-1.5 pl-2 text-right whitespace-nowrap sm:pl-3">
									{row.after === null ? '–' : formatEuro(row.after, { symbol: false })}
								</td>
								<td class="py-1.5 pl-2 text-right whitespace-nowrap sm:pl-3">
									{row.before === null || row.after === null || row.after === row.before
										? ''
										: formatEuro(row.after - row.before, { symbol: false, plus: true })}
								</td>
							</tr>
						{/each}
						{#each c.perAccount as row (row.id)}
							<tr>
								<th scope="row" class="py-1.5 pl-3 text-left font-normal">
									frei {row.name}
								</th>
								<td class="py-1.5 pl-2 text-right whitespace-nowrap sm:pl-3">
									{row.before === null ? '–' : formatEuro(row.before, { symbol: false })}
								</td>
								<td class="py-1.5 pl-2 text-right whitespace-nowrap sm:pl-3">
									{row.after === null ? '–' : formatEuro(row.after, { symbol: false })}
								</td>
								<td class="py-1.5 pl-2 text-right whitespace-nowrap sm:pl-3">
									{row.before === null || row.after === null || row.after === row.before
										? ''
										: formatEuro(row.after - row.before, { symbol: false, plus: true })}
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</section>
		{/if}
	</div>
</div>

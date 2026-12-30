<!--
	Finanzen · Plan · Einkommensteuer (Issue #219): markierte Posten einer Version mit ihrem
	Betrag im Jahr, zum Ausdrucken. Am Handy stehen Zeitraum und Rechenweg unter dem Namen, ab
	`sm` und auf Papier in eigenen Spalten.
-->
<script lang="ts">
	import { flushSync } from 'svelte';
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import Money from '#lib/components/finance/Money.svelte';
	import { berlinDay } from '#lib/dates.ts';
	import { dateLabel } from '#lib/finance/months.ts';
	import { live } from '#lib/live.svelte.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	live('finance');

	const base = resolve('/(app)/finanzen/plan/steuer');
	const count = $derived(data.groups.reduce((s, g) => s + g.rows.length, 0));
	const query = $derived(`?version=${data.version.id}&jahr=${data.year}`);

	// Datum des Ausdrucks, nicht des Ladens (die Seite kann länger offen sein).
	let printedOn = $state(berlinDay(new Date()));
	const onbeforeprint = () => flushSync(() => (printedOn = berlinDay(new Date())));
</script>

<svelte:window {onbeforeprint} />

<svelte:head>
	<title>Einkommensteuer {data.year} · Finanzen · Familienplaner</title>
</svelte:head>

<!-- eslint-disable svelte/no-navigation-without-resolve -- Pfade aus resolve(), nur Query ergänzt -->
<div class="max-w-5xl space-y-4">
	<div class="flex flex-wrap items-end gap-x-6 gap-y-3">
		<div class="min-w-0 flex-1 basis-80">
			<div class="print:hidden">
				<BackLink href="{resolve('/(app)/finanzen/plan')}?version={data.version.id}">
					Plan {data.version.name}
				</BackLink>
			</div>
			<h2 class="mt-1 text-2xl font-bold">Einkommensteuer {data.year}</h2>
			<p class="mt-1 text-sm text-slate-600 dark:text-slate-400">
				{count} Posten aus dem Plan {data.version.name}{data.partial
					? ` (gilt ${data.partial})`
					: ''} · Planwerte, keine Belege<span class="hidden print:inline">
					{` · gedruckt am ${dateLabel(printedOn)}`}
				</span>
			</p>
		</div>
		<div class="flex gap-3 max-sm:w-full print:hidden">
			<a
				href="{resolve('/(app)/finanzen/plan/steuer/auswahl')}{query}"
				class="ui-btn-secondary max-sm:flex-1 max-sm:px-2"
			>
				Posten auswählen
			</a>
			{#if count}
				<button
					type="button"
					class="ui-btn-primary max-sm:flex-1 noscript:hidden"
					onclick={() => window.print()}
				>
					Drucken
				</button>
			{/if}
		</div>
	</div>

	{#if data.years.length > 1}
		<nav aria-label="Jahr" class="flex flex-wrap gap-2 print:hidden">
			{#each data.years as year (year)}
				<a
					href="{base}?version={data.version.id}&jahr={year}"
					aria-current={year === data.year ? 'page' : undefined}
					data-sveltekit-reset="false"
					class={['ui-chip', year === data.year ? 'ui-chip-on' : 'ui-chip-off']}
				>
					{year}
				</a>
			{/each}
		</nav>
	{/if}

	{#if data.others.length}
		<p class="ui-alert-warning print:hidden">
			{data.year} gilt auch:
			{#each data.others as v, i (v.id)}
				{i ? ', ' : ''}<a
					href="{base}?version={v.id}&jahr={data.year}"
					class="font-semibold underline"
				>
					Plan {v.name}
				</a>
			{/each}
		</p>
	{/if}

	{#if data.outside.length}
		<p class="ui-hint print:hidden">
			Markiert, aber in diesem Zeitraum nicht gültig: {data.outside.join(', ')}
		</p>
	{/if}

	{#if count === 0}
		<div class="ui-empty">
			<p>Keine Posten für die Einkommensteuer {data.year}.</p>
			<p class="mt-1 print:hidden">
				<a class="ui-link" href="{resolve('/(app)/finanzen/plan/steuer/auswahl')}{query}">
					Posten auswählen
				</a>
			</p>
		</div>
	{:else}
		<!-- Auf Papier ohne Karte; der Tabellenkopf wiederholt sich auf jeder Seite. -->
		<div
			class="overflow-hidden ui-card p-0 print:overflow-visible print:rounded-none print:border-0 print:shadow-none"
		>
			<table class="w-full text-left print:text-sm">
				<thead
					class="text-sm text-slate-600 max-sm:sr-only dark:text-slate-400 print:not-sr-only print:table-header-group"
				>
					<tr class="border-b border-slate-300 dark:border-slate-700">
						<th scope="col" class="px-4 py-2 font-medium print:pl-0">Posten</th>
						<th scope="col" class="px-4 py-2 font-medium max-sm:hidden print:table-cell">
							Zeitraum
						</th>
						<th scope="col" class="px-4 py-2 text-right font-medium max-sm:hidden print:table-cell">
							Betrag (€)
						</th>
						<th scope="col" class="px-4 py-2 text-right font-medium print:pr-0">{data.year} (€)</th>
					</tr>
				</thead>
				{#each data.groups as g (g.key)}
					<tbody
						class="divide-y divide-slate-100 border-b border-slate-200 last:border-b-0 dark:divide-slate-800 dark:border-slate-700"
					>
						<tr
							class="break-inside-avoid break-after-avoid bg-slate-50 dark:bg-slate-800/50 print:bg-white"
						>
							<th scope="rowgroup" class="px-4 py-2.5 font-semibold print:py-1.5 print:pl-0">
								{g.name}
							</th>
							<td class="max-sm:hidden print:table-cell"></td>
							<td class="max-sm:hidden print:table-cell"></td>
							<td class="px-4 py-2.5 text-right font-semibold print:py-1.5 print:pr-0">
								<Money cents={g.sum} tone={false} />
							</td>
						</tr>
						{#each g.rows as r (r.id)}
							<tr class="break-inside-avoid align-top">
								<td class="px-4 py-2.5 wrap-anywhere print:py-1.5 print:pl-0">
									{r.name}
									<div class="text-sm text-slate-600 dark:text-slate-400 print:text-xs">
										<p class="tabular-nums sm:hidden print:hidden">
											{r.amount}{r.period === 'ganzes Jahr' ? '' : ` · ${r.period}`}
										</p>
										{#if r.contract}<p>{r.contract}</p>{/if}
										{#if r.description}<p class="whitespace-pre-line">{r.description}</p>{/if}
									</div>
								</td>
								<td
									class="px-4 py-2.5 whitespace-nowrap tabular-nums max-sm:hidden print:table-cell print:py-1.5"
								>
									{r.period}
								</td>
								<td
									class="px-4 py-2.5 text-right whitespace-nowrap tabular-nums max-sm:hidden print:table-cell print:py-1.5"
								>
									{r.amount}
								</td>
								<td class="px-4 py-2.5 text-right whitespace-nowrap print:py-1.5 print:pr-0">
									<Money cents={r.cents} tone={false} />
								</td>
							</tr>
						{/each}
					</tbody>
				{/each}
			</table>
		</div>
	{/if}
</div>

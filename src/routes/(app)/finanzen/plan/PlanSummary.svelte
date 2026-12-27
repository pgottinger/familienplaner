<!-- Linke Spalte des Plans (Issue #184): Kaskade als Balken, bei mehreren Hauptkonten die
     Aufteilung, und die Konten mit dem, was im Monat bleibt – ein Tipp filtert die Liste. -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import Icon from '#lib/components/Icon.svelte';
	import Money from '#lib/components/finance/Money.svelte';
	import { formatEuro } from '#lib/finance/money.ts';
	import { cascadeSteps, usedAccounts, type StepKey } from '#lib/finance/plan-list.ts';
	import type { PageData } from './$types';

	interface Props {
		plan: NonNullable<PageData['plan']>;
		/** Gewähltes Konto des Filters. */
		accountId: string | null;
		/** Adresse der Liste, gefiltert auf ein Konto (oder ohne Filter). */
		accountHref: (id: string | null) => string;
	}

	let { plan: p, accountId, accountHref }: Props = $props();

	const multi = $derived(p.mains.length > 1);
	const mainLabel = $derived(p.mains.map((m) => m.name).join(' + '));
	const used = $derived(usedAccounts(p.columns, p.totals));
	const unused = $derived(p.columns.length - used.length);
	const STEP: Record<StepKey, { label: string; bar: string }> = {
		income: { label: 'Einnahmen', bar: 'bg-sky-600 dark:bg-sky-500' },
		running: { label: 'Laufende Kosten', bar: 'bg-slate-400 dark:bg-slate-500' },
		saving: { label: 'Sparen', bar: 'bg-slate-400 dark:bg-slate-500' },
		other: { label: 'Sonstige Ausgaben', bar: 'bg-slate-400 dark:bg-slate-500' },
		free: { label: 'Frei verfügbar', bar: 'bg-teal-600 dark:bg-teal-400' }
	};
	const SPLIT_ROWS = [
		['Einnahmen', 'income', false],
		['Laufende Kosten', 'running', false],
		['Nach laufenden Kosten', 'afterRunning', true],
		['Sparen', 'saving', false],
		['Nach Sparen', 'afterSaving', true],
		['Sonstige Ausgaben', 'other', false],
		['Frei verfügbar', 'free', true]
	] as const;
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- Pfade aus resolve(), nur Query ergänzt -->
<div class="space-y-4">
	{#if p.cascade}
		<section class="ui-card" aria-labelledby="kaskade-titel">
			<h3 id="kaskade-titel" class="font-semibold">So geht der Monat auf</h3>
			<p class="text-sm text-slate-600 dark:text-slate-400">
				{multi ? `Hauptkonten: ${mainLabel}` : mainLabel}
			</p>
			<ul class="mt-3 space-y-2.5">
				{#each cascadeSteps(p.cascade) as s (s.key)}
					{@const minus = s.key === 'free' && s.cents < 0}
					<li>
						<div
							class={[
								'flex justify-between gap-2',
								s.key !== 'free'
									? 'text-sm'
									: minus
										? 'font-semibold text-red-700 dark:text-red-400'
										: 'font-semibold text-teal-800 dark:text-teal-200'
							]}
						>
							<span>{STEP[s.key].label}</span>
							<Money cents={s.cents} tone={false} class="font-semibold" />
						</div>
						<div class="relative mt-1 h-2.5 overflow-hidden rounded bg-slate-100 dark:bg-slate-800">
							<div
								class={['absolute inset-y-0 rounded', minus ? 'bg-red-600' : STEP[s.key].bar]}
								style="left: {s.left}%; width: {s.width}%"
							></div>
						</div>
					</li>
				{/each}
			</ul>
		</section>
		{#if multi}
			{@const c = p.cascade}
			<section class="ui-list" aria-labelledby="je-konto-titel">
				<h3 id="je-konto-titel" class="px-4 pt-3 pb-2 font-semibold">Je Hauptkonto</h3>
				<div class="overflow-x-auto">
					<table class="w-full text-sm tabular-nums">
						<caption class="sr-only">Kaskade je Hauptkonto, je Monat</caption>
						<thead>
							<tr class="text-slate-600 dark:text-slate-400">
								<th scope="col" class="py-2 pl-4"><span class="sr-only">Stufe</span></th>
								{#each p.mains as m (m.id)}
									<th scope="col" class="px-1.5 py-2 text-right font-medium last:pr-4">{m.name}</th>
								{/each}
							</tr>
						</thead>
						<tbody>
							{#each SPLIT_ROWS as [label, key, strong] (key)}
								<tr
									class={[
										'border-t border-slate-100 dark:border-slate-800',
										strong && 'font-semibold',
										key === 'free' && 'bg-teal-50 dark:bg-teal-950'
									]}
								>
									<th
										scope="row"
										class={['py-1.5 pl-4 text-left', strong ? 'font-semibold' : 'font-normal']}
									>
										{label}
									</th>
									{#each p.mains as m (m.id)}
										{@const v = c.accounts[m.id]?.[key] ?? 0}
										<td class="px-1.5 py-1.5 text-right last:pr-4">
											{#if v}<Money cents={v} />{/if}
										</td>
									{/each}
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			</section>
		{/if}
	{:else}
		<p class="ui-alert-warning">
			Kein Hauptkonto festgelegt. Unter
			<a class="underline" href={resolve('/(app)/finanzen/konten')}>Konten</a> ein Konto als Hauptkonto
			markieren, dann rechnet die Kaskade.
		</p>
	{/if}

	<section id="konten" class="scroll-mt-20 ui-list" aria-labelledby="konten-titel">
		<h3 id="konten-titel" class="px-4 pt-3 pb-2 font-semibold">
			Konten
			<span class="font-normal text-slate-600 dark:text-slate-400">· bleibt im Monat</span>
		</h3>
		{#each used as a (a.id)}
			{@const net = p.totals[a.id]?.net ?? 0}
			{@const on = a.id === accountId}
			<a
				href={accountHref(on ? null : a.id)}
				aria-current={on ? 'true' : undefined}
				class={[
					'flex min-h-11 items-center gap-3 border-l-4 px-3 py-2',
					on
						? 'border-l-teal-600 bg-teal-50 dark:bg-teal-950/60'
						: 'border-l-transparent hover:bg-slate-50 dark:hover:bg-slate-800/50'
				]}
			>
				<span class="min-w-0 flex-1">{a.name}</span>
				{#if net < 0}
					<span
						class="shrink-0 rounded-full bg-red-100 px-2 py-0.5 text-sm font-semibold text-red-800 tabular-nums dark:bg-red-950 dark:text-red-300"
					>
						fehlen {formatEuro(-net)}
					</span>
				{:else}
					<Money cents={net} />
				{/if}
				<Icon name={on ? 'x' : 'chevronRight'} class="size-4 shrink-0 text-slate-400" />
			</a>
		{/each}
		{#if unused}
			<p class="px-4 py-2 text-sm text-slate-600 dark:text-slate-400">
				{unused === 1 ? '1 Konto' : `${unused} Konten`} ohne Buchung
			</p>
		{/if}
	</section>
</div>

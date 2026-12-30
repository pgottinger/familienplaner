<!-- Liquiditätsverlauf eines Kontos (Bild 16): Diagramm und Buchungstage, ab Desktop
     nebeneinander (Issue #184). -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import LiquidityChart from '#lib/components/finance/LiquidityChart.svelte';
	import Money from '#lib/components/finance/Money.svelte';
	import { formatEuro } from '#lib/finance/money.ts';
	import { dayLabel } from '#lib/finance/months.ts';
	import type { PageData } from './$types';

	interface Props {
		list: NonNullable<PageData['plan']>['liquidity'];
		accountId: string | null;
		accountHref: (id: string) => string;
	}

	let { list, accountId, accountHref }: Props = $props();
	const selected = $derived(list.find((l) => l.accountId === accountId) ?? null);
	const amount = (cents: number) => formatEuro(cents, { symbol: false });
</script>

<!-- Bei nur einer Buchung stünde dieselbe Zahl zweimal da. -->
{#snippet daySum(bookings: { cents: number }[], total: number)}
	{#if bookings.length > 1}
		<span class="mt-0.5 block font-semibold">Summe <Money cents={total} plus /></span>
	{/if}
{/snippet}

<!-- eslint-disable svelte/no-navigation-without-resolve -- Pfade aus resolve(), nur Query ergänzt -->
{#if !selected}
	<div class="ui-empty">
		<p>Für kein Konto ist der Verlauf eingeschaltet.</p>
		<p class="mt-1">
			Unter <a class="ui-link" href={resolve('/(app)/finanzen/konten')}>Konten</a> beim Hauptkonto „Liquiditätsverlauf
			zeigen“ wählen.
		</p>
	</div>
{:else}
	{@const l = selected}
	{#if list.length > 1}
		<div class="flex flex-wrap gap-2">
			{#each list as x (x.accountId)}
				<a
					href={accountHref(x.accountId)}
					class={['ui-chip', x.accountId === l.accountId ? 'ui-chip-on' : 'ui-chip-off']}
					aria-current={x.accountId === l.accountId ? 'page' : undefined}
				>
					{x.name}
				</a>
			{/each}
		</div>
	{/if}
	<div class="grid items-start gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
		<section class="space-y-3 ui-card">
			<div class="flex flex-wrap justify-between gap-x-4 gap-y-1 text-sm">
				<span>
					<span class="font-semibold">{l.name}</span> · Zyklus {dayLabel(l.start)}–{dayLabel(l.end)} ·
					Start
					<span class="whitespace-nowrap tabular-nums">{formatEuro(l.startCents)}</span>
					{#if l.startFrom.kind === 'balance'}
						{#if l.startFrom.stale}
							<span class="block text-amber-800 dark:text-amber-300">
								aus dem Stand vom {dayLabel(l.startFrom.date)}{l.startFrom.date.slice(0, 4)},
								<a class="underline" href={resolve('/(app)/finanzen/konten/staende')}>
									älter als der Zyklus
								</a>
							</span>
						{:else}
							<span class="block text-slate-600 dark:text-slate-400">
								passend zum Stand vom {dayLabel(l.startFrom.date)}:
								<span class="whitespace-nowrap tabular-nums">
									{formatEuro(l.startFrom.balanceCents)}
								</span>
							</span>
						{/if}
					{/if}
				</span>
				<span class={l.min < l.bufferCents ? 'font-semibold text-red-700 dark:text-red-400' : ''}>
					Tiefster Stand <span class="tabular-nums">{formatEuro(l.min)}</span> am {dayLabel(
						l.minDate
					)}
				</span>
				<span class="text-slate-600 dark:text-slate-400">
					Puffer {formatEuro(l.bufferCents, { whole: true })}
				</span>
			</div>
			<LiquidityChart
				start={l.start}
				startCents={l.startCents}
				bufferCents={l.bufferCents}
				days={l.days}
				min={l.min}
				minDate={l.minDate}
				undated={l.undated?.balance ?? null}
				label="Verlauf {l.name}"
			/>
		</section>
		<section class="space-y-2" aria-labelledby="tage-titel">
			<h3 id="tage-titel" class="px-1 ui-section-title">
				Buchungstage {dayLabel(l.start)}–{dayLabel(l.end)}
			</h3>
			<ul class="ui-list">
				{#each l.days as d (d.date)}
					<li
						class={[
							'flex items-start gap-3 px-4 py-3',
							d.belowBuffer && 'bg-amber-50 dark:bg-amber-950/40'
						]}
					>
						<span class="w-10 shrink-0 font-semibold">{dayLabel(d.date)}</span>
						<span class="min-w-0 flex-1 text-sm">
							{#each d.bookings as b, i (i)}
								{i ? ' · ' : ''}{b.name} <Money cents={b.cents} plus />
							{/each}
							{@render daySum(d.bookings, d.total)}
							{#if d.belowZero}<span class="block font-semibold text-red-700 dark:text-red-400">
									unter 0 €
								</span>
							{:else if d.belowBuffer}<span
									class="block font-semibold text-amber-800 dark:text-amber-300"
								>
									unter dem Puffer
								</span>{/if}
						</span>
						<span
							class={[
								'shrink-0 font-semibold tabular-nums',
								d.balance < 0 && 'text-red-700 dark:text-red-400'
							]}
						>
							{amount(d.balance)}
						</span>
					</li>
				{/each}
				{#if l.undated}
					<li class="flex items-start gap-3 px-4 py-3">
						<span class="w-10 shrink-0 text-sm font-semibold">ohne Tag</span>
						<span class="min-w-0 flex-1 text-sm">
							{#each l.undated.bookings as b, i (i)}{i ? ' · ' : ''}{b.name}
								<Money cents={b.cents} plus />{/each}
							{@render daySum(l.undated.bookings, l.undated.total)}
						</span>
						<span class="shrink-0 font-semibold tabular-nums">{amount(l.undated.balance)}</span>
					</li>
				{/if}
			</ul>
		</section>
	</div>
{/if}

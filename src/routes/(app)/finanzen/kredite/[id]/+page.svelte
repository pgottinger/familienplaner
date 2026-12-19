<!-- Kredit (Issue #114, US-13 bis US-15, Bilder 10 und 15): Kennzahlen je mit dem Wert ohne
     Sondertilgung, Tilgungsplan je Jahr (aufklappbar je Monat, laufendes Jahr offen und der
     laufende Monat markiert), Abgleich mit Plan und Bank. Am großen Bildschirm stehen
     Kennzahlen, Sondertilgungen und Bank rechts neben dem Tilgungsplan. -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import FinanzTabs from '#lib/components/finance/FinanzTabs.svelte';
	import { live } from '#lib/live.svelte.ts';
	import { formatEuro } from '#lib/finance/money.ts';
	import { MONTH_NAMES, monthLabel, monthShort } from '#lib/finance/months.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	live('finance');

	const base = $derived(resolve('/(app)/finanzen/kredite/[id]', { id: data.loan.id }));
	const sub = $derived({
		sondertilgungen: resolve('/(app)/finanzen/kredite/[id]/sondertilgungen', { id: data.loan.id }),
		bank: resolve('/(app)/finanzen/kredite/[id]/bank', { id: data.loan.id }),
		abschnitte: resolve('/(app)/finanzen/kredite/[id]/abschnitte', { id: data.loan.id })
	});
	const euro = (cents: number) => formatEuro(cents);
	const money = (cents: number) => formatEuro(cents, { symbol: false });
	const currentYear = $derived(Number(data.month.slice(0, 4)));
	// Markiert ist der Monat der letzten gezahlten Rate – passend zu „Restschuld nach Rate …“.
	const paidMonth = $derived(data.kpis?.paidThrough ?? null);
	const paidYear = $derived(paidMonth ? Number(paidMonth.slice(0, 4)) : null);
	const whole = (cents: number) => formatEuro(cents, { symbol: false, whole: true });
	const short = (month: string) => MONTH_NAMES[Number(month.slice(5, 7)) - 1].slice(0, 3);
	const dateLabel = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}`;
	const deviationText = (cents: number) =>
		cents === 0
			? 'stimmt genau'
			: `${formatEuro(Math.abs(cents))} ${cents > 0 ? 'mehr' : 'weniger'} als berechnet`;
	const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
	const earlier = (n: number) =>
		[
			n >= 12 ? plural(Math.floor(n / 12), 'Jahr', 'Jahre') : '',
			n % 12 ? plural(n % 12, 'Monat', 'Monate') : ''
		]
			.filter(Boolean)
			.join(' ') + ' früher';
</script>

<svelte:head>
	<title>{data.loan.name} · Finanzen · Familienplaner</title>
</svelte:head>

{#snippet kpi(label: string, value: string, note: string | null, tone = '')}
	<div class="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
		<dt class="text-sm text-slate-600 dark:text-slate-400">{label}</dt>
		<dd class={['text-lg font-semibold tabular-nums', tone]}>{value}</dd>
		{#if note}<dd class="text-sm text-slate-600 dark:text-slate-400">{note}</dd>{/if}
	</div>
{/snippet}

<!-- eslint-disable svelte/no-navigation-without-resolve -- Pfade aus resolve(), nur Query ergänzt -->
<div class="mx-auto max-w-xl space-y-4 lg:max-w-5xl">
	<FinanzTabs active="kredite" />
	<div class="flex items-start justify-between gap-2">
		<div class="min-w-0">
			<BackLink href={resolve('/(app)/finanzen/kredite')}>Kredite</BackLink>
			<h2 class="mt-1 text-2xl font-bold">{data.loan.name}</h2>
			<p class="text-sm text-slate-600 dark:text-slate-400">{data.loan.subtitle}</p>
		</div>
		<a
			href={resolve('/(app)/finanzen/kredite/[id]/bearbeiten', { id: data.loan.id })}
			class="mt-6 ui-btn-secondary py-2"
		>
			<Icon name="pencil" class="size-4" /> Bearbeiten
		</a>
	</div>

	{#if data.loan.description}
		<p class="whitespace-pre-line text-slate-700 dark:text-slate-300">{data.loan.description}</p>
	{/if}

	{#if data.error}
		<p role="alert" class="ui-alert-error">
			{data.error.message} (ab {monthShort(data.error.month)}). Bitte Rate, Sollzins oder Abschnitte
			prüfen.
		</p>
	{/if}

	{#each data.planLines.filter((l) => l.differs) as l (l.part)}
		<p class="ui-alert-warning">
			Plan und Kredit weichen ab: {l.part} im Plan {euro(l.planCents)}, laut Kredit
			{euro(l.loanCents)} im {monthLabel(data.month)} ({l.items.join(', ')}).
		</p>
	{/each}

	<div
		class="space-y-4 lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start lg:gap-6 lg:space-y-0"
	>
		<div class="space-y-4 lg:order-2">
			{#if data.kpis}
				{@const k = data.kpis}
				<section aria-label="Kennzahlen">
					<dl class="grid grid-cols-2 gap-2">
						{@render kpi(
							'Restschuld',
							euro(k.residual),
							k.paidThrough ? `nach Rate ${monthShort(k.paidThrough)}` : 'vor der ersten Rate'
						)}
						{#if k.fixedEnd !== null && data.loan.fixedUntilMonth}
							{@render kpi(
								`Ende Zinsbindung ${monthShort(data.loan.fixedUntilMonth)}`,
								euro(k.fixedEnd),
								k.fixedEndWithout !== null && k.fixedEndWithout !== k.fixedEnd
									? `ohne Sondertilgung ${euro(k.fixedEndWithout)}`
									: null
							)}
						{/if}
						{@render kpi(
							'Schuldenfrei',
							k.debtFree ? monthShort(k.debtFree) : '–',
							k.debtFreeWithout && k.debtFreeWithout !== k.debtFree
								? `ohne Sondertilgung ${monthShort(k.debtFreeWithout)}`
								: null
						)}
						{@render kpi(
							'Zinsen gesamt',
							euro(k.interest),
							k.interestWithout !== null && k.interestWithout !== k.interest
								? `ohne Sondertilgung ${euro(k.interestWithout)}`
								: null
						)}
						{#if k.saved}
							{@render kpi(
								'Zinsersparnis',
								euro(k.saved),
								k.monthsEarlier ? `durch Sondertilgung, ${earlier(k.monthsEarlier)}` : null,
								'text-teal-800 dark:text-teal-200'
							)}
						{/if}
					</dl>
				</section>
			{/if}

			<ul class="ui-list">
				<li>
					<a href={sub.sondertilgungen} class="flex min-h-14 items-center gap-3 px-4 py-3">
						<span class="min-w-0 flex-1">
							<span class="block font-medium">Sondertilgungen</span>
							{#if data.specials.count === 0}
								<span class="block text-sm text-slate-600 dark:text-slate-400">noch keine</span>
							{:else}
								{#each data.specials.labels as s (s.label)}
									<span class="block text-sm text-slate-600 dark:text-slate-400">
										{euro(s.cents)}
										{s.label}
									</span>
								{/each}
								{#if data.specials.count > data.specials.labels.length}
									<span class="block text-sm text-slate-600 dark:text-slate-400">
										und {data.specials.count - data.specials.labels.length} weitere
									</span>
								{/if}
							{/if}
							{#if data.specials.limitCents !== null}
								<span class="block text-sm text-slate-600 dark:text-slate-400">
									{currentYear}: {euro(data.specials.thisYear)} von {euro(data.specials.limitCents)}
									({data.loan.limitLabel} p. a.)
								</span>
							{/if}
						</span>
						<Icon name="chevronRight" class="size-5 text-slate-400" />
					</a>
				</li>
				<li>
					<a href={sub.bank} class="flex min-h-14 items-center gap-3 px-4 py-3">
						<span class="min-w-0 flex-1">
							<span class="block font-medium">Restschuld laut Bank</span>
							<span class="block text-sm text-slate-600 dark:text-slate-400">
								{#if data.bank}
									{dateLabel(data.bank.date)}: {euro(data.bank.residual)}
									{#if data.bank.deviation !== null}
										· {deviationText(data.bank.deviation)}
									{/if}
								{:else}
									noch kein Abgleich
								{/if}
							</span>
						</span>
						<Icon name="chevronRight" class="size-5 text-slate-400" />
					</a>
				</li>
				<li>
					<a href={sub.abschnitte} class="flex min-h-14 items-center gap-3 px-4 py-3">
						<span class="min-w-0 flex-1">
							<span class="block font-medium">Anschlussfinanzierung</span>
							<span class="block text-sm text-slate-600 dark:text-slate-400">
								{#if data.periods.length}
									{#each data.periods as p (p.fromMonth)}
										<span class="block">
											ab {monthShort(p.fromMonth)}: {p.rate} · Rate {euro(p.paymentCents)}
										</span>
									{/each}
								{:else}
									keine Abschnitte
								{/if}
							</span>
						</span>
						<Icon name="chevronRight" class="size-5 text-slate-400" />
					</a>
				</li>
			</ul>
			{#each data.planLines.filter((l) => !l.differs) as l (l.part)}
				<p class="text-sm text-slate-600 dark:text-slate-400">
					{l.part} im Plan: {euro(l.planCents)} ({l.items.join(', ')}), passt zum Kredit.
				</p>
			{/each}
		</div>

		<section class="space-y-2 lg:order-1" aria-labelledby="loan-schedule">
			<div class="flex flex-wrap items-center justify-between gap-2">
				<h3 id="loan-schedule" class="ui-section-title">Tilgungsplan je Jahr</h3>
				{#if data.hasSpecials}
					<div class="flex gap-2">
						<a
							href={base}
							aria-current={!data.without ? 'page' : undefined}
							class={['ui-chip', data.without ? 'ui-chip-off' : 'ui-chip-on']}
						>
							mit Sondertilgung
						</a>
						<a
							href="{base}?ohne"
							aria-current={data.without ? 'page' : undefined}
							class={['ui-chip', data.without ? 'ui-chip-on' : 'ui-chip-off']}
						>
							ohne
						</a>
					</div>
				{/if}
			</div>
			{#if data.years.length === 0}
				<div class="ui-empty"><p class="font-medium">Kein Tilgungsplan</p></div>
			{:else}
				<div class="ui-list">
					{#each data.years as y (y.year)}
						<details
							open={y.year === currentYear || y.year === paidYear}
							class="group border-b border-slate-200 last:border-b-0 dark:border-slate-800"
						>
							<summary
								class={[
									'flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 py-2',
									y.year === currentYear && 'bg-teal-50 dark:bg-teal-950/40'
								]}
							>
								<Icon
									name="chevronRight"
									class="size-4 shrink-0 text-slate-400 transition-transform group-open:rotate-90"
								/>
								<!-- Handy: Jahr und Restschuld in der ersten Zeile, Summen (volle Euro) darunter;
								     ab sm alles in einer Zeile. -->
								<span class="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3">
									<span class="w-12 shrink-0 font-semibold tabular-nums">{y.year}</span>
									<span
										class="order-last w-full text-sm text-slate-600 sm:order-none sm:w-auto sm:flex-1 dark:text-slate-400"
									>
										Zins {whole(y.interest)} · Tilgung {whole(y.principal)}{y.special
											? ` · Sonder ${whole(y.special)}`
											: ''}{#if y.overLimit}
											<span
												class="ml-1 rounded bg-amber-100 px-1 text-xs font-semibold text-amber-800 dark:bg-amber-950 dark:text-amber-300"
											>
												über Recht
											</span>
										{/if}{#if !data.without && y.bank && y.bank.deviation !== null}
											<span
												class={[
													'ml-1 text-xs whitespace-nowrap',
													y.bank.deviation === 0
														? 'text-teal-800 dark:text-teal-200'
														: 'text-amber-800 dark:text-amber-300'
												]}
											>
												Bank {y.bank.deviation === 0
													? '±0,00'
													: formatEuro(y.bank.deviation, { symbol: false, plus: true })}
											</span>
										{/if}
									</span>
									<span class="ml-auto font-semibold tabular-nums">{money(y.residual)}</span>
								</span>
							</summary>
							<div class="overflow-x-auto border-t border-slate-200 dark:border-slate-800">
								<table class="w-full text-sm tabular-nums">
									<caption class="sr-only">Tilgungsplan {y.year} je Monat</caption>
									<thead class="text-xs text-slate-600 dark:text-slate-400">
										<tr>
											<th scope="col" class="px-2 py-1.5 text-left font-medium sm:px-3">Monat</th>
											<th
												scope="col"
												class="hidden px-3 py-1.5 text-right font-medium sm:table-cell"
											>
												Rate
											</th>
											<th scope="col" class="px-2 py-1.5 text-right font-medium">Zins</th>
											<th scope="col" class="px-2 py-1.5 text-right font-medium">Tilgung</th>
											{#if !data.without}
												<th scope="col" class="px-2 py-1.5 text-right font-medium">Sonder</th>
											{/if}
											<th scope="col" class="px-2 py-1.5 text-right font-medium sm:px-3">
												Restschuld
											</th>
										</tr>
									</thead>
									<tbody>
										{#each y.rows as r (r.month)}
											{@const current = r.month === paidMonth}
											<tr
												aria-current={current ? 'date' : undefined}
												class={[
													'border-t border-slate-100 dark:border-slate-800',
													current && 'bg-teal-50 font-semibold dark:bg-teal-950/40'
												]}
											>
												<th
													scope="row"
													class="px-2 py-1.5 text-left font-normal whitespace-nowrap sm:px-3"
												>
													{short(r.month)}<span class="sr-only">{` ${r.month.slice(0, 4)}`}</span>
												</th>
												<td class="hidden px-3 py-1.5 text-right sm:table-cell">
													{money(r.payment)}
												</td>
												<td class="px-2 py-1.5 text-right">{money(r.interest)}</td>
												<td class="px-2 py-1.5 text-right">{money(r.principal)}</td>
												{#if !data.without}
													<td class="px-2 py-1.5 text-right">
														{r.special ? money(r.special) : ''}
													</td>
												{/if}
												<td class="px-2 py-1.5 text-right sm:px-3">{money(r.residual)}</td>
											</tr>
										{/each}
									</tbody>
								</table>
							</div>
						</details>
					{/each}
				</div>
			{/if}
		</section>
	</div>
</div>

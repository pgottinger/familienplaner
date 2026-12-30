<!-- Kontoseite (Issue #114, US-10/US-11, Bild 6): Beschreibung, Stand gegen Soll, Verlauf
     als Diagramm und Monatsliste mit Lücken. Ein Tipp auf einen Monat öffnet ihn. -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Toast from '#lib/components/Toast.svelte';
	import SavingsChart from '#lib/components/finance/SavingsChart.svelte';
	import WithdrawalChart from '#lib/components/finance/WithdrawalChart.svelte';
	import { live } from '#lib/live.svelte.ts';
	import type { WithdrawalBasis } from '#lib/finance/withdrawal.ts';
	import { formatEuro } from '#lib/finance/money.ts';
	import { asOfLabel, dateLabel, isMonthEnd, monthLabel, monthShort } from '#lib/finance/months.ts';
	import { deviationText, FORECAST_YEARS, formatMilliPct } from '#lib/finance/savings.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	live('finance');

	const monthHref = (month: string) =>
		resolve('/(app)/finanzen/konten/[id]/stand/[monat]', { id: data.account.id, monat: month });
	const planHref = $derived(
		resolve('/(app)/finanzen/konten/[id]/sparplan', { id: data.account.id })
	);

	// Nach dem Löschen leitet die Action mit ?geloescht=<Schlüssel> hierher.
	const toast = $derived(
		form && 'restored' in form && form.restored
			? { message: 'Stand wiederhergestellt.', undo: undefined }
			: data.deleted
				? {
						message: `${data.deleted.label} gelöscht`,
						undo: { action: '?/restoreBalance', fields: { token: data.deleted.token } }
					}
				: null
	);
	const forecastLast = $derived(data.chart.findLast((p) => p.forecast) ?? null);
	const chartTarget = $derived(
		data.chartTarget
			? {
					month: data.chartTarget.targetMonth ?? data.chartTarget.reachedIn,
					cents: data.chartTarget.targetCents
				}
			: null
	);
	const accountHref = $derived(resolve('/(app)/finanzen/konten/[id]', { id: data.account.id }));
	const chartLabel = $derived(
		(data.latest
			? `Verlauf ${data.account.name}: Stand ${asOfLabel(data.latest.date)} ${formatEuro(data.latest.cents)}` +
				(data.latest.soll !== null ? `, Soll ${formatEuro(data.latest.soll)}` : '') +
				(data.latest.deviation ? `, ${deviationText(data.latest.deviation)}` : '')
			: `Verlauf ${data.account.name}: nur Soll aus dem Sparplan`) +
			(forecastLast?.soll != null
				? `, Prognose ${monthShort(forecastLast.month)} ${formatEuro(forecastLast.soll)}`
				: '') +
			(data.tax?.on ? ', Soll und Prognose nach Steuern' : '')
	);
	const hasIst = $derived(data.chart.some((p) => p.ist !== null));
	const hasProj = $derived(data.chart.some((p) => p.proj !== null));
	const hasHist = $derived(data.chart.some((p) => p.hist !== null));
	const planPct = $derived(data.returns.plan ? `${data.returns.plan} p. a.` : '');
	const histPct = $derived(
		data.returns.historic !== null ? `bisher ${formatMilliPct(data.returns.historic)} p. a.` : ''
	);
	// Kurze Namen für den Kasten beim Antippen (die Legende nennt die Renditen ausführlich).
	const names = $derived({
		soll: 'Soll',
		proj: 'ab Stand, Annahme',
		hist:
			data.returns.historic !== null
				? `ab Stand, ${formatMilliPct(data.returns.historic)}`
				: 'ab Stand, bisher'
	});
	const endMonth = $derived(data.ends.month ? monthShort(data.ends.month) : '');
	// Geschütztes Leerzeichen: „€“ bricht nicht allein in die nächste Zeile.
	const euro = (c: number) => formatEuro(c, { whole: true }).replace(' €', '\u00a0€');
	// Entnahmeplan (Issue #156): je Variante eigene Farbe und Strichart, wie in der Legende.
	const WITHDRAWAL_STYLES = [
		{
			cls: 'stroke-teal-700 dark:stroke-teal-400',
			text: 'text-teal-700 dark:text-teal-400',
			dash: '',
			mark: '━'
		},
		{
			cls: 'stroke-orange-700 dark:stroke-orange-500',
			text: 'text-orange-700 dark:text-orange-500',
			dash: '8 3',
			mark: '╍'
		},
		{
			cls: 'stroke-sky-700 dark:stroke-sky-400',
			text: 'text-sky-700 dark:text-sky-400',
			dash: '4 3',
			mark: '╌'
		},
		{
			cls: 'stroke-violet-700 dark:stroke-violet-400',
			text: 'text-violet-700 dark:text-violet-400',
			dash: '2 3',
			mark: '┅'
		},
		{
			cls: 'stroke-slate-600 dark:stroke-slate-300',
			text: 'text-slate-600 dark:text-slate-300',
			dash: '8 3 2 3',
			mark: '┉'
		}
	];
	const variantName = (years: number | null) =>
		years === null ? 'Kein Verzehr' : `${years} Jahre`;
	const withdrawalPlan = $derived(data.withdrawal?.plan ?? null);
	const basisOptions = $derived(data.withdrawal?.options.filter((o) => o.available) ?? []);
	const withdrawalRows = $derived(
		withdrawalPlan
			? withdrawalPlan.variants.map((v, k) => ({
					...v,
					...WITHDRAWAL_STYLES[k],
					name: variantName(v.years)
				}))
			: []
	);
	const withdrawalLines = $derived(
		withdrawalRows.map((r) => ({ name: r.name, values: r.curve, cls: r.cls, dash: r.dash }))
	);
	/** Vermögen in Jahrzehnten: auf 1.000 € gerundet (wie in der Rente). */
	const rough = (cents: number) => euro(Math.round(cents / 100_000) * 100_000);
	const withdrawalLabel = $derived(
		withdrawalPlan
			? `Entnahmeplan ${data.account.name}: Kapital ${formatEuro(withdrawalPlan.capitalCents, { whole: true })} ab ${monthShort(withdrawalPlan.start.month)} in heutiger Kaufkraft, ` +
					withdrawalRows
						.map((r) => `${r.name} ${formatEuro(r.drawCents, { whole: true })} im Monat`)
						.join(', ')
			: ''
	);
	const START_REASONS = {
		planEnd: 'mit dem letzten Abschnitt des Sparplans ohne Rate',
		targetMonth: 'nach dem Zielmonat des Sparplans',
		targetReached: 'nachdem das Soll den Zielbetrag erreicht'
	} as const;
	/**
	 * Abfrage der Kontoseite mit den Umschaltern (ohne JavaScript bedienbar): Standard „mit
	 * Steuern“ und Entnahme „ab Stand“ stehen nicht in der Adresse.
	 */
	function viewQuery(change: { withTax?: boolean; basis?: WithdrawalBasis }) {
		const withTax = change.withTax ?? data.tax?.on ?? true;
		const basis = change.basis ?? data.withdrawal?.basis ?? 'stand';
		const params = [withTax ? '' : 'ohne-steuern', basis === 'stand' ? '' : `entnahme=${basis}`]
			.filter(Boolean)
			.join('&');
		return params ? `?${params}` : '';
	}
	const basisLabel = (o: { basis: WithdrawalBasis; returnMilliPct: number | null }) =>
		o.basis === 'stand'
			? `ab Stand${planPct ? `, ${planPct.replace(' p. a.', '')}` : ''}`
			: o.basis === 'bisher'
				? `ab Stand, bisher${o.returnMilliPct !== null ? ` ${formatMilliPct(o.returnMilliPct)}` : ''}`
				: 'Prognose (Soll)';
	const tone = (cents: number) => (cents < 0 ? 'text-red-700 dark:text-red-400' : '');
</script>

<svelte:head>
	<title>{data.account.name} · Finanzen · Familienplaner</title>
</svelte:head>

<!-- Ab Desktop-Breite über die ganze Breite: links Stand und Diagramm, rechts Sparplan und Monate. -->
<div class="space-y-4">
	<div class="flex items-start justify-between gap-2">
		<div class="min-w-0">
			<BackLink href={resolve('/(app)/finanzen/konten')}>Konten</BackLink>
			<h2 class="mt-1 text-2xl font-bold">{data.account.name}</h2>
			<p class="text-sm text-slate-600 dark:text-slate-400">{data.account.subtitle}</p>
			{#if data.account.archived}
				<span
					class="mt-1 inline-block rounded-full bg-slate-200 px-2.5 py-0.5 text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300"
				>
					archiviert
				</span>
			{/if}
		</div>
		<a
			href={resolve('/(app)/finanzen/konten/[id]/bearbeiten', { id: data.account.id })}
			class="mt-6 ui-btn-secondary py-2"
		>
			<Icon name="pencil" class="size-4" /> Bearbeiten
		</a>
	</div>

	{#if data.account.powerOfAttorney}
		<p class="text-slate-700 dark:text-slate-300">Vollmacht: {data.account.powerOfAttorney}</p>
	{/if}
	{#if data.account.description}
		<p class="whitespace-pre-line text-slate-700 dark:text-slate-300">{data.account.description}</p>
	{/if}

	<div
		class="space-y-4 lg:grid lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start lg:gap-6 lg:space-y-0"
	>
		<div class="space-y-4">
			<section class="space-y-3 ui-card">
				{#if data.latest}
					<dl class="grid grid-cols-2 gap-3">
						<div>
							<dt class="text-sm text-slate-600 dark:text-slate-400">
								Stand {asOfLabel(data.latest.date)}
							</dt>
							<dd class={['text-xl font-semibold tabular-nums', tone(data.latest.cents)]}>
								{formatEuro(data.latest.cents)}
							</dd>
						</div>
						{#if data.latest.soll !== null}
							<div>
								<dt class="text-sm text-slate-600 dark:text-slate-400">Soll</dt>
								<dd class="text-xl font-semibold tabular-nums">{formatEuro(data.latest.soll)}</dd>
							</div>
						{/if}
					</dl>
					{#if data.latest.deviation}
						<p
							class={[
								'font-medium',
								data.latest.deviation.cents < 0
									? 'text-red-700 dark:text-red-400'
									: 'text-teal-800 dark:text-teal-200'
							]}
						>
							{deviationText(data.latest.deviation)}
						</p>
					{/if}
				{:else}
					<p class="text-slate-600 dark:text-slate-400">Noch kein Stand eingetragen.</p>
				{/if}
				{#if data.chart.length > 1}
					{#if data.tax}
						<div class="flex gap-2">
							<a
								href="{accountHref}{viewQuery({ withTax: true })}"
								data-sveltekit-reset="false"
								aria-current={data.tax.on ? 'page' : undefined}
								class={['ui-chip', data.tax.on ? 'ui-chip-on' : 'ui-chip-off']}
							>
								mit Steuern
							</a>
							<a
								href="{accountHref}{viewQuery({ withTax: false })}"
								data-sveltekit-reset="false"
								aria-current={!data.tax.on ? 'page' : undefined}
								class={['ui-chip', data.tax.on ? 'ui-chip-off' : 'ui-chip-on']}
							>
								ohne Steuern
							</a>
						</div>
					{/if}
					{#if data.hasSections && data.now.soll !== null}
						<!-- Soll/Ist des laufenden Monats, im Diagramm schwer abzulesen. -->
						<p class="text-sm">
							<span class="font-medium">
								{data.now.date && !isMonthEnd(data.now.date)
									? dateLabel(data.now.date)
									: monthLabel(data.now.month)}:
							</span>
							Soll <span class="font-semibold tabular-nums">{formatEuro(data.now.soll)}</span>
							·
							{#if data.now.ist !== null}
								Ist <span class="font-semibold tabular-nums">{formatEuro(data.now.ist)}</span>
							{:else}
								<span class="text-slate-600 dark:text-slate-400">Ist noch nicht eingetragen</span>
							{/if}
						</p>
					{/if}
					<SavingsChart points={data.chart} target={chartTarget} {names} label={chartLabel} />
					<ul class="space-y-1 text-sm text-slate-600 dark:text-slate-400">
						{#if hasIst}
							<li class="flex gap-2">
								<span aria-hidden="true" class="w-5 text-teal-700 dark:text-teal-400">━</span>
								<span>
									Ist{data.latest
										? ` (${asOfLabel(data.latest.date)}: ${euro(data.latest.cents)})`
										: ''}
								</span>
							</li>
						{/if}
						{#if data.hasSections}
							<li class="flex gap-2">
								<span aria-hidden="true" class="w-5">┅</span>
								<span>
									Soll{forecastLast ? ' und Prognose' : ''}{planPct ? ` mit ${planPct}` : ''}{data
										.ends.soll !== null
										? ` – ${endMonth}: ${euro(data.ends.soll)}`
										: ''}
								</span>
							</li>
						{/if}
						{#if hasProj}
							<li class="flex gap-2">
								<span aria-hidden="true" class="w-5 text-teal-600">╌</span>
								<span>
									Ab Stand mit {planPct || 'angenommener Rendite'}{data.ends.proj !== null
										? ` – ${endMonth}: ${euro(data.ends.proj)}`
										: ''}
								</span>
							</li>
						{/if}
						{#if hasHist}
							<li class="flex gap-2">
								<span aria-hidden="true" class="w-5 text-orange-700 dark:text-orange-600">╌</span>
								<span>
									Ab Stand mit {histPct}{data.ends.hist !== null
										? ` – ${endMonth}: ${euro(data.ends.hist)}`
										: ''}
								</span>
							</li>
						{/if}
						{#if chartTarget?.month || chartTarget?.cents != null}
							<li class="flex gap-2">
								<span aria-hidden="true" class="w-5 text-teal-700 dark:text-teal-400">○</span>
								<span>Ziel</span>
							</li>
						{/if}
					</ul>
					{#if data.tax?.on}
						<p class="text-sm text-slate-600 dark:text-slate-400">
							Soll und Prognose nach Steuern{data.tax.until
								? `: bis ${monthShort(data.tax.until)} zusammen ${formatEuro(data.tax.totalCents, { whole: true })}`
								: ''}. Freistellungsauftrag {formatEuro(data.tax.allowanceCents, { whole: true })} im
							Jahr, Teilfreistellung {formatMilliPct(data.tax.partialExemptionBp * 10)}{data.tax
								.churchTaxBp
								? `, Kirchensteuer ${formatMilliPct(data.tax.churchTaxBp * 10)}`
								: ''}.
						</p>
					{/if}
				{/if}
			</section>

			{#if data.withdrawal !== undefined}
				<section class="space-y-3 ui-card" aria-labelledby="entnahme-titel">
					<h3 id="entnahme-titel" class="ui-section-title">Entnahmeplan</h3>
					{#if data.withdrawal.hasEnd && basisOptions.length > 1}
						<div class="flex flex-wrap gap-2">
							{#each basisOptions as o (o.basis)}
								{@const on = o.basis === data.withdrawal.basis}
								<a
									href="{accountHref}{viewQuery({ basis: o.basis })}"
									data-sveltekit-reset="false"
									aria-current={on ? 'page' : undefined}
									class={['ui-chip', on ? 'ui-chip-on' : 'ui-chip-off']}
								>
									{basisLabel(o)}
								</a>
							{/each}
						</div>
					{/if}
					{#if !data.withdrawal.hasEnd}
						<p class="text-sm text-slate-600 dark:text-slate-400">
							Der Sparplan hat noch kein Ende. Legt einen Zielmonat oder Zielbetrag fest oder
							beendet die Sparphase mit einem letzten Abschnitt ohne Rate.
						</p>
					{:else if !withdrawalPlan}
						<p class="text-sm text-slate-600 dark:text-slate-400">
							Am Ende der Sparphase ist auf dieser Grundlage kein Kapital da.
						</p>
					{:else}
						{@const w = withdrawalPlan}
						{@const hasNet = w.variants.some((v) => v.netAverageCents !== null)}
						<p class="text-sm">
							Ab <span class="font-semibold">{monthShort(w.start.month)}</span>
							({START_REASONS[w.start.reason]}),
							{w.basis === 'soll'
								? 'laut Soll'
								: `vom Stand ${data.latest ? asOfLabel(data.latest.date) : ''} fortgeschrieben`}:
							{w.start.month.slice(0, 4)} etwa {rough(w.nominalCents)} vor Steuern,
							<span class="font-semibold whitespace-nowrap">
								heute wert {rough(w.capitalCents)}
							</span>
						</p>
						<WithdrawalChart
							months={w.months}
							lines={withdrawalLines}
							startCents={w.capitalCents}
							label={withdrawalLabel}
						/>
						<ul class="flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-600 dark:text-slate-400">
							{#each withdrawalRows as r (r.name)}
								<li class="flex gap-1.5">
									<span aria-hidden="true" class={r.text}>
										{r.mark}
									</span>
									{r.name}
								</li>
							{/each}
						</ul>
						<p class="text-sm text-slate-600 dark:text-slate-400">
							Entnahme im Monat, in heutiger Kaufkraft; steigt jedes Jahr mit den Preisen
						</p>
						<table class="w-full text-sm tabular-nums">
							<caption class="sr-only">
								Monatliche Entnahme je Variante in heutiger Kaufkraft, vor und nach Steuern
							</caption>
							<thead class="text-xs text-slate-600 dark:text-slate-400">
								<tr>
									<th scope="col" class="py-1.5 pr-2 text-left font-medium">Variante</th>
									<th scope="col" class="px-2 py-1.5 text-right font-medium">vor Steuern</th>
									{#if hasNet}
										<th scope="col" class="py-1.5 pl-2 text-right font-medium">nach Steuern Ø</th>
									{/if}
								</tr>
							</thead>
							{#each withdrawalRows as r (r.name)}
								<tbody class="border-t border-slate-200 dark:border-slate-700">
									<tr>
										<th scope="row" class="pt-1.5 pr-2 text-left align-top font-normal">
											<span class="block font-medium">{r.name}</span>
											<span class="block text-xs text-slate-600 dark:text-slate-400">
												{r.years === null
													? 'nur Erträge über der Inflation'
													: `reicht bis ${monthShort(r.untilMonth)}`}
											</span>
										</th>
										<td class="px-2 pt-1.5 text-right align-top font-semibold">
											{euro(r.drawCents)}
										</td>
										{#if r.netAverageCents !== null}
											<td class="pt-1.5 pl-2 text-right align-top">
												<span class="block font-semibold">{euro(r.netAverageCents)}</span>
												<span
													class="block text-xs whitespace-nowrap text-slate-600 dark:text-slate-400"
												>
													1. Jahr {euro(r.netFirstYearCents!)}
												</span>
											</td>
										{/if}
									</tr>
									<tr class="text-xs text-slate-600 dark:text-slate-400">
										<td colspan={hasNet ? 3 : 2} class="pb-1.5">
											ohne Inflationsausgleich {euro(r.flatCents)} vor Steuern
										</td>
									</tr>
								</tbody>
							{/each}
						</table>
						<p class="text-sm text-slate-600 dark:text-slate-400">
							Rendite in der Entnahme {formatMilliPct(w.assumptions.returnAfterMilliPct)}, Inflation
							{formatMilliPct(w.assumptions.inflationMilliPct)}, wie in der Rente.
							<a href={resolve('/(app)/finanzen/rente/einstellungen')} class="ui-link">
								Annahmen ändern
							</a>
						</p>
					{/if}
					{#if data.retirementDraw}
						{@const d = data.retirementDraw}
						<p class="border-t border-slate-200 pt-3 text-sm dark:border-slate-700">
							<a href={resolve('/(app)/finanzen/rente/einnahmen')} class="ui-link">In der Rente</a>
							ab {monthShort(d.from)}:
							<span class="font-semibold whitespace-nowrap tabular-nums">{euro(d.drawCents)}</span>
							im Monat vor Abzügen,
							{d.until
								? `Verzehr, reicht bis ${monthShort(d.until)}`
								: 'kein Verzehr, nur Erträge über der Inflation'}{d.reserveCents
								? `; ${euro(d.reserveCents)} bleiben als Notgroschen`
								: ''}.
						</p>
					{/if}
				</section>
			{/if}
		</div>

		<div class="space-y-4">
			<a href={planHref} class="flex min-h-14 items-center gap-3 ui-card">
				<span class="min-w-0 flex-1">
					<span class="block font-medium">Sparplan</span>
					<span class="block text-sm text-slate-600 dark:text-slate-400">
						{#if data.plan && data.vl && !data.plan.rateCents}
							Ruhezeit, keine Raten mehr
						{:else if data.plan}
							{formatEuro(data.plan.rateCents)}
							{data.plan.rhythm}{data.plan.returnMilliPct
								? ` · ${formatMilliPct(data.plan.returnMilliPct)} p. a.`
								: ''}{data.plan.sections > 1 ? ` · ${data.plan.sections} Abschnitte` : ''}
						{:else if data.hasSections}
							beginnt später
						{:else}
							Noch kein Sparplan – Soll festlegen
						{/if}
					</span>
					{#if data.deposits}
						<span class="block text-sm text-slate-600 dark:text-slate-400">
							Nächste Einmalzahlung {monthShort(data.deposits.month)}: {formatEuro(
								data.deposits.cents
							)}{data.deposits.more ? ` · ${data.deposits.more} weitere` : ''}
						</span>
					{/if}
					{#if data.target && data.target.targetCents === null}
						{#if data.target.targetMonth && data.target.sollAtTarget !== null}
							<span class="block text-sm text-slate-600 dark:text-slate-400">
								Ziel {monthShort(data.target.targetMonth)}: laut Soll
								{formatEuro(data.target.sollAtTarget, { whole: true })}
							</span>
						{/if}
					{:else if data.target && data.target.targetCents !== null}
						<span class="block text-sm text-slate-600 dark:text-slate-400">
							Ziel {formatEuro(data.target.targetCents, { whole: true })}{data.target.targetMonth
								? ` bis ${monthShort(data.target.targetMonth)}`
								: ''}:
							{#if data.target.reachedIn && data.target.reachedIn > data.until && !data.target.targetMonth}
								voraussichtlich {monthShort(data.target.reachedIn)}
							{:else if data.target.reachedIn && (!data.target.targetMonth || data.target.reachedIn <= data.target.targetMonth)}
								laut Soll erreicht {monthShort(data.target.reachedIn)}
							{:else if data.target.sollAtTarget !== null}
								laut Soll {formatEuro(data.target.sollAtTarget, { whole: true })}, es fehlen
								{formatEuro(data.target.targetCents - data.target.sollAtTarget, { whole: true })}
							{:else}
								laut Soll nicht innerhalb von {FORECAST_YEARS} Jahren
							{/if}
						</span>
					{/if}
				</span>
				<Icon name="chevronRight" class="size-5 text-slate-400" />
			</a>

			{#if data.vl !== undefined}
				<section class="space-y-2 ui-card" aria-labelledby="vl-titel">
					<h3 id="vl-titel" class="font-medium">Vermögenswirksame Leistungen</h3>
					{#if data.vl}
						<p class="text-sm font-medium text-teal-800 dark:text-teal-200">{data.vl.text}</p>
						<dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm tabular-nums">
							<dt class="text-slate-600 dark:text-slate-400">Sparphase</dt>
							<dd>{monthShort(data.vl.start)} bis {monthShort(data.vl.lastRate)}</dd>
							{#if data.vl.restFrom < data.vl.availableFrom}
								<dt class="text-slate-600 dark:text-slate-400">Ruhezeit</dt>
								<dd>{monthShort(data.vl.restFrom)} bis {monthShort(data.vl.restTo)}</dd>
							{/if}
							<dt class="text-slate-600 dark:text-slate-400">Auszahlbar</dt>
							<dd>ab {monthShort(data.vl.availableFrom)}</dd>
						</dl>
					{:else}
						<p class="text-sm text-slate-600 dark:text-slate-400">
							Noch ohne Laufzeit – Vertragsbeginn unter Bearbeiten eintragen oder einen Sparplan
							anlegen.
						</p>
					{/if}
				</section>
			{/if}

			{#if data.account.pension}
				<a
					href={resolve('/(app)/finanzen/konten/[id]/vorsorge', { id: data.account.id })}
					class="flex min-h-14 items-center gap-3 ui-card"
				>
					<span class="min-w-0 flex-1">
						<span class="block font-medium">Altersvorsorge</span>
						<span class="block text-sm text-slate-600 dark:text-slate-400">
							{#if !data.pension}
								Noch kein Vertrag – Fördermodell und Kinder festlegen
							{:else if data.pension.expectedCents !== null}
								{data.pension.model} · {data.pension.year}
								{data.pension.state ? 'erwartet' : 'Zulage erwartet'}
								{formatEuro(data.pension.expectedCents)}
							{:else}
								{data.pension.model ?? 'ohne Fördermodell'} · keine Fassung für {data.pension.year}
							{/if}
						</span>
					</span>
					<Icon name="chevronRight" class="size-5 text-slate-400" />
				</a>
			{/if}

			<section class="space-y-2">
				<div class="flex items-center justify-between gap-2">
					<h3 class="ui-section-title">Monate</h3>
					{#if !data.account.archived}
						<a href={resolve('/(app)/finanzen/konten/staende')} class="ui-link-tap text-sm">
							Stände eintragen
						</a>
					{/if}
				</div>
				{#if form && 'balanceError' in form && form.balanceError}
					<p role="alert" class="ui-alert-error">{form.balanceError}</p>
				{/if}
				{#if data.months.length === 0}
					<div class="ui-empty">
						<p class="font-medium">Noch keine Monatsstände</p>
					</div>
				{:else}
					<ul class="ui-list">
						{#each data.months as m (m.month)}
							<li>
								<a href={monthHref(m.month)} class="flex min-h-14 items-start gap-3 px-4 py-3">
									<span class="min-w-0 flex-1">
										<span class="block font-medium">{monthLabel(m.month)}</span>
										{#if m.cents === null}
											<span class="block text-sm text-slate-500 italic dark:text-slate-400">
												kein Stand{m.soll !== null ? ` · Soll ${formatEuro(m.soll)}` : ''}
											</span>
										{:else}
											{#if m.date && !isMonthEnd(m.date)}
												<span class="block text-sm text-slate-600 dark:text-slate-400">
													Stand vom {dateLabel(m.date)}
												</span>
											{/if}
											{#if m.contribution !== null}
												<span class="block text-sm text-slate-600 dark:text-slate-400">
													davon eingezahlt {formatEuro(m.contribution)}{m.valueChange !== null
														? ` · Wertänderung ${formatEuro(m.valueChange, { plus: true })}`
														: ''}
												</span>
											{/if}
											{#if m.deviation}
												<span class="block text-sm text-slate-600 dark:text-slate-400">
													{deviationText(m.deviation)}
												</span>
											{/if}
											{#if m.comment}
												<span class="block text-sm whitespace-pre-line">{m.comment}</span>
											{/if}
										{/if}
									</span>
									<span class="text-right tabular-nums">
										{#if m.cents !== null}
											<span class={['block font-semibold', tone(m.cents)]}>
												{formatEuro(m.cents)}
											</span>
											<span class="block text-sm text-slate-600 dark:text-slate-400">
												{m.change === null ? '–' : formatEuro(m.change, { plus: true })}
											</span>
										{:else}
											<span class="block text-slate-500 dark:text-slate-400">–</span>
										{/if}
									</span>
								</a>
							</li>
						{/each}
					</ul>
				{/if}
			</section>
		</div>
	</div>
</div>

<Toast message={toast?.message ?? null} undo={toast?.undo} />

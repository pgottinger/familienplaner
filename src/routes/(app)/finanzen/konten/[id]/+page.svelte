<!-- Kontoseite (Issue #114, US-10/US-11, Bild 6): Beschreibung, Stand gegen Soll, Verlauf
     als Diagramm und Monatsliste mit Lücken. Ein Tipp auf einen Monat öffnet ihn. -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Toast from '#lib/components/Toast.svelte';
	import SavingsChart from '#lib/components/finance/SavingsChart.svelte';
	import { live } from '#lib/live.svelte.ts';
	import { formatEuro } from '#lib/finance/money.ts';
	import { monthLabel, monthShort } from '#lib/finance/months.ts';
	import { deviationText, FORECAST_YEARS, formatMilliPct } from '#lib/finance/savings.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	live('finance');

	const monthHref = (month: string) =>
		resolve('/(app)/finanzen/konten/[id]/stand/[monat]', { id: data.account.id, monat: month });
	const planHref = $derived(
		resolve('/(app)/finanzen/konten/[id]/sparplan', { id: data.account.id })
	);

	const toast = $derived(
		form && 'deleted' in form && form.deleted
			? {
					message: `${form.deleted.label} gelöscht`,
					undo: { action: '?/restoreBalance', fields: { token: form.deleted.token } }
				}
			: form && 'restored' in form && form.restored
				? { message: 'Stand wiederhergestellt', undo: undefined }
				: null
	);
	const chartLabel = $derived(
		data.latest
			? `Verlauf ${data.account.name}: Stand ${monthShort(data.latest.month)} ${formatEuro(data.latest.cents)}` +
					(data.latest.soll !== null ? `, Soll ${formatEuro(data.latest.soll)}` : '') +
					(data.latest.deviation ? `, ${deviationText(data.latest.deviation)}` : '')
			: `Verlauf ${data.account.name}: nur Soll aus dem Sparplan`
	);
	const tone = (cents: number) => (cents < 0 ? 'text-red-700 dark:text-red-400' : '');
</script>

<svelte:head>
	<title>{data.account.name} · Finanzen · Familienplaner</title>
</svelte:head>

<div class="mx-auto max-w-xl space-y-4">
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

	{#if data.account.description}
		<p class="whitespace-pre-line text-slate-700 dark:text-slate-300">{data.account.description}</p>
	{/if}

	<section class="space-y-3 ui-card">
		{#if data.latest}
			<dl class="grid grid-cols-2 gap-3">
				<div>
					<dt class="text-sm text-slate-600 dark:text-slate-400">
						Stand {monthShort(data.latest.month)}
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
			<SavingsChart points={data.chart} label={chartLabel} />
			<p class="flex flex-wrap gap-x-4 text-sm text-slate-600 dark:text-slate-400">
				<span><span aria-hidden="true" class="text-teal-700 dark:text-teal-400">━</span> Ist</span>
				{#if data.hasSections}<span><span aria-hidden="true">┅</span> Soll</span>{/if}
			</p>
		{/if}
	</section>

	<a href={planHref} class="flex min-h-14 items-center gap-3 ui-card">
		<span class="min-w-0 flex-1">
			<span class="block font-medium">Sparplan</span>
			<span class="block text-sm text-slate-600 dark:text-slate-400">
				{#if data.plan}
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
			{#if data.target}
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
				<a href={resolve('/(app)/finanzen/konten/staende')} class="text-sm ui-link">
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
									<span class={['block font-semibold', tone(m.cents)]}>{formatEuro(m.cents)}</span>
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

<Toast message={toast?.message ?? null} undo={toast?.undo} />

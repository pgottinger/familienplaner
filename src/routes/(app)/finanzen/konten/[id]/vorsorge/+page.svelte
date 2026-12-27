<!-- Altersvorsorge eines Kontos (Issue #114, US-17, US-18, Bild 8): Vertrag mit Fördermodell
     und Kindern, je Beitragsjahr die Zulage aufgeschlüsselt nach den Stufen der Fassung,
     erhaltene Zulage und Differenz. Steuern rechnet die App nicht (E-14). -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Toast from '#lib/components/Toast.svelte';
	import { live } from '#lib/live.svelte.ts';
	import { formatEuro } from '#lib/finance/money.ts';
	import { monthShort } from '#lib/finance/months.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	live('finance');

	const sourceLabel = (source: 'plan' | 'savings') => (source === 'plan' ? 'Plan' : 'Sparplan');

	const c = $derived(data.contract);
	const yearHref = (year: number) =>
		resolve('/(app)/finanzen/konten/[id]/vorsorge/[jahr]', {
			id: data.account.id,
			jahr: String(year)
		});
	const date = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}`;
	const main = $derived(data.years.find((y) => y.year === data.currentYear) ?? data.years[0]);
	const others = $derived(data.years.filter((y) => y !== main));
	// Nach dem Löschen leitet die Action mit ?geloescht=<Schlüssel> hierher.
	const toast = $derived(
		form && 'restored' in form && form.restored
			? { message: 'Angaben wiederhergestellt.', undo: undefined }
			: data.deleted
				? {
						message: `${data.deleted.label} gelöscht`,
						undo: { action: '?/restoreYear', fields: { token: data.deleted.token } }
					}
				: null
	);
	type Year = (typeof data.years)[number];
	/** Status als Text (Bild 8: „Zulage erwartet 2028“). */
	const status = (y: Year) =>
		y.receivedCents !== null
			? `erhalten${y.receivedOn ? ` am ${date(y.receivedOn)}` : ''}`
			: y.expectedCents === null
				? 'keine Fassung für dieses Jahr'
				: y.stateCents !== null && !y.subsidy
					? 'staatliche Einzahlung'
					: `Zulage erwartet ${y.year + 1}`;
	const diffTone = (cents: number) =>
		cents < 0 ? 'text-red-700 dark:text-red-400' : 'text-teal-800 dark:text-teal-200';
</script>

<svelte:head>
	<title>Altersvorsorge · {data.account.name} · Finanzen · Familienplaner</title>
</svelte:head>

{#snippet yearCard(y: Year)}
	<section class="space-y-3 ui-card" aria-labelledby="year-{y.year}">
		<div class="flex flex-wrap items-baseline justify-between gap-2">
			<h3 id="year-{y.year}" class="text-lg font-semibold">Beitragsjahr {y.year}</h3>
			<span
				class="rounded-full bg-slate-100 px-2.5 py-0.5 text-sm text-slate-700 dark:bg-slate-800 dark:text-slate-300"
			>
				{status(y)}
			</span>
		</div>
		<dl
			class="divide-y divide-slate-100 tabular-nums dark:divide-slate-800 [&_dd]:shrink-0 [&_dd]:whitespace-nowrap"
		>
			<div class="flex items-baseline justify-between gap-3 py-2">
				<dt>
					Eigenbeitrag
					<span class="text-sm text-slate-600 dark:text-slate-400">
						{y.ownSource === 'manual'
							? '(von Hand)'
							: y.ownMonthlyCents
								? `(${sourceLabel(y.ownSource)}: ${formatEuro(y.ownMonthlyCents, { whole: y.ownMonthlyCents % 100 === 0 })}/Monat)`
								: `(${sourceLabel(y.ownSource)})`}
					</span>
				</dt>
				<dd>{formatEuro(y.ownCents)}</dd>
			</div>
			{#if y.subsidy}
				{#each y.subsidy.lines as l, i (i)}
					<div class="flex items-baseline justify-between gap-3 py-2">
						<dt>{l.label}</dt>
						<dd>{formatEuro(l.cents)}</dd>
					</div>
				{/each}
				{#if y.subsidy.minOwnCents !== null}
					<div class="flex items-baseline justify-between gap-3 py-2">
						<dt>Mindesteigenbeitrag {formatEuro(y.subsidy.minOwnCents)}</dt>
						<dd
							class={y.subsidy.minOwnReached
								? 'text-teal-800 dark:text-teal-200'
								: 'font-semibold text-red-700 dark:text-red-400'}
						>
							{y.subsidy.minOwnReached ? 'erreicht' : 'nicht erreicht'}
						</dd>
					</div>
				{/if}
			{/if}
			{#if y.stateCents !== null}
				<div class="flex items-baseline justify-between gap-3 py-2">
					<dt>Staatliche Einzahlung</dt>
					<dd>{formatEuro(y.stateCents)}</dd>
				</div>
			{/if}
			{#if y.expectedCents !== null}
				<div class="flex items-baseline justify-between gap-3 py-2 font-semibold">
					<dt>{y.subsidy ? 'Erwartete Zulage' : 'Erwartet'}</dt>
					<dd>{formatEuro(y.expectedCents)}</dd>
				</div>
			{/if}
			<div class="flex items-baseline justify-between gap-3 py-2">
				<dt>{y.subsidy ? 'Erhaltene Zulage' : 'Erhalten'}</dt>
				<dd>{y.receivedCents === null ? '–' : formatEuro(y.receivedCents)}</dd>
			</div>
			{#if y.differenceCents !== null && y.differenceCents !== 0}
				<div class="flex items-baseline justify-between gap-3 py-2">
					<dt>Differenz</dt>
					<dd class={['font-semibold', diffTone(y.differenceCents)]}>
						{formatEuro(y.differenceCents, { plus: true })}
					</dd>
				</div>
			{/if}
			{#if y.taxBenefitCents !== null}
				<div class="flex items-baseline justify-between gap-3 py-2">
					<dt>Steuervorteil laut Bescheid</dt>
					<dd>{formatEuro(y.taxBenefitCents)}</dd>
				</div>
			{/if}
		</dl>
		{#if y.subsidy?.hints.length}
			<ul class="space-y-1">
				{#each y.subsidy.hints as h, i (i)}
					<li class="ui-alert-warning">{h}</li>
				{/each}
			</ul>
		{/if}
		{#if y.rule?.invalid}
			<p class="ui-alert-error">Die Fassung ab {y.rule.fromYear} hat ungültige Werte.</p>
		{/if}
		{#if y.comment}<p class="text-sm whitespace-pre-line">{y.comment}</p>{/if}
		<div class="flex items-center justify-between gap-2">
			{#if y.rule}
				<p class="text-sm text-slate-600 dark:text-slate-400">
					Fassung ab {y.rule.fromYear}{y.rule.checkedOn
						? ` · geprüft am ${date(y.rule.checkedOn)}`
						: ''}
				</p>
			{:else}<span></span>{/if}
			{#if !data.account.archived}
				<a href={yearHref(y.year)} class="ui-btn-secondary py-2">
					<Icon name="pencil" class="size-4" />
					{y.hasEntry ? 'Bearbeiten' : 'Eintragen'}
				</a>
			{/if}
		</div>
	</section>
{/snippet}

<div class="max-w-xl space-y-4">
	<div>
		<BackLink href={resolve('/(app)/finanzen/konten/[id]', { id: data.account.id })}>
			{data.account.name}
		</BackLink>
		<h2 class="mt-1 text-2xl font-bold">Altersvorsorge</h2>
		<p class="text-sm text-slate-600 dark:text-slate-400">
			{[c.beneficiary, `seit ${c.fromYear}`].filter(Boolean).join(' · ')}
		</p>
	</div>

	<ul class="ui-list">
		<li>
			<a
				href={resolve('/(app)/finanzen/konten/[id]/vorsorge/vertrag', { id: data.account.id })}
				class="flex min-h-14 items-center gap-3 px-4 py-3"
			>
				<span class="min-w-0 flex-1">
					<span class="block font-medium">Fördermodell</span>
					<span class="block text-sm text-slate-600 dark:text-slate-400">
						{c.model?.name ?? 'fehlt'}
					</span>
				</span>
				<Icon name="chevronRight" class="size-5 text-slate-400" />
			</a>
		</li>
		{#if c.stateWindow}
			<li class="px-4 py-3">
				<span class="block font-medium">Staatliche Einzahlung</span>
				<span class="block text-sm text-slate-600 dark:text-slate-400">
					{monthShort(c.stateWindow.from)} bis {monthShort(c.stateWindow.to)}
				</span>
			</li>
		{/if}
		<li>
			<a
				href={resolve('/(app)/finanzen/konten/[id]/vorsorge/vertrag', { id: data.account.id })}
				class="flex min-h-14 items-center gap-3 px-4 py-3"
			>
				<span class="min-w-0 flex-1">
					<span class="block font-medium">Kinder mit Kinderzulage</span>
					<span class="block text-sm text-slate-600 dark:text-slate-400">
						{c.children.length
							? c.children
									.map(
										(k) => `${k.name} (${k.birthYear}${k.untilYear ? `, bis ${k.untilYear}` : ''})`
									)
									.join(', ')
							: 'keine'}
					</span>
				</span>
				<Icon name="chevronRight" class="size-5 text-slate-400" />
			</a>
		</li>
	</ul>

	{#if form && 'yearError' in form && form.yearError}
		<p role="alert" class="ui-alert-error">{form.yearError}</p>
	{/if}

	{#if main}{@render yearCard(main)}{/if}

	{#if others.length}
		<h3 class="ui-section-title">Weitere Jahre</h3>
		<ul class="ui-list">
			{#each others as y (y.year)}
				<li>
					<details class="group">
						<summary class="flex min-h-14 cursor-pointer items-center gap-3 px-4 py-3">
							<span class="min-w-0 flex-1">
								<span class="block font-medium">{y.year}</span>
								<span class="block text-sm text-slate-600 dark:text-slate-400">{status(y)}</span>
							</span>
							<span class="text-right tabular-nums">
								{#if y.expectedCents !== null}
									<span class="block font-semibold">{formatEuro(y.expectedCents)}</span>
								{/if}
								{#if y.differenceCents}
									<span class={['block text-sm', diffTone(y.differenceCents)]}>
										{formatEuro(y.differenceCents, { plus: true })}
									</span>
								{/if}
							</span>
							<Icon
								name="chevronRight"
								class="size-5 text-slate-400 transition-transform group-open:rotate-90"
							/>
						</summary>
						<div class="p-2">{@render yearCard(y)}</div>
					</details>
				</li>
			{/each}
		</ul>
	{/if}
</div>

<Toast message={toast?.message ?? null} undo={toast?.undo} />

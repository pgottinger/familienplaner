<!-- Sparplan eines Kontos (Issue #114, US-11): Abschnitte ab Monat. Ändert sich die Rate,
     kommt ein neuer Abschnitt dazu; frühere bleiben. Bei Depots darunter Einmalzahlungen. -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Toast from '#lib/components/Toast.svelte';
	import { live } from '#lib/live.svelte.ts';
	import { formatEuro } from '#lib/finance/money.ts';
	import { monthLabel, monthShort } from '#lib/finance/months.ts';
	import { formatMilliPct } from '#lib/finance/savings.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	live('finance');

	// Nach dem Löschen leitet die Action mit ?geloescht=<Schlüssel> hierher.
	const toast = $derived(
		form && 'restored' in form && form.restored
			? { message: `${form.restored} wiederhergestellt.`, undo: undefined }
			: data.deleted
				? {
						message: `${data.deleted.label} gelöscht`,
						undo: { action: '?/restoreSection', fields: { token: data.deleted.token } }
					}
				: data.deletedDeposit
					? {
							message: `${data.deletedDeposit.label} gelöscht`,
							undo: { action: '?/restoreDeposit', fields: { token: data.deletedDeposit.token } }
						}
					: null
	);
</script>

<svelte:head>
	<title>Sparplan · {data.account.name} · Finanzen · Familienplaner</title>
</svelte:head>

<div class="max-w-xl space-y-4">
	<div class="flex items-start justify-between gap-2">
		<div>
			<BackLink href={resolve('/(app)/finanzen/konten/[id]', { id: data.account.id })}>
				{data.account.name}
			</BackLink>
			<h2 class="mt-1 text-2xl font-bold">Sparplan</h2>
		</div>
		<a
			href={resolve('/(app)/finanzen/konten/[id]/sparplan/neu', { id: data.account.id })}
			class="mt-6 ui-btn-primary py-2"
		>
			<Icon name="plus" class="size-5" /> Abschnitt
		</a>
	</div>

	{#if form && 'sectionError' in form && form.sectionError}
		<p role="alert" class="ui-alert-error">{form.sectionError}</p>
	{/if}

	{#if data.vl}
		<p class="ui-hint">
			Vermögenswirksame Leistungen: Die Raten enden von selbst mit {monthShort(data.vl.lastRate)},
			auszahlbar ab {monthShort(data.vl.availableFrom)}.
		</p>
	{/if}

	{#if data.sections.length === 0}
		<div class="ui-empty">
			<p class="font-medium">Noch kein Sparplan</p>
			<p class="mt-1">Mit dem ersten Abschnitt legt ihr Startstand und Rate fest.</p>
		</div>
	{:else}
		<ul class="ui-list">
			{#each data.sections as s (s.id)}
				<li>
					<a
						href={resolve('/(app)/finanzen/konten/[id]/sparplan/[abschnitt]', {
							id: data.account.id,
							abschnitt: s.id
						})}
						class="flex min-h-14 items-center gap-3 px-4 py-3"
					>
						<span class="min-w-0 flex-1">
							<span class="block font-medium">ab {monthShort(s.fromMonth)}</span>
							<span class="block text-sm text-slate-600 dark:text-slate-400">
								{data.vl && s.fromMonth >= data.vl.restFrom
									? 'Ruhezeit, ohne Rate'
									: `${formatEuro(s.rateCents)} ${s.rhythm}`}{s.returnMilliPct
									? ` · ${formatMilliPct(s.returnMilliPct)} p. a.`
									: ''}{s.startCents !== null ? ` · Start ${formatEuro(s.startCents)}` : ''}
							</span>
							{#if s.targetCents !== null}
								<span class="block text-sm text-slate-600 dark:text-slate-400">
									Ziel {formatEuro(s.targetCents)}{s.targetMonth
										? ` bis ${monthShort(s.targetMonth)}`
										: ''}
								</span>
							{:else if s.targetMonth}
								<span class="block text-sm text-slate-600 dark:text-slate-400">
									Zielmonat {monthShort(s.targetMonth)}
								</span>
							{/if}
						</span>
						<Icon name="chevronRight" class="size-5 text-slate-400" />
					</a>
				</li>
			{/each}
		</ul>
	{/if}

	{#if data.account.depot || data.deposits.length}
		<section class="space-y-2" aria-labelledby="einmal-titel">
			<div class="flex items-center justify-between gap-2">
				<h3 id="einmal-titel" class="ui-section-title">Einmalzahlungen</h3>
				{#if data.account.depot}
					<a
						href={resolve('/(app)/finanzen/konten/[id]/sparplan/einmalzahlung/neu', {
							id: data.account.id
						})}
						class="ui-btn-secondary py-2"
					>
						<Icon name="plus" class="size-5" /> Einmalzahlung
					</a>
				{/if}
			</div>
			{#if data.deposits.length === 0}
				<div class="ui-empty">
					<p class="font-medium">Keine Einmalzahlungen</p>
				</div>
			{:else}
				<ul class="ui-list">
					{#each data.deposits as d (d.id)}
						<li>
							<a
								href={resolve('/(app)/finanzen/konten/[id]/sparplan/einmalzahlung/[zid]', {
									id: data.account.id,
									zid: d.id
								})}
								class="flex min-h-14 items-center gap-3 px-4 py-3"
							>
								<span class="min-w-0 flex-1">
									<span class="block font-medium">
										{d.repeat
											? `${d.repeat} ab ${monthShort(d.month)}`
											: monthLabel(d.month)}{d.toMonth ? ` bis ${monthShort(d.toMonth)}` : ''}
									</span>
									{#if d.comment}
										<span class="block text-sm break-words text-slate-600 dark:text-slate-400">
											{d.comment}
										</span>
									{/if}
									{#if d.beforePlan}
										<span class="block text-sm text-amber-700 dark:text-amber-300">
											vor dem Beginn des Sparplans, zählt nicht mit
										</span>
									{/if}
								</span>
								<span class="font-semibold tabular-nums">{formatEuro(d.amountCents)}</span>
								<Icon name="chevronRight" class="size-5 text-slate-400" />
							</a>
						</li>
					{/each}
				</ul>
			{/if}
		</section>
	{/if}
</div>

<Toast message={toast?.message ?? null} undo={toast?.undo} />

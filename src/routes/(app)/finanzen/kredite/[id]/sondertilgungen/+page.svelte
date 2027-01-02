<!-- Sondertilgungen eines Kredits (Issue #114, US-14): Liste, Summe je Jahr mit Markierung über
     dem Sondertilgungsrecht, Abgleich mit dem Plan (E-20). Löschen mit „Rückgängig“. -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Toast from '#lib/components/Toast.svelte';
	import { live } from '#lib/live.svelte.ts';
	import { formatEuro } from '#lib/finance/money.ts';
	import { monthLabel } from '#lib/finance/months.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	live('finance');

	// Nach dem Löschen leitet die Bearbeiten-Seite mit ?geloescht=<Schlüssel> hierher.
	const toast = $derived(
		form && 'restored' in form && form.restored
			? { message: 'Sondertilgung wiederhergestellt.', undo: undefined }
			: data.deleted
				? {
						// Kurz, damit es auf 375 px ganz passt; den genauen Eintrag nennt das Protokoll.
						message: 'Sondertilgung gelöscht',
						undo: { action: '?/restore', fields: { token: data.deleted.token } }
					}
				: null
	);
</script>

<svelte:head>
	<title>Sondertilgungen · {data.loan.name} · Finanzen · Familienplaner</title>
</svelte:head>

<div class="max-w-xl space-y-4">
	<div>
		<BackLink href={resolve('/(app)/finanzen/kredite/[id]', { id: data.loan.id })}>
			{data.loan.name}
		</BackLink>
		<!-- Passt beides nicht nebeneinander, rutscht der Knopf unter die Überschrift. -->
		<div class="mt-1 flex flex-wrap items-center justify-between gap-2">
			<h2 class="text-2xl font-bold">Sondertilgungen</h2>
			<a
				href={resolve('/(app)/finanzen/kredite/[id]/sondertilgungen/neu', { id: data.loan.id })}
				class="ui-btn-primary py-2"
			>
				<Icon name="plus" class="size-5" /> Sondertilgung
			</a>
		</div>
	</div>

	{#if form && 'partError' in form && form.partError}
		<p role="alert" class="ui-alert-error">{form.partError}</p>
	{/if}
	{#if data.planLine?.differs}
		<p class="ui-alert-warning">
			Plan und Kredit weichen ab: im Plan {formatEuro(data.planLine.planCents)}, laut Kredit
			{formatEuro(data.planLine.loanCents)}
			{data.planLine.averaged ? 'im Monatsschnitt' : `im ${monthLabel(data.month)}`} ({data.planLine.items.join(
				', '
			)}).
		</p>
	{/if}

	{#if data.specials.length === 0}
		<div class="ui-empty">
			<p class="font-medium">Noch keine Sondertilgungen</p>
			<p class="mt-1">Regelmäßig jeden Monat oder jährlich, oder einmalig.</p>
		</div>
	{:else}
		<ul class="ui-list">
			{#each data.specials as s (s.id)}
				<li>
					<a
						href={resolve('/(app)/finanzen/kredite/[id]/sondertilgungen/[sid]', {
							id: data.loan.id,
							sid: s.id
						})}
						class="flex min-h-14 items-center gap-3 px-4 py-3"
					>
						<span class="min-w-0 flex-1">
							<span class="block font-medium">{s.label}</span>
							{#if s.comment}
								<span class="block text-sm text-slate-600 dark:text-slate-400">{s.comment}</span>
							{/if}
						</span>
						<span class="font-semibold tabular-nums">{formatEuro(s.cents)}</span>
						<Icon name="chevronRight" class="size-5 text-slate-400" />
					</a>
				</li>
			{/each}
		</ul>
	{/if}

	{#if data.regularYear || data.years.length}
		<section class="space-y-2">
			<h3 class="ui-section-title">
				Je Jahr{data.limit ? ` · Recht ${data.limit.label} = ${formatEuro(data.limit.cents)}` : ''}
			</h3>
			{#if data.regularYear}
				<ul class="ui-list">
					<li class="flex min-h-12 items-center gap-3 px-4 py-2">
						<span class="flex-1 font-medium tabular-nums">
							{data.regularYear.from}–{data.regularYear.to} je Jahr
						</span>
						<span class="tabular-nums">{formatEuro(data.regularYear.cents)}</span>
					</li>
				</ul>
			{/if}
			{#if data.years.length}
				{#if data.regularYear}<h4 class="pt-2 ui-section-title">Abweichend</h4>{/if}
				<ul class="ui-list">
					{#each data.years as y (y.year)}
						<li class="flex min-h-12 items-center gap-3 px-4 py-2">
							<span class="flex-1 font-medium tabular-nums">{y.year}</span>
							{#if y.overLimit}
								<span
									class="rounded bg-amber-100 px-1.5 text-xs font-semibold text-amber-800 dark:bg-amber-950 dark:text-amber-300"
								>
									über dem Sondertilgungsrecht
								</span>
							{/if}
							<span class="tabular-nums">{formatEuro(y.special)}</span>
						</li>
					{/each}
				</ul>
			{/if}
		</section>
	{/if}
</div>

<Toast message={toast?.message ?? null} undo={toast?.undo} />

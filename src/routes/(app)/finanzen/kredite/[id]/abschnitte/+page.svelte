<!-- Anschlussfinanzierung (Issue #114, US-15): Der Kredit gilt ab der ersten Rate, jeder
     Abschnitt ab seinem Monat mit neuem Sollzins und neuer Rate. Löschen mit „Rückgängig“. -->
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

	// Nach dem Löschen leitet die Bearbeiten-Seite mit ?geloescht=<Schlüssel> hierher.
	const toast = $derived(
		form && 'restored' in form && form.restored
			? { message: 'Abschnitt wiederhergestellt.', undo: undefined }
			: data.deleted
				? {
						// Kurz, damit es auf 375 px ganz passt; den genauen Eintrag nennt das Protokoll.
						message: 'Abschnitt gelöscht',
						undo: { action: '?/restore', fields: { token: data.deleted.token } }
					}
				: null
	);
</script>

<svelte:head>
	<title>Anschlussfinanzierung · {data.loan.name} · Finanzen · Familienplaner</title>
</svelte:head>

<div class="max-w-xl space-y-4">
	<div>
		<BackLink href={resolve('/(app)/finanzen/kredite/[id]', { id: data.loan.id })}>
			{data.loan.name}
		</BackLink>
		<!-- Passt beides nicht nebeneinander, rutscht der Knopf unter die Überschrift. -->
		<div class="mt-1 flex flex-wrap items-center justify-between gap-2">
			<h2 class="text-2xl font-bold">Anschlussfinanzierung</h2>
			<a
				href={resolve('/(app)/finanzen/kredite/[id]/abschnitte/neu', { id: data.loan.id })}
				class="ui-btn-primary py-2"
			>
				<Icon name="plus" class="size-5" /> Abschnitt
			</a>
		</div>
	</div>

	{#if form && 'partError' in form && form.partError}
		<p role="alert" class="ui-alert-error">{form.partError}</p>
	{/if}

	<ul class="ui-list">
		<li class="flex min-h-14 items-center gap-3 px-4 py-3">
			<span class="min-w-0 flex-1">
				<span class="block font-medium">ab {monthShort(data.loan.firstPaymentMonth)}</span>
				<span class="block text-sm text-slate-600 dark:text-slate-400">
					laut Vertrag{data.loan.fixedUntilMonth
						? ` · Zinsbindung bis ${monthShort(data.loan.fixedUntilMonth)}`
						: ''}
				</span>
			</span>
			<span class="text-right tabular-nums">
				<span class="block font-semibold">{formatEuro(data.loan.paymentCents)}</span>
				<span class="block text-sm text-slate-600 dark:text-slate-400">{data.loan.rate}</span>
			</span>
		</li>
		{#each data.periods as p (p.id)}
			<li>
				<a
					href={resolve('/(app)/finanzen/kredite/[id]/abschnitte/[pid]', {
						id: data.loan.id,
						pid: p.id
					})}
					class="flex min-h-14 items-center gap-3 px-4 py-3"
				>
					<span class="min-w-0 flex-1 font-medium">ab {monthShort(p.fromMonth)}</span>
					<span class="text-right tabular-nums">
						<span class="block font-semibold">{formatEuro(p.paymentCents)}</span>
						<span class="block text-sm text-slate-600 dark:text-slate-400">{p.rate}</span>
					</span>
					<Icon name="chevronRight" class="size-5 text-slate-400" />
				</a>
			</li>
		{/each}
	</ul>
</div>

<Toast message={toast?.message ?? null} undo={toast?.undo} />

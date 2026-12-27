<!-- Restschuld laut Bank (Issue #114, US-15): neueste zuerst, daneben die berechnete Restschuld
     am selben Tag und die Abweichung. Löschen mit „Rückgängig“. -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Toast from '#lib/components/Toast.svelte';
	import { live } from '#lib/live.svelte.ts';
	import { formatEuro } from '#lib/finance/money.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	live('finance');

	const dateLabel = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}`;
	// Nach dem Löschen leitet die Bearbeiten-Seite mit ?geloescht=<Schlüssel> hierher.
	const toast = $derived(
		form && 'restored' in form && form.restored
			? { message: 'Restschuld wiederhergestellt.', undo: undefined }
			: data.deleted
				? {
						// Kurz, damit es auf 375 px ganz passt; den genauen Eintrag nennt das Protokoll.
						message: 'Restschuld gelöscht',
						undo: { action: '?/restore', fields: { token: data.deleted.token } }
					}
				: null
	);
</script>

<svelte:head>
	<title>Restschuld laut Bank · {data.loan.name} · Finanzen · Familienplaner</title>
</svelte:head>

<div class="max-w-xl space-y-4">
	<div>
		<BackLink href={resolve('/(app)/finanzen/kredite/[id]', { id: data.loan.id })}>
			{data.loan.name}
		</BackLink>
		<!-- Passt beides nicht nebeneinander, rutscht der Knopf unter die Überschrift. -->
		<div class="mt-1 flex flex-wrap items-center justify-between gap-2">
			<h2 class="text-2xl font-bold">Restschuld laut Bank</h2>
			<a
				href={resolve('/(app)/finanzen/kredite/[id]/bank/neu', { id: data.loan.id })}
				class="ui-btn-primary py-2"
			>
				<Icon name="plus" class="size-5" /> Restschuld
			</a>
		</div>
	</div>

	{#if form && 'partError' in form && form.partError}
		<p role="alert" class="ui-alert-error">{form.partError}</p>
	{/if}

	{#if data.actuals.length === 0}
		<div class="ui-empty">
			<p class="font-medium">Noch kein Abgleich mit der Bank</p>
			<p class="mt-1">Die Restschuld vom Kontoauszug eintragen, z. B. zum Jahresende.</p>
		</div>
	{:else}
		<ul class="ui-list">
			{#each data.actuals as a (a.id)}
				<li>
					<a
						href={resolve('/(app)/finanzen/kredite/[id]/bank/[aid]', {
							id: data.loan.id,
							aid: a.id
						})}
						class="flex min-h-14 items-start gap-3 px-4 py-3"
					>
						<span class="min-w-0 flex-1">
							<span class="block font-medium">{dateLabel(a.date)}</span>
							{#if a.plan !== null}
								<span class="block text-sm text-slate-600 dark:text-slate-400">
									berechnet <span class="whitespace-nowrap">{formatEuro(a.plan)}</span>
								</span>
							{/if}
							{#if a.comment}
								<span class="block text-sm">{a.comment}</span>
							{/if}
						</span>
						<span class="text-right tabular-nums">
							<span class="block font-semibold">{formatEuro(a.residual)}</span>
							{#if a.deviation !== null}
								<span
									class={[
										'block text-sm',
										a.deviation === 0
											? 'text-teal-800 dark:text-teal-200'
											: 'text-amber-800 dark:text-amber-300'
									]}
								>
									{a.deviation === 0
										? 'Abweichung ±0,00 €'
										: `Abweichung ${formatEuro(a.deviation, { plus: true })}`}
								</span>
							{/if}
						</span>
						<Icon name="chevronRight" class="mt-1 size-5 text-slate-400" />
					</a>
				</li>
			{/each}
		</ul>
	{/if}
</div>

<Toast message={toast?.message ?? null} undo={toast?.undo} />

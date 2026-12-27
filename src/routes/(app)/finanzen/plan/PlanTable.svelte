<!--
	Plan als Tabelle mit Konten als Spalten (Issue #184): Kategorien zugeklappt mit Summe je
	Konto, nur Konten mit Buchung, leere Zellen leer. `?alle` zeigt alle Konten, `?auf` klappt
	alles auf (beides Links, geht ohne JavaScript); einzelne Kategorien per Tipp.
-->
<script lang="ts">
	import { resolve } from '$app/paths';
	import Icon from '#lib/components/Icon.svelte';
	import ItemKindBadge from '#lib/components/finance/ItemKindBadge.svelte';
	import ItemKindLegend from '#lib/components/finance/ItemKindLegend.svelte';
	import { formatEuro } from '#lib/finance/money.ts';
	import { usedAccounts } from '#lib/finance/plan-list.ts';
	import EndedActions from './EndedActions.svelte';
	import type { PageData } from './$types';

	interface Props {
		plan: NonNullable<PageData['plan']>;
		allAccounts: boolean;
		allOpen: boolean;
		/** Adresse der Tabelle mit diesen beiden Schaltern. */
		tableHref: (allAccounts: boolean, allOpen: boolean) => string;
		/** Seite eines Postens, mit Ansicht und Filter für den Rückweg. */
		itemHref: (id: string) => string;
		successorHref: (id: string) => string;
		action: (name: string) => string;
	}

	let {
		plan: p,
		allAccounts,
		allOpen,
		tableHref,
		itemHref,
		successorHref,
		action
	}: Props = $props();

	const used = $derived(usedAccounts(p.columns, p.totals));
	const cols = $derived(allAccounts ? p.columns : used);
	const unused = $derived(p.columns.length - used.length);
	const multi = $derived(p.mains.length > 1);

	/** Per Tipp umgeschaltete Kategorien, gegenüber dem Stand aus der Adresse. */
	let toggled = $state<string[]>([]);
	const isOpen = (id: string) => toggled.includes(id) !== allOpen;
	function toggle(id: string) {
		toggled = toggled.includes(id) ? toggled.filter((x) => x !== id) : [...toggled, id];
	}

	const amount = (cents: number) => formatEuro(cents, { symbol: false });
	/** Summe einer Zeile über die Hauptkonten (Spalte „Hauptkonten“). */
	const joint = (values: Record<string, number | undefined>) =>
		p.mains.reduce((s, m) => s + (values[m.id] ?? 0), 0);
	const net = $derived(Object.fromEntries(p.columns.map((a) => [a.id, p.totals[a.id]?.net ?? 0])));
	const STICKY = 'sticky left-0 text-left';
</script>

{#snippet cells(values: Record<string, number | undefined>, cls: string)}
	{#if multi}
		{@const v = joint(values)}
		<td class={['px-4 text-right', cls]}>{v ? amount(v) : ''}</td>
	{/if}
	{#each cols as a (a.id)}
		{@const v = values[a.id]}
		<td class={['px-4 text-right', cls]}>{v ? amount(v) : ''}</td>
	{/each}
{/snippet}

<!-- eslint-disable svelte/no-navigation-without-resolve -- Pfade aus resolve(), nur Query ergänzt -->
<div class="flex flex-wrap items-center gap-x-4 text-sm text-slate-600 dark:text-slate-400">
	{#if unused}
		<span>
			{unused === 1 ? '1 Konto' : `${unused} Konten`} ohne Buchung
			{allAccounts ? 'eingeblendet' : 'ausgeblendet'}
		</span>
		<a class="min-h-11 content-center ui-link" href={tableHref(!allAccounts, allOpen)}>
			{allAccounts ? 'Ausblenden' : 'Alle zeigen'}
		</a>
	{/if}
	<a
		class="min-h-11 content-center ui-link"
		href={tableHref(allAccounts, !allOpen)}
		onclick={() => (toggled = [])}
	>
		{allOpen ? 'Alle zuklappen' : 'Alle aufklappen'}
	</a>
	{#if p.blocks.length}<ItemKindLegend />{/if}
</div>

<div
	class="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900"
>
	<table class="w-full min-w-max tabular-nums">
		<caption class="sr-only">
			Plan {p.version.name}, Beträge je Monat in Euro, Konten als Spalten
		</caption>
		<thead>
			<tr
				class="border-b border-slate-200 text-sm text-slate-600 dark:border-slate-800 dark:text-slate-400"
			>
				<th scope="col" class={[STICKY, 'bg-white px-4 py-3 font-medium dark:bg-slate-900']}>
					Monat, in Euro
				</th>
				{#if multi}<th scope="col" class="px-4 py-3 text-right font-medium">Hauptkonten</th>{/if}
				{#each cols as a (a.id)}
					<th scope="col" class="px-4 py-3 text-right font-medium">{a.name}</th>
				{/each}
			</tr>
		</thead>
		{#each p.blocks as b (b.id)}
			{@const open = isOpen(b.id)}
			<tbody class="border-b border-slate-200 dark:border-slate-800">
				<tr>
					<th scope="rowgroup" class={[STICKY, 'bg-white pr-4 pl-2 dark:bg-slate-900']}>
						<button
							type="button"
							class="flex min-h-11 w-full items-center gap-2 text-left font-semibold"
							aria-expanded={open}
							onclick={() => toggle(b.id)}
						>
							<Icon
								name="chevronRight"
								class={`size-4 text-slate-400 transition-transform ${open ? 'rotate-90' : ''}`}
							/>
							{b.name}
							<span class="text-sm font-normal text-slate-600 dark:text-slate-400">
								{b.rows.length}
							</span>
						</button>
					</th>
					{@render cells(b.perAccount, 'py-2.5 font-semibold')}
				</tr>
				{#if open}
					{#each b.rows as r (r.id)}
						<tr class={['bg-slate-50 dark:bg-slate-950/40', !r.active && 'text-slate-500']}>
							<th
								scope="row"
								class={[STICKY, 'bg-slate-50 py-1.5 pr-4 pl-8 font-normal dark:bg-slate-950']}
							>
								<ItemKindBadge kind={r.kind} class="mr-1 align-middle" />
								<a href={itemHref(r.id)} class="hover:underline">{r.name}</a>
								{#if r.loan}<a
										href={resolve('/(app)/finanzen/kredite/[id]', { id: r.loan.id })}
										class="ml-1 ui-link"
										aria-label="Kredit {r.loan.name}"
										title="Kredit {r.loan.name}"
									>
										↗
									</a>{/if}
								{#if r.yearCents !== null}<span
										class="ml-1 text-sm text-slate-600 dark:text-slate-400"
									>
										{amount(r.yearCents)} im Jahr
									</span>{/if}
								{#if r.endUncertain}<span
										class="ml-1 rounded bg-amber-100 px-1 text-xs text-amber-800 dark:bg-amber-950 dark:text-amber-300"
									>
										Ende unsicher
									</span>{/if}
								{#if !r.active}<span class="ml-1 text-xs">nicht gültig</span>{/if}
								{#if r.ended}<span class="ml-1 inline-block align-middle">
										<EndedActions item={r} until={p.version.extendTo} {action} {successorHref} />
									</span>{/if}
							</th>
							{@render cells(r.monthly, 'py-1.5')}
						</tr>
					{/each}
				{/if}
			</tbody>
		{/each}
		<tfoot>
			<tr class="bg-teal-50 font-semibold dark:bg-teal-950">
				<th scope="row" class={[STICKY, 'bg-teal-50 px-4 py-3 dark:bg-teal-950']}>Bleibt übrig</th>
				{#if multi}
					{@const v = joint(net)}
					<td class={['px-4 py-3 text-right', v < 0 && 'text-red-700 dark:text-red-400']}>
						{amount(v)}
					</td>
				{/if}
				{#each cols as a (a.id)}
					<td class={['px-4 py-3 text-right', net[a.id] < 0 && 'text-red-700 dark:text-red-400']}>
						{amount(net[a.id])}
					</td>
				{/each}
			</tr>
		</tfoot>
	</table>
</div>

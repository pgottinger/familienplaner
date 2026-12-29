<!--
	Geldfluss der Version (Issue #216): Konten als Knoten, Posten als Kanten. Ohne gewähltes
	Konto alle Konten mit den Ausgaben je Kategorie, mit `?konto=` jeder Posten eines Kontos.
	Breit von links nach rechts (gerechnet in `flow-layout.ts`), schmal von oben nach unten.
	Welche Darstellung gilt, entscheidet CSS nach der Breite, damit es ohne JavaScript geht.
-->
<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import ItemKindLegend from '#lib/components/finance/ItemKindLegend.svelte';
	import { accountFlows, flowGraph, flowSections } from '#lib/finance/flow-graph.ts';
	import { layoutAccount, layoutFlow } from '#lib/finance/flow-layout.ts';
	import type { PageData } from './$types';
	import FlowAccountTree from './FlowAccountTree.svelte';
	import FlowAccountWide from './FlowAccountWide.svelte';
	import FlowTree from './FlowTree.svelte';
	import FlowWide from './FlowWide.svelte';

	interface Props {
		plan: NonNullable<PageData['plan']>;
		accountId: string | null;
		accountHref: (id: string | null) => string;
		itemHref: (id: string) => string;
	}

	let { plan: p, accountId, accountHref, itemHref }: Props = $props();

	/** Breite der Karte innen; vor dem ersten Messen (Server) ein üblicher Desktop. */
	let measured = $state(0);
	const width = $derived(measured || 1160);
	const graph = $derived(flowGraph(p.blocks, p.columns));
	const empty = $derived(
		!graph.incomes.length && !graph.expenses.length && !graph.transfers.length
	);
	const account = $derived(p.columns.find((a) => a.id === accountId) ?? null);
	const flows = $derived(account && accountFlows(p.blocks, account.id));
	const nameOf = (id: string) => p.columns.find((a) => a.id === id)?.name ?? '';
	const netOf = (id: string) => p.totals[id]?.net ?? 0;
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- Pfade aus resolve(), nur Query ergänzt -->
{#if empty}
	<div class="ui-empty">
		<p class="font-medium">Noch kein Geldfluss</p>
		<p class="mt-1">In dieser Version gibt es noch keine gültigen Posten.</p>
	</div>
{:else}
	<section class="overflow-hidden ui-card px-0" aria-labelledby="geldfluss-titel">
		<div class="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 sm:px-5">
			<h3 id="geldfluss-titel" class="font-semibold">
				{account ? `Geldfluss ${account.name}` : 'Geldfluss im Monat'}
			</h3>
			{#if account}
				<a
					href={accountHref(null)}
					data-sveltekit-reset="false"
					class="ui-chip min-h-11 ui-chip-on"
				>
					Nur {account.name}
					<Icon name="x" class="size-4" label="Filter aufheben" />
				</a>
			{/if}
			<div class="flex flex-wrap items-center gap-x-4 gap-y-1 sm:ml-auto">
				<ItemKindLegend />
				<span class="text-sm text-slate-600 dark:text-slate-400">Dicke = Betrag</span>
			</div>
		</div>
		<div class="@container mt-2" bind:clientWidth={measured}>
			<div class="hidden overflow-x-auto @min-[62rem]:block">
				{#if account && flows}
					<FlowAccountWide
						layout={layoutAccount(flows, width)}
						{flows}
						{account}
						net={netOf(account.id)}
						accounts={p.columns}
						{nameOf}
						{accountHref}
						{itemHref}
					/>
				{:else}
					<FlowWide layout={layoutFlow(graph, width)} {nameOf} {netOf} {accountHref} {itemHref} />
				{/if}
			</div>
			<div class="max-w-2xl px-4 @min-[62rem]:hidden">
				{#if account && flows}
					<FlowAccountTree
						{flows}
						{account}
						net={netOf(account.id)}
						{nameOf}
						{accountHref}
						{itemHref}
					/>
				{:else}
					<FlowTree
						{graph}
						sections={flowSections(graph)}
						{nameOf}
						{netOf}
						{accountHref}
						{itemHref}
					/>
				{/if}
			</div>
		</div>
	</section>
{/if}

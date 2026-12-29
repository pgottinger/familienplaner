<!-- Geldfluss aller Konten von links nach rechts: Einnahmen, Hauptkonten, weitere Konten, Ausgaben. -->
<script lang="ts">
	import { dayText } from '#lib/finance/booking-day.ts';
	import { itemCount } from '#lib/finance/flow-graph.ts';
	import { boxStyle, type FlowLayout } from '#lib/finance/flow-layout.ts';
	import { formatEuro } from '#lib/finance/money.ts';
	import FlowEdges from './FlowEdges.svelte';
	import FlowLine from './FlowLine.svelte';
	import FlowNode from './FlowNode.svelte';

	interface Props {
		layout: FlowLayout;
		nameOf: (id: string) => string;
		netOf: (id: string) => number;
		accountHref: (id: string | null) => string;
		itemHref: (id: string) => string;
	}

	let { layout: l, nameOf, netOf, accountHref, itemHref }: Props = $props();
	const mains = $derived(l.accounts.filter((a) => a.isMain).length);
	const heads = $derived(
		[
			{ x: l.columns.incomes, label: 'Einnahmen', show: l.incomes.length > 0 },
			{ x: l.columns.mains, label: mains > 1 ? 'Hauptkonten' : 'Hauptkonto', show: mains > 0 },
			{ x: l.columns.accounts, label: 'Weitere Konten', show: l.accounts.length > mains },
			{ x: l.columns.expenses, label: 'Ausgaben', show: l.expenses.length > 0 }
		].filter((h) => h.show)
	);
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- Pfade aus resolve(), nur Query ergänzt -->
<div class="relative" style="width: {l.width}px; height: {l.height}px">
	<FlowEdges edges={l.edges} width={l.width} height={l.height} />
	{#each heads as h (h.label)}
		<p class="absolute top-3 ui-section-title text-xs" style="left: {h.x}px">{h.label}</p>
	{/each}
	{#each l.incomes as e (e.id)}
		<FlowLine
			kind="income"
			name={e.name}
			cents={e.cents}
			sub={dayText(e.bookingDay)}
			context="auf {nameOf(e.accountId)}"
			href={itemHref(e.id)}
			style={boxStyle(e.box)}
			class="absolute"
		/>
	{/each}
	{#each l.accounts as a (a.id)}
		<FlowNode
			account={a}
			net={netOf(a.id)}
			href={accountHref(a.id)}
			style={boxStyle(a.box)}
			class="absolute"
		/>
	{/each}
	{#each l.transfers as t (`${t.from}-${t.to}`)}
		<a
			href={accountHref(t.to)}
			title="{nameOf(t.from)} → {nameOf(t.to)}"
			class="absolute -translate-1/2 rounded-full border border-sky-300 bg-white px-2 text-[0.8125rem] leading-6 whitespace-nowrap text-sky-800 tabular-nums hover:bg-sky-50 focus-visible:outline-2 focus-visible:outline-teal-600 dark:border-sky-800 dark:bg-slate-900 dark:text-sky-300 dark:hover:bg-sky-950"
			style="left: {t.x}px; top: {t.y}px"
		>
			<span class="sr-only">Umbuchung {nameOf(t.from)} an {nameOf(t.to)}:</span>
			<span class="font-semibold">{formatEuro(t.cents, { symbol: false })}</span>
			{#if t.count > 1}
				<span class="text-xs text-slate-600 dark:text-slate-400">· {itemCount(t.count)}</span>
			{/if}
		</a>
	{/each}
	{#each l.expenses as e (`${e.accountId}-${e.categoryId}`)}
		<FlowLine
			kind="expense"
			name={e.name}
			cents={e.cents}
			note={itemCount(e.count)}
			context="von {nameOf(e.accountId)}"
			href={accountHref(e.accountId)}
			style={boxStyle(e.box)}
			class="absolute"
		/>
	{/each}
</div>

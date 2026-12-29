<!-- Geldfluss eines Kontos, breit: woher das Geld kommt, das Konto, jeder Abgang einzeln. -->
<script lang="ts">
	import { dayText } from '#lib/finance/booking-day.ts';
	import { groupAmount, itemSub, type AccountFlows } from '#lib/finance/flow-graph.ts';
	import { boxStyle, type AccountLayout } from '#lib/finance/flow-layout.ts';
	import { formatEuro } from '#lib/finance/money.ts';
	import FlowAccountCard from './FlowAccountCard.svelte';
	import FlowEdges from './FlowEdges.svelte';
	import FlowLine from './FlowLine.svelte';
	import FlowNode from './FlowNode.svelte';

	interface Account {
		id: string;
		name: string;
		description: string;
		bank: string;
		isMain: boolean;
	}
	interface Props {
		layout: AccountLayout;
		flows: AccountFlows;
		account: Account;
		accounts: Account[];
		net: number;
		nameOf: (id: string) => string;
		accountHref: (id: string | null) => string;
		itemHref: (id: string) => string;
	}

	let { layout: l, flows, account, accounts, net, nameOf, accountHref, itemHref }: Props = $props();
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- Pfade aus resolve(), nur Query ergänzt -->
<div class="relative" style="width: {l.width}px; height: {l.height}px">
	<FlowEdges edges={l.edges} width={l.width} height={l.height} />
	{#if l.incomes.length || l.sources.length}
		<p class="absolute top-3 ui-section-title text-xs" style="left: {l.columns.from}px">Woher</p>
	{/if}
	<p class="absolute top-3 ui-section-title text-xs" style="left: {l.columns.account}px">Konto</p>
	{#if l.groups.length}
		<p class="absolute top-3 ui-section-title text-xs" style="left: {l.columns.to}px">Wohin</p>
	{/if}
	{#each l.incomes as e (e.id)}
		<FlowLine
			kind="income"
			name={e.name}
			cents={e.cents}
			sub={dayText(e.bookingDay)}
			href={itemHref(e.id)}
			style={boxStyle(e.box)}
			class="absolute"
		/>
	{/each}
	{#each l.sources as s (s.accountId)}
		{@const source = accounts.find((a) => a.id === s.accountId)}
		{#if source}
			<FlowNode
				account={source}
				href={accountHref(source.id)}
				style={boxStyle(s.box)}
				class="absolute"
			/>
		{/if}
		{#each s.items as i (i.id)}
			<div class="absolute flex items-center justify-center" style={boxStyle(i.box)}>
				<a
					href={itemHref(i.id)}
					title={i.name}
					class="flex min-h-11 max-w-full flex-col justify-center rounded-xl border border-sky-300 bg-white px-2.5 text-center text-[0.8125rem] leading-4 hover:bg-sky-50 focus-visible:outline-2 focus-visible:outline-teal-600 dark:border-sky-800 dark:bg-slate-900 dark:hover:bg-sky-950"
				>
					<span class="truncate">{i.name}</span>
					<span class="text-xs whitespace-nowrap text-slate-600 tabular-nums dark:text-slate-400">
						<span class="text-[0.8125rem] font-semibold text-sky-800 dark:text-sky-300">
							{formatEuro(i.cents, { symbol: false })}
						</span>
						{#if i.bookingDay}· {dayText(i.bookingDay)}{/if}
					</span>
				</a>
			</div>
		{/each}
	{/each}
	<FlowAccountCard {account} {flows} {net} style={boxStyle(l.card)} class="absolute" />
	{#each l.groups as g (g.id)}
		<h4
			class="absolute flex items-end justify-between gap-2 border-b border-slate-200 pb-1 text-sm font-semibold text-slate-600 dark:border-slate-700 dark:text-slate-400"
			style={boxStyle(g.box)}
		>
			<span class="truncate">{g.name}</span>
			<span class="tabular-nums">{groupAmount(g)}</span>
		</h4>
		{#each g.items as i (`${i.id}-${i.otherId}`)}
			<FlowLine
				kind={i.kind}
				name={i.name}
				cents={i.cents}
				sub={itemSub(i, nameOf)}
				href={itemHref(i.id)}
				style={boxStyle(i.box)}
				class="absolute"
			/>
		{/each}
	{/each}
</div>

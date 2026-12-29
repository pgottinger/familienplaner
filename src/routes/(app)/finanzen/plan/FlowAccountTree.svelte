<!-- Geldfluss eines Kontos, schmal: Eingänge, Karte und darunter jeder Abgang je Kategorie. -->
<script lang="ts">
	import { dayText } from '#lib/finance/booking-day.ts';
	import { groupAmount, itemSub, type AccountFlows } from '#lib/finance/flow-graph.ts';
	import { lineScale } from '#lib/finance/flow-layout.ts';
	import FlowAccountCard from './FlowAccountCard.svelte';
	import FlowBranch from './FlowBranch.svelte';
	import FlowInflows from './FlowInflows.svelte';
	import FlowLine from './FlowLine.svelte';

	interface Props {
		flows: AccountFlows;
		account: { id: string; name: string; description: string; bank: string; isMain: boolean };
		net: number;
		nameOf: (id: string) => string;
		accountHref: (id: string | null) => string;
		itemHref: (id: string) => string;
	}

	let { flows, account, net, nameOf, accountHref, itemHref }: Props = $props();

	const TRUNK = 'bg-slate-300 dark:bg-slate-600';
	const inItems = $derived([...flows.incomes, ...flows.sources.flatMap((s) => s.items)]);
	const size = $derived(
		lineScale(
			inItems.map((i) => i.cents),
			16
		)
	);
	const thin = $derived(
		lineScale(
			flows.groups.flatMap((g) => g.items.map((i) => i.cents)),
			7
		)
	);
	const rows = $derived(
		inItems.map((i) => ({
			key: i.id,
			kind: i.otherId ? ('transfer' as const) : ('income' as const),
			name: i.name,
			sub: [i.otherId && `von ${nameOf(i.otherId)}`, dayText(i.bookingDay)]
				.filter(Boolean)
				.join(' · '),
			cents: i.cents,
			width: size(i.cents),
			href: itemHref(i.id)
		}))
	);
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- Pfade aus resolve(), nur Query ergänzt -->
<div class="pt-2">
	<FlowInflows {rows} />
	<FlowAccountCard {account} {flows} {net} />
	{#each flows.groups as g, n (g.id)}
		<div class="relative">
			{#if n < flows.groups.length - 1}
				<span aria-hidden="true" class="absolute inset-y-0 left-4 w-0.5 {TRUNK}"></span>
			{:else}
				<span aria-hidden="true" class="absolute top-0 left-4 h-11 w-0.5 {TRUNK}"></span>
			{/if}
			<h4
				class="ml-11 flex h-11 items-end justify-between gap-2 border-b border-slate-200 pb-1 text-sm font-semibold text-slate-600 dark:border-slate-700 dark:text-slate-400"
			>
				<span class="truncate">{g.name}</span>
				<span class="tabular-nums">{groupAmount(g)}</span>
			</h4>
			<div>
				{#each g.items as i (`${i.id}-${i.otherId}`)}
					<FlowBranch kind={i.kind} width={thin(i.cents)} trunk={TRUNK}>
						<FlowLine
							kind={i.kind}
							name={i.name}
							cents={i.cents}
							sub={itemSub(i, nameOf)}
							href={itemHref(i.id)}
						/>
					</FlowBranch>
				{/each}
			</div>
		</div>
	{/each}
	<p class="mt-3"><a href={accountHref(null)} class="ui-link-tap">Alle Konten</a></p>
</div>

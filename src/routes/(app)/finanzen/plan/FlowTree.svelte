<!--
	Geldfluss aller Konten von oben nach unten (Handy, Tablet): je Hauptkonto die Einnahmen,
	die Karte und darunter seine Konten an Linien. Nur CSS, die Höhen ergeben sich aus dem Text.
-->
<script lang="ts">
	import { dayText } from '#lib/finance/booking-day.ts';
	import {
		itemCount,
		type FlowAccount,
		type FlowGraph,
		type FlowSection
	} from '#lib/finance/flow-graph.ts';
	import { inflowHeight, lineScale } from '#lib/finance/flow-layout.ts';
	import { formatEuro } from '#lib/finance/money.ts';
	import FlowBranch from './FlowBranch.svelte';
	import FlowInflows from './FlowInflows.svelte';
	import FlowLine from './FlowLine.svelte';
	import FlowNode from './FlowNode.svelte';

	interface Props {
		graph: FlowGraph;
		sections: FlowSection[];
		nameOf: (id: string) => string;
		netOf: (id: string) => number;
		accountHref: (id: string | null) => string;
		itemHref: (id: string) => string;
	}

	let { graph: g, sections, nameOf, netOf, accountHref, itemHref }: Props = $props();

	const amounts = $derived([...g.incomes, ...g.expenses, ...g.transfers].map((e) => e.cents));
	const size = $derived(lineScale(amounts, 16));
	const scale = $derived(lineScale(amounts, 6));
	/** Ganze Pixel, damit die Abschnitte einer Linie genau aneinander passen. */
	const thin = (cents: number) => Math.round(scale(cents));

	/** Eingänge über der Karte; `parent` steht schon als Linie links. */
	const inflows = (id: string, parent: string | null) => [
		...g.incomes
			.filter((e) => e.accountId === id)
			.map((e) => ({
				key: e.id,
				kind: 'income' as const,
				name: e.name,
				sub: dayText(e.bookingDay),
				cents: e.cents,
				width: size(e.cents),
				href: itemHref(e.id)
			})),
		...g.transfers
			.filter((t) => t.to === id && t.from !== parent)
			.map((t) => ({
				key: t.from,
				kind: 'transfer' as const,
				name: `von ${nameOf(t.from)}`,
				sub: itemCount(t.count),
				cents: t.cents,
				width: size(t.cents),
				href: accountHref(t.from)
			}))
	];
	const expensesOf = (id: string) => g.expenses.filter((e) => e.accountId === id);
	/** Umbuchungen, deren Ziel nicht direkt darunter an der Linie hängt. */
	const elsewhere = (id: string, children: FlowAccount[]) =>
		g.transfers.filter((t) => t.from === id && !children.some((c) => c.id === t.to));
	/** Betrag, der vom Hauptkonto des Abschnitts kommt. */
	const fromMain = (main: string | undefined, to: string) =>
		g.transfers.find((t) => t.from === main && t.to === to);
	const LANES = 26;
	/** Linke Kante der Linie zum i-ten Konto; das nächste Konto hat die innerste. */
	const lane = (i: number, n: number) => 28 - (n > 1 ? Math.round((i * LANES) / (n - 1)) : 0);
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- Pfade aus resolve(), nur Query ergänzt -->
{#snippet outflows(id: string, children: FlowAccount[])}
	{#each elsewhere(id, children) as t (t.to)}
		<FlowBranch kind="transfer" width={thin(t.cents)}>
			<FlowLine
				kind="transfer"
				name="an {nameOf(t.to)}"
				cents={t.cents}
				note={itemCount(t.count)}
				href={accountHref(t.to)}
			/>
		</FlowBranch>
	{/each}
	{#each expensesOf(id) as e (e.categoryId)}
		<FlowBranch kind="expense" width={thin(e.cents)}>
			<FlowLine
				kind="expense"
				name={e.name}
				cents={e.cents}
				note={itemCount(e.count)}
				href={accountHref(id)}
			/>
		</FlowBranch>
	{/each}
{/snippet}

<div class="space-y-8 pt-2">
	{#each sections as s (s.main?.id ?? '')}
		<section>
			{#if s.main}
				{@const main = s.main}
				<FlowInflows rows={inflows(main.id, null)} />
				<FlowNode account={main} net={netOf(main.id)} href={accountHref(main.id)} />
			{:else}
				<h4 class="ui-section-title">Weitere Konten</h4>
			{/if}
			{#if s.main && (expensesOf(s.main.id).length || elsewhere(s.main.id, s.children).length)}
				<!-- Die Linien zu den Konten laufen links an den Ausgaben vorbei. -->
				<div class="relative pl-10">
					{#each s.children as c, i (c.id)}
						<span
							aria-hidden="true"
							class="absolute inset-y-0 bg-sky-500/45"
							style="left: {lane(i, s.children.length)}px; width: {thin(
								fromMain(s.main.id, c.id)?.cents ?? 0
							)}px"
						></span>
					{/each}
					<div>{@render outflows(s.main.id, s.children)}</div>
				</div>
			{/if}
			{#each s.children as c, i (c.id)}
				{@const flow = fromMain(s.main?.id, c.id)}
				<div class={['relative pt-4', s.main && 'pl-12']}>
					{#if s.main}
						{#each s.children.slice(i + 1) as later, k (later.id)}
							<span
								aria-hidden="true"
								class="absolute inset-y-0 bg-sky-500/45"
								style="left: {lane(i + 1 + k, s.children.length)}px; width: {thin(
									fromMain(s.main.id, later.id)?.cents ?? 0
								)}px"
							></span>
						{/each}
					{/if}
					<FlowInflows rows={inflows(c.id, s.main?.id ?? null)} />
					<div class="relative">
						{#if flow}
							{@const x = lane(i, s.children.length)}
							{@const w = thin(flow.cents)}
							<!-- Senkrecht bis zur Kartenmitte (auch über den Abstand darüber), dann nach rechts. -->
							<span
								aria-hidden="true"
								class="absolute bottom-1/2 rounded-bl-md border-sky-500/45"
								style="left: {x - 48}px; width: {48 - x - 6}px; top: -{16 +
									inflowHeight(
										inflows(c.id, s.main?.id ?? null).length
									)}px; border-left-width: {w}px; border-bottom-width: {w}px"
							></span>
							<span
								aria-hidden="true"
								class="absolute top-1/2 -left-2 border-y-[6px] border-l-8 border-y-transparent border-l-sky-700 dark:border-l-sky-400"
								style="margin-top: -{6 + w / 2}px"
							></span>
						{/if}
						<FlowNode account={c} net={netOf(c.id)} href={accountHref(c.id)}>
							{#snippet badge()}
								{#if flow}
									<span
										class="shrink-0 rounded-full border border-sky-300 px-2 text-[0.8125rem] leading-6 font-semibold text-sky-800 tabular-nums dark:border-sky-800 dark:text-sky-300"
									>
										<span class="sr-only">von {nameOf(flow.from)}</span>
										{formatEuro(flow.cents, { symbol: false })}
									</span>
								{/if}
							{/snippet}
						</FlowNode>
					</div>
					{@render outflows(c.id, [])}
				</div>
			{/each}
		</section>
	{/each}
</div>

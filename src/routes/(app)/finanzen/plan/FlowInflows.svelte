<!-- Eingänge über einem Konto (Handy): Bänder, die von den Zeilen in die Karte darunter laufen. -->
<script lang="ts">
	import { INFLOW_ROW, inflowBands, inflowHeight } from '#lib/finance/flow-layout.ts';
	import FlowEdges from './FlowEdges.svelte';
	import FlowLine from './FlowLine.svelte';

	interface Row {
		key: string;
		kind: 'income' | 'transfer';
		name: string;
		sub: string;
		cents: number;
		width: number;
		href: string;
	}

	let { rows }: { rows: Row[] } = $props();
	const bands = $derived(inflowBands(rows));
</script>

{#if rows.length}
	<div class="relative" style="height: {inflowHeight(rows.length)}px">
		<FlowEdges edges={bands.edges} width={bands.width} height={inflowHeight(rows.length)} />
		{#each rows as r (r.key)}
			<div style="height: {INFLOW_ROW}px; padding-left: {bands.width + 8}px">
				<FlowLine kind={r.kind} name={r.name} sub={r.sub} cents={r.cents} href={r.href} />
			</div>
		{/each}
	</div>
{/if}

<!-- Kanten des Geldflusses als Linien mit Pfeil; die Beträge stehen als Text daneben. -->
<script lang="ts">
	import type { FlowEdge } from '#lib/finance/flow-layout.ts';

	let { edges, width, height }: { edges: FlowEdge[]; width: number; height: number } = $props();

	const COLORS = {
		income: {
			line: 'stroke-green-600 dark:stroke-green-500',
			head: 'fill-green-700 dark:fill-green-400'
		},
		expense: { line: 'stroke-rose-500', head: 'fill-rose-700 dark:fill-rose-400' },
		transfer: { line: 'stroke-sky-500', head: 'fill-sky-700 dark:fill-sky-400' }
	} as const;
</script>

<svg {width} {height} class="absolute inset-0" fill="none" aria-hidden="true">
	{#each edges as e (e.key)}
		<path
			d={e.line}
			stroke-width={e.width}
			stroke-opacity="0.45"
			stroke-linejoin="round"
			class={COLORS[e.kind].line}
		/>
		<path d={e.head} class={COLORS[e.kind].head} />
	{/each}
</svg>

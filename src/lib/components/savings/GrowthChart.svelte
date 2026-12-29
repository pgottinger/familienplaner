<!--
	„So wächst das Geld“ (Issue #157): gestapelte Flächen – eingezahlt (teal) und Zinsen (gelb) –
	vom Verlauf bis zwei Jahre voraus; die Zukunft ist blasser, dazwischen „heute“. Geometrie und
	Maße (am großen Bildschirm echte Pixel) in #lib/savings/chart.ts, die Zahlen stehen zusätzlich im Satz darüber.
-->
<script lang="ts">
	import { formatEuro } from '#lib/finance/money.ts';
	import { growthFrame, savingsChart } from '#lib/savings/chart.ts';
	import type { ChartPoint } from '#lib/savings/ledger.ts';

	interface Props {
		points: ChartPoint[];
		/** Textalternative mit dem Ergebnis. */
		label: string;
	}

	let { points, label }: Props = $props();

	let measured = $state(0);
	const { frame, fs } = $derived(growthFrame(measured));
	const W = $derived(frame.width);
	const H = $derived(frame.height);
	const P = $derived(frame.pad);
	const chart = $derived(savingsChart(points, frame, fs));
</script>

<div bind:clientWidth={measured}>
	<svg
		viewBox="0 0 {W} {H}"
		class="block w-full"
		style="--fs: {fs}px"
		role="img"
		aria-label={label}
	>
		{#each chart.ticks as t (t.cents)}
			<line
				x1={P.left}
				x2={W - P.right}
				y1={t.y}
				y2={t.y}
				class="stroke-slate-200 dark:stroke-slate-800"
			/>
			<text
				x={P.left - 4}
				y={t.y + 3}
				text-anchor="end"
				class="fill-slate-500 text-(length:--fs) dark:fill-slate-400"
			>
				{formatEuro(t.cents, { whole: true })}
			</text>
		{/each}
		<path d={chart.interestPath} class="fill-amber-400" />
		<path d={chart.paidPath} class="fill-teal-600" />
		{#if chart.todayX !== null}
			<rect
				x={chart.todayX}
				y={P.top}
				width={W - P.right - chart.todayX}
				height={H - P.top - P.bottom}
				class="fill-white/45 dark:fill-slate-900/45"
			/>
			<line
				x1={chart.todayX}
				x2={chart.todayX}
				y1={P.top - 6}
				y2={H - P.bottom}
				stroke-dasharray="3 2"
				class="stroke-slate-700 dark:stroke-slate-300"
			/>
			<text
				x={chart.todayX - 4}
				y={P.top - 1}
				text-anchor="end"
				class="fill-slate-700 text-(length:--fs) font-semibold dark:fill-slate-300"
			>
				heute
			</text>
			<text
				x={chart.todayX + 4}
				y={P.top - 1}
				class="fill-slate-700 text-(length:--fs) font-semibold dark:fill-slate-300"
			>
				so könnte es weitergehen
			</text>
		{/if}
		{#each chart.labels as l (l.x)}
			<text
				x={l.x}
				y={H - 8}
				text-anchor={l.anchor}
				class="fill-slate-500 text-(length:--fs) dark:fill-slate-400"
			>
				{l.text}
			</text>
		{/each}
		{#if chart.end}
			<circle cx={chart.end.x} cy={chart.end.y} r="3.5" class="fill-slate-900 dark:fill-white" />
		{/if}
	</svg>
</div>

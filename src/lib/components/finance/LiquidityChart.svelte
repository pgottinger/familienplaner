<!--
	Stufenlinie des Liquiditätsverlaufs (Issue #114, Bild 16): Stand je Buchungstag,
	gestrichelte Linie für den Puffer, tiefster Punkt markiert. Eigene Komponente ohne
	Bibliothek (wie BucketChart); die Zahlen stehen zusätzlich als Liste darunter.
-->
<script lang="ts">
	import { formatEuro } from '#lib/finance/money.ts';
	import { dayLabel } from '#lib/finance/months.ts';
	import { liquidityChart, liquidityFrame } from '#lib/finance/charts.ts';

	interface Props {
		start: string;
		startCents: number;
		bufferCents: number;
		days: { date: string; balance: number }[];
		min: number;
		minDate: string;
		/** Stand nach den Posten ohne Buchungstag (letzter Punkt „ohne Tag“), sonst null. */
		undated?: number | null;
		label: string;
	}

	let {
		start,
		startCents,
		bufferCents,
		days,
		min,
		minDate,
		undated = null,
		label
	}: Props = $props();

	// Breite in echten Pixeln, damit Schrift und Linien am Desktop nicht mitwachsen (Issue #184).
	let measured = $state(0);
	const { frame, fs } = $derived(liquidityFrame(measured));
	const W = $derived(frame.width);
	const H = $derived(frame.height);
	const PAD = $derived(frame.pad);

	const chart = $derived(
		liquidityChart({ start, startCents, bufferCents, days, min, minDate, undated }, frame, fs)
	);
	const { series, bottom, x, y, path, yTicks, labelled, minIndex } = $derived(chart);
	const tick = (date: string) => (date ? dayLabel(date) : 'ohne Tag');
</script>

<div bind:clientWidth={measured}>
	<svg
		viewBox="0 0 {W} {H}"
		class="block h-auto w-full"
		style="--fs: {fs}px"
		role="img"
		aria-label="{label}: tiefster Stand {formatEuro(min)} am {dayLabel(
			minDate
		)}, Puffer {formatEuro(bufferCents)}"
	>
		{#each yTicks as v (v)}
			<line
				x1={PAD.left}
				x2={W - PAD.right}
				y1={y(v)}
				y2={y(v)}
				class="stroke-slate-200 dark:stroke-slate-700"
				stroke-width="1"
			/>
			<text
				x={PAD.left - 4}
				y={y(v) + 3}
				text-anchor="end"
				class="fill-slate-500 text-(length:--fs) tabular-nums dark:fill-slate-400"
			>
				{formatEuro(v, { whole: true })}
			</text>
		{/each}
		{#if bufferCents > 0}
			<line
				x1={PAD.left}
				x2={W - PAD.right}
				y1={y(bufferCents)}
				y2={y(bufferCents)}
				class="stroke-amber-500"
				stroke-dasharray="4 4"
				stroke-width="1.5"
			/>
		{/if}
		{#if bottom < 0}
			<line
				x1={PAD.left}
				x2={W - PAD.right}
				y1={y(0)}
				y2={y(0)}
				class="stroke-red-500"
				stroke-width="1"
			/>
		{/if}
		<path d={path} fill="none" class="stroke-teal-700 dark:stroke-teal-400" stroke-width="2.5" />
		{#each series as p, i (i)}
			{#if labelled.includes(i)}<text
					x={x(i)}
					y={H - 6}
					text-anchor={i === 0 ? 'start' : i === series.length - 1 ? 'end' : 'middle'}
					class="fill-slate-500 text-(length:--fs) dark:fill-slate-400"
				>
					{tick(p.date)}
				</text>{/if}
		{/each}
		{#if minIndex >= 0}
			<circle cx={x(minIndex)} cy={y(min)} r="5" class="fill-red-600 dark:fill-red-400" />
		{/if}
	</svg>
</div>

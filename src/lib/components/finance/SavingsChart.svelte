<!--
	Verlauf eines Sparkontos (Issue #114, Bild 6): Ist als Linie mit Punkten, Soll aus dem
	Sparplan gestrichelt darüber. y-Achse vom kleinsten bis zum größten Wert mit Rand. Fehlende Monate unterbrechen die Ist-Linie (Lücke, nicht 0, US-10).
	Eigene Komponente ohne Bibliothek; die Zahlen stehen zusätzlich in der Monatsliste.
-->
<script lang="ts">
	import { formatEuro } from '#lib/finance/money.ts';
	import { monthShort } from '#lib/finance/months.ts';
	import { savingsChart } from '#lib/finance/charts.ts';

	interface Props {
		points: { month: string; ist: number | null; soll: number | null }[];
		/** Textalternative (letzter Stand, Soll, Abweichung), T-242. */
		label: string;
	}

	let { points, label }: Props = $props();

	const FRAME = { width: 320, height: 160, pad: { top: 10, right: 8, bottom: 22, left: 56 } };
	const { width: W, height: H, pad: PAD } = FRAME;

	const chart = $derived(savingsChart(points, FRAME));
	const { top, bottom, x, y, yTicks, ticks, path } = $derived(chart);
</script>

<svg viewBox="0 0 {W} {H}" class="h-auto w-full" role="img" aria-label={label}>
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
			class="fill-slate-500 text-[10px] tabular-nums dark:fill-slate-400"
		>
			{formatEuro(v, { whole: true })}
		</text>
	{/each}
	{#if bottom < 0 && top > 0}
		<line
			x1={PAD.left}
			x2={W - PAD.right}
			y1={y(0)}
			y2={y(0)}
			class="stroke-slate-400 dark:stroke-slate-500"
			stroke-width="1"
		/>
	{/if}
	<path
		d={path('ist')}
		fill="none"
		class="stroke-teal-700 dark:stroke-teal-400"
		stroke-width="2.5"
	/>
	{#each points as p, i (p.month)}
		{#if p.ist !== null}
			<circle cx={x(i)} cy={y(p.ist)} r="2.5" class="fill-teal-700 dark:fill-teal-400">
				<title>{monthShort(p.month)}: {formatEuro(p.ist)}</title>
			</circle>
		{/if}
	{/each}
	<!-- Soll über dem Ist, damit es sichtbar bleibt, wo es darunter oder genau darauf liegt. -->
	<path
		d={path('soll')}
		fill="none"
		class="stroke-slate-700 dark:stroke-slate-200"
		stroke-width="1.5"
		stroke-dasharray="5 4"
	/>
	{#each ticks as i (i)}
		<text
			x={x(i)}
			y={H - 6}
			text-anchor={points.length > 1 && i === 0
				? 'start'
				: points.length > 1 && i === points.length - 1
					? 'end'
					: 'middle'}
			class="fill-slate-500 text-[10px] dark:fill-slate-400"
		>
			{monthShort(points[i].month)}
		</text>
	{/each}
</svg>

<!--
	Verlauf eines Sparkontos (Issue #114, Bild 6): Ist als Linie mit Punkten, Soll aus dem
	Sparplan gestrichelt darüber. y-Achse vom kleinsten bis zum größten Wert mit Rand. Fehlende Monate unterbrechen die Ist-Linie (Lücke, nicht 0, US-10).
	Eigene Komponente ohne Bibliothek; die Zahlen stehen zusätzlich in der Monatsliste.
-->
<script lang="ts">
	import { formatEuro } from '#lib/finance/money.ts';
	import { monthShort } from '#lib/finance/months.ts';

	interface Props {
		points: { month: string; ist: number | null; soll: number | null }[];
		/** Textalternative (letzter Stand, Soll, Abweichung), T-242. */
		label: string;
	}

	let { points, label }: Props = $props();

	const W = 320;
	const H = 160;
	const PAD = { top: 10, right: 8, bottom: 22, left: 56 };

	const values = $derived(
		points.flatMap((p) => [p.ist, p.soll]).filter((v): v is number => v !== null)
	);
	// Bereich von kleinstem bis größtem Wert mit etwas Rand, nicht ab 0 (Review F-K4): Sonst
	// liegen Ist und Soll bei großen Ständen als eine Linie oben am Rand.
	const lo = $derived(values.length ? Math.min(...values) : 0);
	const hi = $derived(values.length ? Math.max(...values) : 0);
	const margin = $derived((hi - lo) * 0.08 || Math.max(Math.abs(hi) * 0.05, 100));
	const top = $derived(hi + margin);
	const bottom = $derived(lo - margin);
	const span = $derived(top - bottom || 1);
	const y = (cents: number) => PAD.top + ((top - cents) / span) * (H - PAD.top - PAD.bottom);
	/** Beschriftung der y-Achse: größter und kleinster Wert. */
	const yTicks = $derived(hi === lo ? [hi] : [hi, lo]);
	const x = (i: number) =>
		PAD.left +
		(points.length <= 1
			? (W - PAD.left - PAD.right) / 2
			: (i / (points.length - 1)) * (W - PAD.left - PAD.right));

	/** Pfad aus Teilstücken: jede Lücke beginnt ein neues Stück (`M`). */
	function path(key: 'ist' | 'soll'): string {
		let d = '';
		let open = false;
		points.forEach((p, i) => {
			const v = p[key];
			if (v === null) {
				open = false;
				return;
			}
			d += `${open ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
			open = true;
		});
		return d;
	}
	const ticks = $derived(
		points.length <= 1
			? points.map((_, i) => i)
			: [0, Math.floor((points.length - 1) / 2), points.length - 1].filter(
					(v, i, a) => a.indexOf(v) === i
				)
	);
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

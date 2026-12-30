<!--
	Verlauf eines Sparkontos (Issue #114, Bild 6): Ist als Linie mit Punkten, Soll aus dem
	Sparplan gestrichelt darüber. y-Achse vom kleinsten bis zum größten Wert mit Rand. Fehlende Monate unterbrechen die Ist-Linie (Lücke, nicht 0, US-10).
	Nach dem Verlauf folgt die Prognose aus dem Sparplan (nur Soll, hinterlegte Fläche) bis zum
	Zielmonat; das Ziel ist mit Punkt, Monat und Betrag markiert, ein Zielbetrag als Linie.
	Vom neuesten Stand aus zwei Fortschreibungen: mit der angenommenen Rendite (teal, gestrichelt)
	und mit der bisherigen Rendite (orange, gestrichelt). Tippen oder Zeigen zeigt die Werte des
	Monats. Eigene Komponente ohne Bibliothek; die Zahlen stehen zusätzlich in der Monatsliste.
-->
<script lang="ts">
	import { formatEuro } from '#lib/finance/money.ts';
	import { asOfLabel, monthShort } from '#lib/finance/months.ts';
	import { savingsChart, savingsFrame, type SavingsKey } from '#lib/finance/charts.ts';

	interface Props {
		/**
		 * `forecast`: Monat nach dem Verlauf, nur Soll aus dem Sparplan. `proj`/`hist`:
		 * Fortschreibung vom Stand mit angenommener bzw. bisheriger Rendite.
		 */
		points: {
			month: string;
			/** Stichtag des Stands; null = Monatsletzter. */
			date?: string | null;
			ist: number | null;
			soll: number | null;
			forecast: boolean;
			proj: number | null;
			hist: number | null;
		}[];
		/** Namen der Fortschreibungen für die Werte beim Antippen (mit Rendite). */
		names?: { soll: string; proj: string; hist: string };
		/** Ziel des Sparplans: Monat (Punkt auf dem Soll) und/oder Betrag (waagrechte Linie). */
		target?: { month: string | null; cents: number | null } | null;
		/** Textalternative (letzter Stand, Soll, Abweichung, Prognose), T-242. */
		label: string;
	}

	let {
		points,
		target = null,
		names = { soll: 'Soll', proj: 'ab Stand', hist: 'ab Stand bisher' },
		label
	}: Props = $props();

	// Breite in echten Pixeln; Geometrie und Maße rechnet finance/charts.ts.
	let measured = $state(0);
	const { frame, fs } = $derived(savingsFrame(measured));
	const W = $derived(frame.width);
	const H = $derived(frame.height);
	const PAD = $derived(frame.pad);
	/** Maße des Kastens beim Antippen, mit der Schrift skaliert. */
	const TIP_W = $derived(17 * fs);
	const ROW = $derived(1.3 * fs);

	const chart = $derived(savingsChart(points, frame, target));
	const { lo, top, bottom, x, y, yTicks, ticks, path, forecastFrom, forecastX, targetIndex } =
		$derived(chart);
	const targetPoint = $derived(targetIndex >= 0 ? points[targetIndex] : null);

	// Werte eines Monats beim Antippen oder Zeigen (Fadenkreuz mit Kasten).
	let active = $state<number | null>(null);
	function pick(e: PointerEvent & { currentTarget: SVGRectElement }) {
		const box = e.currentTarget.ownerSVGElement?.getBoundingClientRect();
		if (box) active = chart.indexAt(((e.clientX - box.left) / box.width) * W);
	}
	const LINES: { key: SavingsKey; cls: string }[] = [
		{ key: 'ist', cls: 'stroke-teal-700 dark:stroke-teal-400' },
		{ key: 'soll', cls: 'stroke-slate-700 dark:stroke-slate-200' },
		{ key: 'proj', cls: 'stroke-teal-600' },
		{ key: 'hist', cls: 'stroke-orange-700 dark:stroke-orange-600' }
	];
	const when = (p: { month: string; date?: string | null }) =>
		p.date ? asOfLabel(p.date) : monthShort(p.month);
	const rows = $derived(
		active === null
			? []
			: LINES.map((l) => ({
					...l,
					name: l.key === 'ist' ? 'Ist' : names[l.key],
					v: points[active!][l.key] ?? null
				})).filter((r) => r.v !== null)
	);
</script>

<div bind:clientWidth={measured}>
	<svg
		viewBox="0 0 {W} {H}"
		class="block h-auto w-full"
		style="--fs: {fs}px"
		role="img"
		aria-label={label}
	>
		{#if forecastX !== null}
			<rect
				x={forecastX}
				y={PAD.top}
				width={W - PAD.right - forecastX}
				height={H - PAD.top - PAD.bottom}
				class="fill-slate-100 dark:fill-slate-800/60"
			/>
			<!-- Unten rechts: dort ist die Fläche frei, solange das Soll steigt. -->
			<text
				x={W - PAD.right - 4}
				y={y(lo) - 5}
				text-anchor="end"
				class="fill-slate-500 text-(length:--fs) dark:fill-slate-400"
			>
				Prognose
			</text>
		{/if}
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
			d={path('ist', 'history')}
			fill="none"
			class="stroke-teal-700 dark:stroke-teal-400"
			stroke-width="2.5"
		/>
		{#each points as p, i (p.month)}
			{#if p.ist !== null}
				<circle cx={x(i)} cy={y(p.ist)} r="2.5" class="fill-teal-700 dark:fill-teal-400">
					<title>{when(p)}: {formatEuro(p.ist)}</title>
				</circle>
			{/if}
		{/each}
		<!-- Soll über dem Ist, damit es sichtbar bleibt, wo es darunter oder genau darauf liegt. -->
		<path
			d={path('soll', 'history')}
			fill="none"
			class="stroke-slate-700 dark:stroke-slate-200"
			stroke-width="1.5"
			stroke-dasharray="5 4"
		/>
		{#if forecastFrom >= 0}
			<path
				d={path('soll', 'forecast')}
				fill="none"
				class="stroke-slate-700 dark:stroke-slate-200"
				stroke-width="1.5"
				stroke-dasharray="2 3"
			/>
		{/if}
		<path
			d={path('proj', 'all')}
			fill="none"
			class="stroke-teal-600"
			stroke-width="1.5"
			stroke-dasharray="6 3"
		/>
		<path
			d={path('hist', 'all')}
			fill="none"
			class="stroke-orange-700 dark:stroke-orange-600"
			stroke-width="1.5"
			stroke-dasharray="6 3"
		/>
		{#if target?.cents != null}
			{#if chart.targetTick}
				<text
					x={PAD.left - 4}
					y={y(target.cents) + 3}
					text-anchor="end"
					class="fill-teal-800 text-(length:--fs) tabular-nums dark:fill-teal-300"
				>
					{formatEuro(target.cents, { whole: true })}
				</text>
			{/if}
			<line
				x1={PAD.left}
				x2={W - PAD.right}
				y1={y(target.cents)}
				y2={y(target.cents)}
				class="stroke-teal-600 dark:stroke-teal-500"
				stroke-width="1"
				stroke-dasharray="1 3"
			/>
		{/if}
		{#if targetPoint && targetPoint.soll !== null}
			{@const tx = x(targetIndex)}
			{@const right = tx > (PAD.left + W - PAD.right) / 2}
			<line
				x1={tx}
				x2={tx}
				y1={PAD.top}
				y2={H - PAD.bottom}
				class="stroke-teal-600 dark:stroke-teal-500"
				stroke-width="1"
				stroke-dasharray="1 3"
			/>
			<circle
				cx={tx}
				cy={y(targetPoint.soll)}
				r="4"
				class="fill-white stroke-teal-700 dark:fill-slate-900 dark:stroke-teal-400"
				stroke-width="2"
			/>
			<text
				x={tx + (right ? -4 : 4)}
				y={fs + 2}
				text-anchor={right ? 'end' : 'start'}
				class="fill-teal-800 text-(length:--fs) font-semibold tabular-nums dark:fill-teal-300"
			>
				Ziel {monthShort(targetPoint.month)}: {formatEuro(targetPoint.soll, { whole: true })}
			</text>
		{/if}
		{#each ticks as i (i)}
			<text
				x={x(i)}
				y={H - 6}
				text-anchor={points.length > 1 && i === 0
					? 'start'
					: points.length > 1 && i === points.length - 1
						? 'end'
						: 'middle'}
				class="fill-slate-500 text-(length:--fs) dark:fill-slate-400"
			>
				{monthShort(points[i].month)}
			</text>
		{/each}
		{#if active !== null && rows.length}
			{@const ax = x(active)}
			{@const left = ax > (PAD.left + W - PAD.right) / 2}
			{@const bx = left ? ax - TIP_W - 6 : ax + 6}
			<g pointer-events="none">
				<line
					x1={ax}
					x2={ax}
					y1={PAD.top}
					y2={H - PAD.bottom}
					class="stroke-slate-400 dark:stroke-slate-500"
					stroke-width="1"
				/>
				{#each rows as r (r.key)}
					<circle
						cx={ax}
						cy={y(r.v!)}
						r="4"
						class={['fill-white dark:fill-slate-900', r.cls]}
						stroke-width="2"
					/>
				{/each}
				<rect
					x={bx}
					y={PAD.top + 2}
					width={TIP_W}
					height={1.6 * fs + rows.length * ROW}
					rx="4"
					class="fill-white stroke-slate-300 dark:fill-slate-900 dark:stroke-slate-600"
				/>
				<text
					x={bx + 6}
					y={PAD.top + 1.4 * fs}
					class="fill-slate-900 text-(length:--fs) font-semibold dark:fill-slate-100"
				>
					{when(points[active])}
				</text>
				{#each rows as r, k (r.key)}
					<line
						x1={bx + 6}
						x2={bx + 16}
						y1={PAD.top + 2.4 * fs + k * ROW}
						y2={PAD.top + 2.4 * fs + k * ROW}
						class={r.cls}
						stroke-width="2"
					/>
					<text
						x={bx + 20}
						y={PAD.top + 2.7 * fs + k * ROW}
						class="fill-slate-700 text-(length:--fs) dark:fill-slate-200"
					>
						{r.name}
					</text>
					<text
						x={bx + TIP_W - 6}
						y={PAD.top + 2.7 * fs + k * ROW}
						text-anchor="end"
						class="fill-slate-900 text-(length:--fs) font-semibold tabular-nums dark:fill-slate-100"
					>
						{formatEuro(r.v!, { whole: true })}
					</text>
				{/each}
			</g>
		{/if}
		<!-- Fläche für Tippen und Zeigen (über allem, unsichtbar). -->
		<rect
			x={PAD.left}
			y={PAD.top}
			width={W - PAD.left - PAD.right}
			height={H - PAD.top - PAD.bottom}
			fill="transparent"
			role="presentation"
			onpointermove={pick}
			onpointerdown={pick}
			onpointerleave={(e) => {
				// Am Handy bleibt der Wert nach dem Antippen stehen (pointerleave kommt sofort).
				if (e.pointerType === 'mouse') active = null;
			}}
		/>
	</svg>
</div>

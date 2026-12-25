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
	import { monthShort } from '#lib/finance/months.ts';

	interface Props {
		/**
		 * `forecast`: Monat nach dem Verlauf, nur Soll aus dem Sparplan. `proj`/`hist`:
		 * Fortschreibung vom Stand mit angenommener bzw. bisheriger Rendite.
		 */
		points: {
			month: string;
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

	type Key = 'ist' | 'soll' | 'proj' | 'hist';

	// Breite in echten Pixeln (Schrift bleibt bei großen Displays gleich groß); vor dem Messen
	// und am Handy 320 Einheiten. Die Höhe wächst mit, bis 360.
	let measured = $state(0);
	const W = $derived(measured > 320 ? Math.round(measured) : 320);
	const H = $derived(Math.round(Math.min(360, Math.max(180, W * 0.35))));
	/** Schriftgröße in Einheiten: am Desktop etwas größer, passend zum übrigen Text. */
	const fs = $derived(W > 500 ? 12 : 10);
	/** Ränder für Beschriftungen, mit der Schrift skaliert (links die Beträge der y-Achse). */
	const PAD = $derived({ top: 2.2 * fs, right: 8, bottom: 2.2 * fs, left: 5.6 * fs });
	/** Maße des Kastens beim Antippen, mit der Schrift skaliert. */
	const TIP_W = $derived(17 * fs);
	const ROW = $derived(1.3 * fs);

	const values = $derived([
		...points
			.flatMap((p) => [p.ist, p.soll, p.proj, p.hist])
			.filter((v): v is number => v !== null),
		...(target?.cents != null ? [target.cents] : [])
	]);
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

	/** Erster Monat der Prognose (Index), sonst -1. */
	const forecastFrom = $derived(points.findIndex((p) => p.forecast));
	/** Linker Rand der Prognosefläche: Mitte zwischen letztem Verlaufs- und erstem Prognosemonat. */
	const forecastX = $derived(
		forecastFrom < 0
			? null
			: forecastFrom === 0
				? PAD.left
				: (x(forecastFrom - 1) + x(forecastFrom)) / 2
	);
	const targetIndex = $derived(
		target?.month ? points.findIndex((p) => p.month === target.month) : -1
	);
	const targetPoint = $derived(targetIndex >= 0 ? points[targetIndex] : null);

	/**
	 * Pfad aus Teilstücken: jede Lücke beginnt ein neues Stück (`M`). `part` wählt beim Soll den
	 * Verlauf oder die Prognose; die Prognose setzt am letzten Verlaufsmonat an (kein Spalt).
	 */
	function path(key: Key, part: 'history' | 'forecast' | 'all' = 'history'): string {
		let d = '';
		let open = false;
		points.forEach((p, i) => {
			const inPart =
				part === 'all' ||
				(part === 'history'
					? !p.forecast
					: p.forecast || (forecastFrom > 0 && i === forecastFrom - 1));
			const v = inPart ? p[key] : null;
			if (v === null) {
				open = false;
				return;
			}
			d += `${open ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
			open = true;
		});
		return d;
	}
	// Werte eines Monats beim Antippen oder Zeigen (Fadenkreuz mit Kasten).
	let active = $state<number | null>(null);
	function pick(e: PointerEvent & { currentTarget: SVGRectElement }) {
		const svg = e.currentTarget.ownerSVGElement;
		if (!svg || points.length === 0) return;
		const box = svg.getBoundingClientRect();
		const sx = ((e.clientX - box.left) / box.width) * W;
		const t = points.length <= 1 ? 0 : (sx - PAD.left) / (W - PAD.left - PAD.right);
		active = Math.max(0, Math.min(points.length - 1, Math.round(t * (points.length - 1))));
	}
	const rows = $derived.by(() => {
		if (active === null) return [];
		const p = points[active];
		const all: { key: Key; name: string; v: number | null; cls: string }[] = [
			{ key: 'ist', name: 'Ist', v: p.ist, cls: 'stroke-teal-700 dark:stroke-teal-400' },
			{ key: 'soll', name: names.soll, v: p.soll, cls: 'stroke-slate-700 dark:stroke-slate-200' },
			{ key: 'proj', name: names.proj, v: p.proj, cls: 'stroke-teal-600' },
			{ key: 'hist', name: names.hist, v: p.hist, cls: 'stroke-orange-700 dark:stroke-orange-600' }
		];
		return all.filter((r) => r.v !== null);
	});

	/** Monatsbeschriftungen: etwa alle 110 Pixel, mindestens Anfang, Mitte und Ende. */
	const ticks = $derived.by(() => {
		if (points.length <= 1) return points.map((_, i) => i);
		const count = Math.max(3, Math.min(10, Math.floor((W - PAD.left - PAD.right) / 110) + 1));
		const out = Array.from({ length: count }, (_, j) =>
			Math.round((j * (points.length - 1)) / (count - 1))
		);
		return out.filter((v, i, a) => a.indexOf(v) === i);
	});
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
			{#if yTicks.every((v) => Math.abs(y(v) - y(target.cents!)) > 12)}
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
					{monthShort(points[active].month)}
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

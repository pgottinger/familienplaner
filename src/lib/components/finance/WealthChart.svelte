<!--
	Vermögen bis zum Ende der Entnahme (Issue #153, Stufe 2): drei Szenarien als Linien mit
	eigener Farbe und Strichart, dazwischen die Spanne als Fläche; senkrechte Linien markieren,
	wer wann in Rente geht. Tippen oder Zeigen zeigt die Werte. Ohne Bibliothek, Geometrie in
	finance/charts.ts; die Zahlen bei Rentenbeginn stehen zusätzlich als Tabelle darunter.
-->
<script lang="ts">
	import { formatEuro } from '#lib/finance/money.ts';
	import { monthShort } from '#lib/finance/months.ts';
	import { savingsFrame, wealthChart, type WealthRow } from '#lib/finance/charts.ts';
	import { WEALTH_LINES } from './wealth-lines.ts';

	interface Props {
		rows: WealthRow[];
		/** Rentenbeginne in der Zukunft, nach Monat sortiert. */
		marks: { month: string; names: string[] }[];
		/** Textalternative mit den wichtigsten Werten. */
		label: string;
	}
	let { rows, marks, label }: Props = $props();

	let measured = $state(0);
	const base = $derived(savingsFrame(measured));
	const fs = $derived(base.fs);
	// Etwas höher als die Sparkurve und links Platz für siebenstellige Beträge.
	const frame = $derived({
		width: base.frame.width,
		height: Math.max(220, base.frame.height),
		pad: { ...base.frame.pad, left: 6.4 * fs }
	});
	const W = $derived(frame.width);
	const H = $derived(frame.height);
	const PAD = $derived(frame.pad);
	const TIP_W = $derived(15 * fs);
	const ROW = $derived(1.3 * fs);
	const chart = $derived(wealthChart(rows, frame));

	let active = $state<number | null>(null);
	const row = $derived(active === null ? null : (rows[active] ?? null));
	function pick(e: PointerEvent & { currentTarget: SVGRectElement }) {
		const box = e.currentTarget.ownerSVGElement?.getBoundingClientRect();
		if (box) active = chart.indexAt(((e.clientX - box.left) / box.width) * W);
	}

	/** Die erste von mehreren Beschriftungen steht links ihrer Linie, die letzte rechts. */
	function anchor(i: number): 'start' | 'end' {
		if (marks.length > 1 && i === 0) return 'end';
		return chart.x(marks[i].month) > W - 10 * fs ? 'end' : 'start';
	}
</script>

<div bind:clientWidth={measured}>
	<svg
		viewBox="0 0 {W} {H}"
		class="block h-auto w-full"
		style="--fs: {fs}px"
		role="img"
		aria-label={label}
	>
		{#each chart.yTicks as v (v)}
			<line
				x1={PAD.left}
				x2={W - PAD.right}
				y1={chart.y(v)}
				y2={chart.y(v)}
				class="stroke-slate-200 dark:stroke-slate-700"
				stroke-width="1"
			/>
			<text
				x={PAD.left - 4}
				y={chart.y(v) + 3}
				text-anchor="end"
				class="fill-slate-600 text-(length:--fs) tabular-nums dark:fill-slate-400"
			>
				{formatEuro(v, { whole: true })}
			</text>
		{/each}
		<path d={chart.band} class="fill-teal-600/15 dark:fill-teal-400/15" />
		{#each marks as m, i (m.month)}
			<line
				x1={chart.x(m.month)}
				x2={chart.x(m.month)}
				y1={PAD.top - 4}
				y2={H - PAD.bottom}
				class="stroke-slate-500 dark:stroke-slate-400"
				stroke-width="1"
				stroke-dasharray="2 3"
			/>
			{#if i === 0 || i === marks.length - 1}
				<text
					x={chart.x(m.month) + (anchor(i) === 'end' ? -4 : 4)}
					y={fs + 1}
					text-anchor={anchor(i)}
					class="fill-slate-700 text-(length:--fs) dark:fill-slate-200"
				>
					{m.names.join(' und ')}{i === marks.length - 1 ? ' in Rente' : ''}
				</text>
			{/if}
		{/each}
		{#each WEALTH_LINES as l (l.key)}
			<path
				d={chart.paths[l.key]}
				fill="none"
				class={l.cls}
				stroke-width="2"
				stroke-linejoin="round"
				stroke-dasharray={l.dash}
			/>
		{/each}
		{#each chart.years as year (year)}
			<text
				x={chart.x(`${year}-01`)}
				y={H - 6}
				text-anchor="middle"
				class="fill-slate-600 text-(length:--fs) tabular-nums dark:fill-slate-400"
			>
				{year}
			</text>
		{/each}
		{#if row}
			{@const ax = chart.x(row.month)}
			{@const bx = ax > (PAD.left + W - PAD.right) / 2 ? ax - TIP_W - 6 : ax + 6}
			<g pointer-events="none">
				<line
					x1={ax}
					x2={ax}
					y1={PAD.top}
					y2={H - PAD.bottom}
					class="stroke-slate-400 dark:stroke-slate-500"
					stroke-width="1"
				/>
				<rect
					x={bx}
					y={PAD.top + 2}
					width={TIP_W}
					height={1.6 * fs + WEALTH_LINES.length * ROW + 4}
					rx="4"
					class="fill-white stroke-slate-300 dark:fill-slate-900 dark:stroke-slate-600"
				/>
				<text
					x={bx + 6}
					y={PAD.top + 1.4 * fs}
					class="fill-slate-900 text-(length:--fs) font-semibold dark:fill-slate-100"
				>
					{monthShort(row.month)}
				</text>
				{#each WEALTH_LINES as l, k (l.key)}
					{@const ty = PAD.top + 2.7 * fs + k * ROW}
					<line
						x1={bx + 6}
						x2={bx + 18}
						y1={ty - 0.3 * fs}
						y2={ty - 0.3 * fs}
						class={l.cls}
						stroke-width="2"
						stroke-dasharray={l.dash}
					/>
					<text x={bx + 22} y={ty} class="fill-slate-700 text-(length:--fs) dark:fill-slate-200">
						{l.name}
					</text>
					<text
						x={bx + TIP_W - 6}
						y={ty}
						text-anchor="end"
						class="fill-slate-900 text-(length:--fs) font-semibold tabular-nums dark:fill-slate-100"
					>
						{formatEuro(Math.round(row[l.key] / 100_000) * 100_000, { whole: true })}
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
				if (e.pointerType === 'mouse') active = null;
			}}
		/>
	</svg>
</div>

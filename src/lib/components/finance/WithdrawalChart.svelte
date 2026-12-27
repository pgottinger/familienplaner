<!--
	Entnahmeplan eines Depots (Issue #156): Kapital je Variante über 30 Jahre ab Beginn der
	Entnahme in heutiger Kaufkraft – kein Verzehr (bleibt etwa gleich) und Verzehr über 15 bis 30 Jahre (fällt auf
	0). Jede Linie hat eigene Farbe und Strichart (Bedeutung nicht nur über Farbe). Tippen oder
	Zeigen zeigt die Werte des Monats; die Zahlen stehen zusätzlich in der Tabelle darunter.
	Geometrie in finance/charts.ts.
-->
<script lang="ts">
	import { formatEuro } from '#lib/finance/money.ts';
	import { monthShort } from '#lib/finance/months.ts';
	import { savingsFrame, withdrawalChart } from '#lib/finance/charts.ts';

	export interface WithdrawalLine {
		name: string;
		/** Kapital am Anfang jedes Monats (gleich lang wie `months`). */
		values: number[];
		cls: string;
		dash: string;
	}

	interface Props {
		months: string[];
		lines: WithdrawalLine[];
		/** Kapital zu Beginn (oberste Beschriftung der y-Achse). */
		startCents: number;
		/** Textalternative (Kapital zu Beginn, Entnahmen), T-242. */
		label: string;
	}

	let { months, lines, startCents, label }: Props = $props();

	let measured = $state(0);
	const { frame, fs } = $derived(savingsFrame(measured));
	const W = $derived(frame.width);
	const H = $derived(frame.height);
	const PAD = $derived(frame.pad);
	const TIP_W = $derived(15 * fs);
	const ROW = $derived(1.3 * fs);

	const chart = $derived(
		withdrawalChart(
			lines.map((l) => l.values),
			months.length,
			frame,
			startCents
		)
	);

	let active = $state<number | null>(null);
	function pick(e: PointerEvent & { currentTarget: SVGRectElement }) {
		const box = e.currentTarget.ownerSVGElement?.getBoundingClientRect();
		if (box) active = chart.indexAt(((e.clientX - box.left) / box.width) * W);
	}
	const rows = $derived(
		active === null
			? []
			: lines.map((l, k) => ({ ...l, k, v: l.values[active!] ?? null })).filter((r) => r.v !== null)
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
				class="fill-slate-500 text-(length:--fs) tabular-nums dark:fill-slate-400"
			>
				{formatEuro(v, { whole: true })}
			</text>
		{/each}
		{#each lines as l, k (l.name)}
			<path
				d={chart.paths[k]}
				fill="none"
				class={l.cls}
				stroke-width="2"
				stroke-dasharray={l.dash}
			/>
		{/each}
		{#each chart.ticks as i (i)}
			<text
				x={chart.x(i)}
				y={H - 6}
				text-anchor={i === 0 ? 'start' : i === months.length - 1 ? 'end' : 'middle'}
				class="fill-slate-500 text-(length:--fs) dark:fill-slate-400"
			>
				{monthShort(months[i])}
			</text>
		{/each}
		{#if active !== null && rows.length}
			{@const ax = chart.x(active)}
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
					{monthShort(months[active])}
				</text>
				{#each rows as r, k (r.k)}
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
						{formatEuro(r.v, { whole: true })}
					</text>
				{/each}
			</g>
		{/if}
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

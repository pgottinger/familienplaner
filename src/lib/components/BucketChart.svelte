<!--
	Verlauf als Säulendiagramm (Wochen oder Monate) mit Tooltip und Tabellenansicht.
	Gezeichnet wird die erste Reihe (einfarbig teal-600, direkte Beschriftung statt Legende);
	weitere Reihen erscheinen nur in Tooltip und Tabelle.
-->
<script lang="ts">
	interface Props {
		/** `values[i]` gehört zu `series[i]`. */
		buckets: { start: string; values: number[] }[];
		granularity: 'week' | 'month';
		/** Spaltennamen der Reihen, z. B. ["Einkäufe", "Artikel"]. */
		series: string[];
		/** Beschreibung für Screenreader, z. B. „Erledigte Todos pro Woche“. */
		label: string;
	}

	let { buckets, granularity, series, label }: Props = $props();

	const dayFmt = new Intl.DateTimeFormat('de-DE', {
		day: 'numeric',
		month: 'numeric',
		timeZone: 'UTC'
	});
	const monthFmt = new Intl.DateTimeFormat('de-DE', { month: 'short', timeZone: 'UTC' });
	const longMonthFmt = new Intl.DateTimeFormat('de-DE', {
		month: 'long',
		year: 'numeric',
		timeZone: 'UTC'
	});
	const parse = (day: string) => new Date(`${day}T00:00:00Z`);

	/** Kurze Achsenbeschriftung eines Abschnitts. */
	const short = (start: string) =>
		granularity === 'week' ? dayFmt.format(parse(start)) : monthFmt.format(parse(start));
	/** Ausführliche Beschriftung für Tooltip und Tabelle. */
	function long(start: string): string {
		if (granularity === 'month') return longMonthFmt.format(parse(start));
		const end = new Date(parse(start).getTime() + 6 * 864e5);
		return `Woche ${dayFmt.format(parse(start))}–${dayFmt.format(end)}`;
	}

	const max = $derived(Math.max(1, ...buckets.map((b) => b.values[0])));
	/** Nur jede n-te Achsenbeschriftung zeigen, damit nichts überlappt. */
	const every = $derived(Math.ceil(buckets.length / 7));
	const pct = (value: number) => `${Math.max(2, (value / max) * 100)}%`;
</script>

<div class="relative pt-5">
	<div
		class="flex h-36 items-end gap-1 border-b border-slate-300 dark:border-slate-700"
		role="img"
		aria-label="{label}, Werte in der Tabelle darunter"
	>
		{#each buckets as b (b.start)}
			<div class="group relative flex h-full flex-1 items-end justify-center">
				{#if b.values[0] > 0}
					<div class="w-full max-w-8 rounded-t bg-teal-600" style:height={pct(b.values[0])}></div>
				{/if}
				<span
					class="pointer-events-none absolute bottom-full z-10 mb-1 hidden w-max max-w-48 rounded-lg bg-slate-900 px-2 py-1 text-xs text-white shadow group-hover:block dark:bg-slate-100 dark:text-slate-900"
				>
					{long(b.start)}: {series.map((s, i) => `${b.values[i]} ${s}`).join(', ')}
				</span>
			</div>
		{/each}
	</div>
	<span class="absolute top-0 left-0 text-xs text-slate-500 tabular-nums dark:text-slate-400">
		max. {max}
	</span>
	<div class="mt-1 flex gap-1 text-[0.65rem] text-slate-500 dark:text-slate-400">
		{#each buckets as b, i (b.start)}
			<span class="flex-1 text-center tabular-nums">
				{i % every === 0 || i === buckets.length - 1 ? short(b.start) : ''}
			</span>
		{/each}
	</div>
</div>

<details class="text-sm">
	<summary class="min-h-11 cursor-pointer content-center ui-link">Als Tabelle anzeigen</summary>
	<table class="mt-2 w-full text-left">
		<thead class="text-slate-500 dark:text-slate-400">
			<tr>
				<th class="py-1 font-medium">{granularity === 'week' ? 'Woche' : 'Monat'}</th>
				{#each series as s (s)}
					<th class="py-1 text-right font-medium">{s}</th>
				{/each}
			</tr>
		</thead>
		<tbody class="tabular-nums">
			{#each buckets as b (b.start)}
				<tr class="border-t border-slate-200 dark:border-slate-800">
					<td class="py-1">{long(b.start)}</td>
					{#each b.values as v, i (i)}
						<td class="py-1 text-right">{v}</td>
					{/each}
				</tr>
			{/each}
		</tbody>
	</table>
</details>

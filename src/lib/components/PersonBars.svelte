<!--
	Anteil je Person als Balkenliste (Avatar, Name, Zahl, einfarbiger Balken teal-600).
	Wie in der Einkaufsstatistik: direkte Beschriftung, keine Legende.
-->
<script lang="ts">
	import Avatar from './Avatar.svelte';

	interface Props {
		items: { id: string; name: string; farbe: string; kuerzel: string; count: number }[];
		/** Beschriftung der Zahl, z. B. `(n) => n === 1 ? 'Todo' : 'Todos'`. */
		unit: (n: number) => string;
		/** Optionaler Zusatz hinter der Zahl, z. B. „· 2 übernommen“. */
		detail?: (id: string) => string;
	}

	let { items, unit, detail }: Props = $props();

	const max = $derived(Math.max(1, ...items.map((i) => i.count)));
	const pct = (value: number) => `${Math.max(2, (value / max) * 100)}%`;
</script>

<ul class="space-y-3">
	{#each items as p (p.id)}
		<li class="flex items-center gap-3">
			<Avatar person={p} size="sm" />
			<div class="min-w-0 flex-1">
				<div class="flex items-baseline justify-between gap-3">
					<span class="truncate font-medium">{p.name}</span>
					<span class="shrink-0 text-sm tabular-nums">
						<span class="font-semibold">{p.count}</span>
						{unit(p.count)}{detail?.(p.id) ?? ''}
					</span>
				</div>
				<div class="mt-1 h-2" aria-hidden="true">
					<div class="h-full rounded-r bg-teal-600" style:width={pct(p.count)}></div>
				</div>
			</div>
		</li>
	{/each}
</ul>

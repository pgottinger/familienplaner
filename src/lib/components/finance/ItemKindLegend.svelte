<!-- Legende zu den Zeichen im Plan: Einnahme, Ausgabe, Umbuchung. -->
<script lang="ts">
	import { ITEM_KIND_LABELS, ITEM_KINDS } from '#lib/finance/plan.ts';
	import ItemKindBadge from './ItemKindBadge.svelte';
</script>

<ul
	class="flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-600 dark:text-slate-400"
	aria-label="Zeichen"
>
	{#each ITEM_KINDS as kind (kind)}
		<li class="flex items-center gap-1.5">
			<ItemKindBadge {kind} decorative />
			{ITEM_KIND_LABELS[kind]}
		</li>
	{/each}
</ul>

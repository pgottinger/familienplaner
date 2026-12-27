<!-- Anteile der Kontoarten am Vermögen als Balken (Issue #184). Nur Zierde: Die Zahlen
     stehen in der Liste daneben, mit denselben Farbfeldern. -->
<script lang="ts">
	import type { AccountGroupKey } from '#lib/finance/accounts.ts';
	import { GROUP_COLORS } from './account-colors.ts';

	let { groups }: { groups: { key: AccountGroupKey; share: number | null }[] } = $props();
	const shown = $derived(groups.filter((g) => g.share));
</script>

{#if shown.length > 1}
	<div class="flex h-4 gap-0.5 overflow-hidden rounded" aria-hidden="true">
		{#each shown as g (g.key)}
			<div class={GROUP_COLORS[g.key]} style="flex: {g.share} 1 0%"></div>
		{/each}
	</div>
{/if}

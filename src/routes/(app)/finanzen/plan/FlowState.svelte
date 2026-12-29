<!-- Was auf einem Konto im Monat bleibt (Geldfluss): „frei“ beim Hauptkonto, „fehlen“ als Plakette. -->
<script lang="ts">
	import { formatEuro } from '#lib/finance/money.ts';

	let { net, isMain }: { net: number; isMain: boolean } = $props();
	const amount = $derived(formatEuro(net, { symbol: false, plus: !isMain }));
</script>

{#if net < 0}
	<span
		class="inline-block rounded-full bg-red-100 px-2 py-0.5 text-[0.8125rem] font-semibold text-red-800 tabular-nums dark:bg-red-950 dark:text-red-300"
	>
		fehlen {formatEuro(-net)}
	</span>
{:else}
	<span class="block text-[0.8125rem] font-semibold text-teal-800 tabular-nums dark:text-teal-200">
		{net === 0 ? 'geht genau auf' : isMain ? `frei ${amount} im Monat` : `${amount} im Monat`}
	</span>
{/if}

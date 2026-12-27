<!--
	Betrag mit Vorzeichen (U-4): Minus als Zeichen, Farbe nur zusätzlich. `tone` färbt
	negative Beträge rot und – mit `positive` – positive grün.
-->
<script lang="ts">
	import type { ClassValue } from 'svelte/elements';
	import { formatEuro } from '#lib/finance/money.ts';

	interface Props {
		cents: number;
		symbol?: boolean;
		plus?: boolean;
		whole?: boolean;
		tone?: boolean;
		positive?: boolean;
		class?: ClassValue;
	}

	let {
		cents,
		symbol = false,
		plus = false,
		whole = false,
		tone = true,
		positive = false,
		class: className
	}: Props = $props();
</script>

<span
	class={[
		'tabular-nums',
		tone && cents < 0 && 'text-red-700 dark:text-red-400',
		tone && positive && cents > 0 && 'text-green-800 dark:text-green-400',
		className
	]}
>
	{formatEuro(cents, { symbol, plus, whole })}
</span>

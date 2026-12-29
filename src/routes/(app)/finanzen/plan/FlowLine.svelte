<!-- Beschriftung einer Kante: Name mit Unterzeile, rechts der Betrag mit Vorzeichen. -->
<script lang="ts">
	import type { ClassValue } from 'svelte/elements';
	import { formatEuro } from '#lib/finance/money.ts';
	import type { ItemKind } from '#lib/finance/plan.ts';

	interface Props {
		kind: ItemKind;
		name: string;
		/** Ohne Vorzeichen; Einnahmen bekommen „+“, Ausgaben „−“. */
		cents: number;
		/** Unter dem Namen (Buchungstag, Gegenkonto). */
		sub?: string;
		/** Unter dem Betrag (Anzahl der Posten). */
		note?: string;
		/** Nur vorgelesen: von welchem oder auf welches Konto. */
		context?: string;
		href: string;
		style?: string;
		class?: ClassValue;
	}

	let { kind, name, cents, sub, note, context, href, style, class: className }: Props = $props();

	const TONE = {
		income: 'text-green-800 dark:text-green-400',
		expense: 'text-rose-800 dark:text-rose-300',
		transfer: 'text-sky-800 dark:text-sky-300'
	} as const;
	const amount = $derived(
		formatEuro(kind === 'expense' ? -cents : cents, { symbol: false, plus: kind === 'income' })
	);
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- Pfade aus resolve(), nur Query ergänzt -->
<a
	{href}
	{style}
	title={name}
	class={[
		'flex min-h-11 items-center justify-between gap-2 rounded-lg text-sm leading-[1.125rem] hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-teal-600 dark:hover:bg-slate-800',
		className
	]}
>
	<span class="min-w-0">
		<span class={[sub ? 'line-clamp-1' : 'line-clamp-2', 'break-words']}>{name}</span>
		{#if sub}
			<span class="line-clamp-1 text-xs text-slate-600 dark:text-slate-400">{sub}</span>
		{/if}
		{#if context}<span class="sr-only">{context}</span>{/if}
	</span>
	<span class="shrink-0 text-right whitespace-nowrap tabular-nums">
		<span class={['block font-semibold', TONE[kind]]}>{amount}</span>
		{#if note}<span class="block text-xs text-slate-600 dark:text-slate-400">{note}</span>{/if}
	</span>
</a>

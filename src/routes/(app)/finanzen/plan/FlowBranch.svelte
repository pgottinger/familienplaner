<!-- Zeile, die von einem Konto darüber abzweigt: Linie mit Pfeil links, Inhalt rechts. -->
<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		kind: 'income' | 'expense' | 'transfer';
		/** Dicke des Abzweigs in Pixeln. */
		width: number;
		/** Farbe der senkrechten Linie, wenn verschiedene Arten daran hängen. */
		trunk?: string;
		children: Snippet;
	}

	let { kind, width, trunk, children }: Props = $props();

	const COLORS = {
		income: { line: 'bg-green-600/45', head: 'border-l-green-700 dark:border-l-green-400' },
		expense: { line: 'bg-rose-500/45', head: 'border-l-rose-700 dark:border-l-rose-400' },
		transfer: { line: 'bg-sky-500/45', head: 'border-l-sky-700 dark:border-l-sky-400' }
	} as const;
</script>

<div class="group/branch relative pl-11">
	<span
		aria-hidden="true"
		class={[
			'absolute top-0 left-4 h-full w-0.5 group-last/branch:h-1/2',
			trunk ?? COLORS[kind].line
		]}
	></span>
	<span
		aria-hidden="true"
		class={['absolute top-1/2 left-4.5 w-3.5 -translate-y-1/2', COLORS[kind].line]}
		style="height: {width}px"
	></span>
	<span
		aria-hidden="true"
		class={[
			'absolute top-1/2 left-8 -translate-y-1/2 border-y-[5px] border-l-8 border-y-transparent',
			COLORS[kind].head
		]}
	></span>
	{@render children()}
</div>

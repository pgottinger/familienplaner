<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		title: string;
		/** Links vor dem Titel, z. B. der Menü-Knopf am Handy. */
		leading?: Snippet;
		/** Rechter Bereich, z. B. Avatar-Menü oder Aktions-Buttons. */
		actions?: Snippet;
		/** Feste Zeile unter dem Titel, z. B. Hinweis auf die Anmeldung am Familiengerät. */
		notice?: Snippet;
	}

	let { title, leading, actions, notice }: Props = $props();
</script>

<header
	class="sticky top-0 z-20 border-b border-slate-200 bg-white/90 pt-safe backdrop-blur dark:border-slate-800 dark:bg-slate-900/90 print:hidden"
>
	<div class="flex h-14 items-center gap-3 px-safe">
		{@render leading?.()}
		<h1 class="min-w-0 flex-1 truncate text-lg font-semibold">{title}</h1>
		{@render actions?.()}
	</div>
	{@render notice?.()}
</header>

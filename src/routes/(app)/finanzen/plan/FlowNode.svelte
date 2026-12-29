<!-- Konto als Knoten im Geldfluss: Name, Beschreibung und was bleibt. Ein Tipp zeigt nur dieses Konto. -->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { ClassValue } from 'svelte/elements';
	import FlowState from './FlowState.svelte';

	interface Props {
		account: { name: string; description: string; isMain: boolean };
		/** Fehlt beim Quellkonto eines einzelnen Kontos. */
		net?: number;
		href: string;
		style?: string;
		class?: ClassValue;
		/** Zusatz rechts oben (Betrag der Umbuchung am Handy). */
		badge?: Snippet;
	}

	let { account, net, href, style, class: className, badge }: Props = $props();
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- Pfade aus resolve(), nur Query ergänzt -->
<a
	{href}
	{style}
	title={account.description || undefined}
	class={[
		'flex min-h-11 flex-col justify-center rounded-xl px-3 py-2 shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600',
		account.isMain
			? 'border-2 border-teal-700 bg-teal-50 hover:bg-teal-100 dark:border-teal-500 dark:bg-teal-950 dark:hover:bg-teal-900'
			: 'border border-slate-400 bg-white hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-900 dark:hover:bg-slate-800',
		className
	]}
>
	<span class="flex items-center gap-2">
		<span class="line-clamp-2 min-w-0 flex-1 leading-5 font-semibold break-words">
			{account.name}
		</span>
		{@render badge?.()}
	</span>
	{#if account.description}
		<span
			class="line-clamp-2 shrink-0 text-[0.8125rem] leading-4 text-slate-600 dark:text-slate-400"
		>
			{account.description}
		</span>
	{/if}
	{#if net !== undefined}
		<span class="mt-1"><FlowState {net} isMain={account.isMain} /></span>
	{/if}
</a>

<!--
	Menüpunkt „Statistik“ (Issue #28): Familienwertung und die Statistiken der Bereiche
	unter einem Dach. Die Tabs behalten den gewählten Zeitraum (`?zeitraum=`) bei.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';

	let { children }: { children: Snippet } = $props();

	const tabs = [
		{ label: 'Wertung', href: resolve('/(app)/statistik') },
		{ label: 'Einkauf', href: resolve('/(app)/statistik/einkauf') },
		{ label: 'Todos', href: resolve('/(app)/statistik/todos') },
		{ label: 'Aufgaben', href: resolve('/(app)/statistik/aufgaben') },
		{ label: 'Essen', href: resolve('/(app)/statistik/essen') }
	];

	const period = $derived(page.url.searchParams.get('zeitraum'));
	/** Wertung hat keinen Zeitraum; die übrigen Tabs übernehmen ihn. */
	const hrefOf = (href: string, i: number) =>
		i > 0 && period ? `${href}?zeitraum=${encodeURIComponent(period)}` : href;
</script>

<div class="mx-auto max-w-xl space-y-6 lg:max-w-none">
	<nav
		aria-label="Statistik-Bereiche"
		class="flex overflow-x-auto rounded-xl bg-slate-200/70 p-1 lg:max-w-2xl dark:bg-slate-800"
	>
		{#each tabs as tab, i (tab.href)}
			{@const active = page.url.pathname === tab.href}
			<!-- eslint-disable svelte/no-navigation-without-resolve -- href oben mit resolve() gebaut -->
			<a
				href={hrefOf(tab.href, i)}
				aria-current={active ? 'page' : undefined}
				data-sveltekit-reset="false"
				class={[
					'flex min-h-10 flex-1 items-center justify-center rounded-lg px-1.5 text-sm font-semibold whitespace-nowrap',
					active
						? 'bg-white text-teal-800 shadow-sm dark:bg-slate-950 dark:text-teal-200'
						: 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
				]}
			>
				{tab.label}
			</a>
			<!-- eslint-enable svelte/no-navigation-without-resolve -->
		{/each}
	</nav>

	{@render children()}
</div>

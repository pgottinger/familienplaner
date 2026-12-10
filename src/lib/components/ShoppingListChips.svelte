<script lang="ts">
	import { resolve } from '$app/paths';
	import Icon from './Icon.svelte';

	interface Props {
		lists: { id: string; name: string; openCount: number }[];
		activeId: string;
		/** Formular „Neue Liste“ ist offen. */
		creating: boolean;
		/**
		 * Kein Netz: Listen per vollständigem Seitenaufruf öffnen (dann liefert der
		 * Service Worker den gespeicherten Stand), „Neue Liste“ deaktivieren.
		 */
		offline?: boolean;
	}

	let { lists, activeId, creating, offline = false }: Props = $props();

	let active: HTMLAnchorElement | undefined = $state();

	// Bei vielen Listen den aktiven Chip in den sichtbaren Bereich holen.
	$effect(() => {
		void activeId;
		active?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
	});

	const chip =
		'flex h-10 shrink-0 items-center gap-1.5 rounded-full border px-4 text-sm font-medium whitespace-nowrap transition-colors';
</script>

<!-- Horizontal scrollbar; negativer Rand, damit Chips bis an den Bildschirmrand laufen. -->
<nav aria-label="Einkaufslisten" class="-mx-4 [scrollbar-width:none] overflow-x-auto">
	<ul class="flex w-max gap-2 px-4 py-1">
		{#each lists as list (list.id)}
			{@const isActive = list.id === activeId}
			<li>
				{#if isActive}
					<a
						bind:this={active}
						href={resolve('/(app)/einkauf/[id]', { id: list.id })}
						aria-current="page"
						class="{chip} border-teal-700 bg-teal-700 text-white dark:border-teal-500 dark:bg-teal-600"
					>
						{list.name}
						{#if list.openCount > 0}
							<span class="rounded-full bg-white/20 px-1.5 text-xs font-semibold">
								{list.openCount}
							</span>
						{/if}
					</a>
				{:else}
					<a
						href={resolve('/(app)/einkauf/[id]', { id: list.id })}
						data-sveltekit-reload={offline ? '' : undefined}
						class="{chip} border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
					>
						{list.name}
						{#if list.openCount > 0}
							<span
								class="rounded-full bg-slate-100 px-1.5 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300"
							>
								{list.openCount}
							</span>
						{/if}
					</a>
				{/if}
			</li>
		{/each}
		<li>
			{#if offline}
				<span
					class="{chip} cursor-not-allowed border-dashed border-slate-300 text-slate-400 dark:border-slate-700 dark:text-slate-600"
					title="Offline nicht möglich"
				>
					<Icon name="plus" class="size-4" strokeWidth={2.5} />
					Neue Liste
				</span>
			{:else}
				<a
					href={creating
						? resolve('/(app)/einkauf/[id]', { id: activeId })
						: resolve('/(app)/einkauf/[id]?neu', { id: activeId })}
					aria-expanded={creating}
					class="{chip} border-dashed border-slate-300 text-teal-700 hover:bg-teal-50 dark:border-slate-600 dark:text-teal-300 dark:hover:bg-teal-950"
				>
					<Icon name="plus" class="size-4" strokeWidth={2.5} />
					Neue Liste
				</a>
			{/if}
		</li>
	</ul>
</nav>

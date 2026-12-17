<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { OFFLINE_OFF, connection } from '#lib/connection.svelte.ts';
	import Icon from './Icon.svelte';
	import { isActive, type NavItem } from './nav.ts';

	/**
	 * Sammelpunkt „Mehr“ (drei Punkte) der Tab-Leiste am Handy: zeigt die Menüpunkte,
	 * die nach den ersten sechs keinen Platz mehr haben (Issue #57). `<details>`
	 * funktioniert auch ohne JavaScript; mit JS schließt es bei Navigation, Klick
	 * außerhalb und Escape (wie das Benutzermenü).
	 */
	interface Props {
		items: NavItem[];
	}

	let { items }: Props = $props();

	let open = $state(false);
	let menu: HTMLDetailsElement | undefined = $state();

	const active = $derived(items.some((item) => isActive(item.href, page.url.pathname)));

	$effect(() => {
		void page.url.pathname;
		open = false;
	});

	function onWindowClick(event: MouseEvent) {
		if (open && menu && !menu.contains(event.target as Node)) open = false;
	}

	function onKeydown(event: KeyboardEvent) {
		if (open && event.key === 'Escape') open = false;
	}
</script>

<svelte:window onclick={onWindowClick} onkeydown={onKeydown} />

<details bind:this={menu} bind:open class="relative h-full">
	<summary
		class={[
			'flex h-full cursor-pointer list-none flex-col items-center justify-center gap-0.5 text-[0.65rem] font-medium [&::-webkit-details-marker]:hidden',
			active || open ? 'text-teal-700 dark:text-teal-300' : 'text-slate-500 dark:text-slate-400'
		]}
		aria-label="Mehr: {items.map((i) => i.label).join(', ')}"
	>
		<span
			class={[
				'flex h-7 w-11 items-center justify-center rounded-full transition-colors',
				(active || open) && 'bg-teal-50 dark:bg-teal-950'
			]}
		>
			<Icon name="more" class="size-6" strokeWidth={3} />
		</span>
		<span class="short:sr-only">Mehr</span>
	</summary>
	<ul
		class="absolute right-1 bottom-full mb-2 w-56 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-lg dark:border-slate-700 dark:bg-slate-800"
	>
		{#each items as item (item.href)}
			{@const current = isActive(item.href, page.url.pathname)}
			{@const off = !connection.reachable && !item.offline}
			<li
				class={[off && OFFLINE_OFF]}
				inert={off}
				title={off ? 'Offline nicht verfügbar' : undefined}
			>
				<a
					href={resolve(item.route)}
					aria-current={current ? 'page' : undefined}
					class={[
						'flex items-center gap-3 px-4 py-3 font-medium',
						current
							? 'bg-teal-50 text-teal-800 dark:bg-teal-950 dark:text-teal-200'
							: 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-700'
					]}
				>
					<Icon name={item.icon} class="size-5" strokeWidth={current ? 2.5 : 2} />
					{item.label}
				</a>
			</li>
		{/each}
	</ul>
</details>

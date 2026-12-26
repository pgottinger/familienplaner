<!--
	Menüpunkte untereinander – für die Seitenleiste und das Menü am Handy (Issue #132).
	Ohne Verbindung sind Punkte ausgegraut, die nur online gehen (Issue #32).
-->
<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { OFFLINE_OFF, connection } from '#lib/connection.svelte.ts';
	import Icon from './Icon.svelte';
	import { isActive, type NavItem } from './nav.ts';

	interface Props {
		items: NavItem[];
		/** Nur Symbole; der Name steht als Tooltip und für Screenreader da. */
		collapsed?: boolean;
		class?: string;
	}

	let { items, collapsed = false, class: className = '' }: Props = $props();
</script>

<ul class={['flex flex-col', className]}>
	{#each items as item (item.href)}
		{@const active = isActive(item.href, page.url.pathname)}
		{@const off = !connection.reachable && !item.offline}
		<li
			class={[off && OFFLINE_OFF]}
			inert={off}
			title={off ? 'Offline nicht verfügbar' : undefined}
		>
			<a
				href={resolve(item.route)}
				aria-current={active ? 'page' : undefined}
				title={collapsed ? item.label : undefined}
				class={[
					'flex min-h-11 items-center gap-3 rounded-lg px-3 py-2 font-medium focus-visible:outline-2 focus-visible:outline-teal-600 short:md:min-h-9 short:md:justify-center',
					collapsed && 'justify-center',
					active
						? 'bg-teal-50 text-teal-800 dark:bg-teal-950 dark:text-teal-200'
						: 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
				]}
			>
				<Icon name={item.icon} class="size-5 shrink-0" strokeWidth={active ? 2.5 : 2} />
				<span class={collapsed ? 'sr-only' : 'short:md:sr-only'}>{item.label}</span>
			</a>
		</li>
	{/each}
</ul>

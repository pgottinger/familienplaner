<script lang="ts">
	import { icons, type IconName } from './icons.ts';

	interface Props {
		name: IconName;
		/** Tailwind-Klassen, z. B. für Größe (Standard `size-6`). */
		class?: string;
		/** Strichstärke, z. B. 2.5 für aktive Tabs. */
		strokeWidth?: number;
		/** Zugänglicher Name; ohne Angabe ist das Icon dekorativ. */
		label?: string;
	}

	let { name, class: className = 'size-6', strokeWidth = 2, label }: Props = $props();
</script>

<svg
	xmlns="http://www.w3.org/2000/svg"
	viewBox="0 0 24 24"
	fill="none"
	stroke="currentColor"
	stroke-width={strokeWidth}
	stroke-linecap="round"
	stroke-linejoin="round"
	class={className}
	role={label ? 'img' : undefined}
	aria-label={label}
	aria-hidden={label ? undefined : 'true'}
>
	{#each icons[name] as d, i (i)}
		<path {d} />
	{/each}
</svg>

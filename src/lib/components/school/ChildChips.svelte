<!-- Auswahl des Kindes (Chips mit Avatar) für Stundenplan und Noten. -->
<script lang="ts">
	import Avatar from '#lib/components/Avatar.svelte';

	interface Props {
		options: { id: string; name: string; kuerzel: string; farbe: string }[];
		selected: string | null;
		/** Link für ein Kind (bereits aufgelöst, mit Query). */
		href: (id: string) => string;
	}

	let { options, selected, href }: Props = $props();
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- href kommt bereits aufgelöst -->
<nav aria-label="Kind auswählen" class="flex flex-wrap gap-2">
	{#each options as child (child.id)}
		<a
			href={href(child.id)}
			class={['ui-chip pl-1', child.id === selected ? 'ui-chip-on' : 'ui-chip-off']}
			aria-current={child.id === selected ? 'page' : undefined}
		>
			<Avatar person={child} size="sm" />
			{child.name}
		</a>
	{/each}
</nav>
<!-- eslint-enable svelte/no-navigation-without-resolve -->

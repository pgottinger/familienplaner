<script lang="ts">
	import type { Snippet } from 'svelte';
	import Icon from './Icon.svelte';

	interface Props {
		/** Bereits aufgelöster Pfad, z. B. `resolve('/(app)/einstellungen')`. */
		href: string;
		children: Snippet;
	}

	let { href, children }: Props = $props();
</script>

<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- href kommt bereits aufgelöst -->
<a {href} class="inline-flex items-center gap-1 text-sm ui-link">
	<Icon name="chevronRight" class="size-4 rotate-180" />
	{@render children()}
</a>

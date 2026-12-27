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

<!-- eslint-disable svelte/no-navigation-without-resolve -- href kommt bereits aufgelöst -->
<a {href} class="ui-link-tap pr-2 text-sm">
	<Icon name="chevronRight" class="size-4 rotate-180" />
	{@render children()}
</a>

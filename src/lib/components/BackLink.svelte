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
<!-- 44 px hoch zum Tippen; der negative Rand hält den Platz einer Textzeile. -->
<a {href} class="-my-3 inline-flex min-h-11 items-center gap-1 pr-2 text-sm ui-link">
	<Icon name="chevronRight" class="size-4 rotate-180" />
	{@render children()}
</a>

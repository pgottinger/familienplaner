<!--
	Karten der Statistikseiten: am Handy untereinander, auf großen Bildschirmen in 2 bzw.
	3 Spalten (wie die Startseite), ohne dass eine Karte umbricht.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';

	let { children }: { children: Snippet } = $props();
</script>

<div
	class="space-y-6 lg:columns-2 lg:gap-6 lg:space-y-0 2xl:columns-3 [&>*]:break-inside-avoid lg:[&>*]:mb-6"
>
	{@render children()}
</div>

<script lang="ts">
	import type { Snippet } from 'svelte';
	import { page } from '$app/state';
	import FinanceActivity from '#lib/components/finance/FinanceActivity.svelte';

	let { children }: { children: Snippet } = $props();
</script>

{#if page.route.id !== '/(app)/finanzen/freigabe'}
	<FinanceActivity />
{/if}
{@render children()}

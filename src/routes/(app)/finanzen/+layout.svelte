<script lang="ts">
	import { untrack, type Snippet } from 'svelte';
	import { page } from '$app/state';
	import { revealFirstError } from '#lib/first-error.ts';
	import FinanceActivity from '#lib/components/finance/FinanceActivity.svelte';

	let { children }: { children: Snippet } = $props();

	// Lehnt der Server ein Formular ab, liegt das Feld oft über dem Bildrand (der Knopf steht
	// unten): zum ersten Fehler blättern. Gilt für alle Formulare des Bereichs.
	$effect(() => {
		if (page.form && untrack(() => page.status) >= 400) {
			const frame = requestAnimationFrame(revealFirstError);
			return () => cancelAnimationFrame(frame);
		}
	});
</script>

{#if page.route.id !== '/(app)/finanzen/freigabe'}
	<FinanceActivity />
{/if}
{@render children()}

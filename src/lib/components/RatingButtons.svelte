<!--
	Eigene Bewertung eines Gerichts: gern wieder / geht so / nicht wieder.
	Erneutes Antippen der gewählten Bewertung nimmt sie zurück. Ohne JavaScript nutzbar.

	Familiengerät (`device`): Dort gibt es keine eigene Bewertung, die Knöpfe zeigen nie
	eine Auswahl. Beim Antippen fragt KioskShell „Wer bist du?“; der Server speichert für
	die gewählte Person – hat sie diese Stufe schon, nimmt er sie zurück (Issue #68).
-->
<script lang="ts">
	import { enhance } from '$app/forms';
	import Icon from './Icon.svelte';
	import type { IconName } from './icons.ts';
	import { RATING_LABELS, RATINGS, type Rating } from '#lib/meals/ratings.ts';

	interface Props {
		/** Form-Action, z. B. "?/rate". */
		action: string;
		current: Rating | null;
		recipeId: string;
		/** Kompakt (nur Icons mit Beschriftung darunter klein). */
		compact?: boolean;
		/** Am Familiengerät: Bewertung der gewählten Person umschalten. */
		device?: boolean;
	}

	let { action, current, recipeId, compact = false, device = false }: Props = $props();

	const icons: Record<Rating, IconName> = { gern: 'thumbUp', geht: 'meh', nicht: 'thumbDown' };
	const activeClass: Record<Rating, string> = {
		gern: 'border-green-600 bg-green-50 text-green-800 dark:border-green-500 dark:bg-green-950 dark:text-green-300',
		geht: 'border-slate-500 bg-slate-100 text-slate-800 dark:border-slate-400 dark:bg-slate-800 dark:text-slate-100',
		nicht:
			'border-red-600 bg-red-50 text-red-800 dark:border-red-500 dark:bg-red-950 dark:text-red-300'
	};
</script>

<form
	method="POST"
	{action}
	class="grid grid-cols-3 gap-2"
	use:enhance={() =>
		({ update }) =>
			update({ reset: false, invalidateAll: true })}
>
	<input type="hidden" name="recipeId" value={recipeId} />
	{#if device}<input type="hidden" name="toggle" value="1" />{/if}
	{#each RATINGS as r (r)}
		{@const active = !device && current === r}
		<button
			type="submit"
			name="rating"
			value={active ? '' : r}
			aria-pressed={active}
			title={active ? 'Bewertung zurücknehmen' : RATING_LABELS[r]}
			class={[
				'flex flex-col items-center justify-center gap-1 rounded-lg border px-1 text-sm font-medium transition-colors',
				compact ? 'min-h-11 py-1' : 'min-h-14 py-2',
				active
					? activeClass[r]
					: 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
			]}
		>
			<Icon name={icons[r]} class="size-5" strokeWidth={active ? 2.5 : 2} />
			<span class={compact ? 'text-xs' : ''}>{RATING_LABELS[r]}</span>
		</button>
	{/each}
</form>

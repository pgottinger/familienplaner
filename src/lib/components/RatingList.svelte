<!--
	Wer hat ein Gericht wie bewertet: Avatar, Name, Bewertung (Rezeptseite und
	„Wie war gestern …?“ auf dem Essensplan).
-->
<script lang="ts">
	import Avatar from './Avatar.svelte';
	import { RATING_LABELS, type Rating } from '#lib/meals/ratings.ts';

	interface Props {
		ratings: { personId: string; name: string; kuerzel: string; farbe: string; rating: Rating }[];
	}

	let { ratings }: Props = $props();

	const tone: Record<Rating, string> = {
		gern: 'text-green-700 dark:text-green-400',
		geht: 'text-slate-600 dark:text-slate-300',
		nicht: 'text-red-700 dark:text-red-400'
	};
</script>

{#if ratings.length > 0}
	<ul class="space-y-1.5">
		{#each ratings as o (o.personId)}
			<li class="flex items-center gap-2 text-sm">
				<Avatar person={o} size="sm" />
				<span class="min-w-0 flex-1 truncate">{o.name}</span>
				<span class={['font-medium', tone[o.rating]]}>{RATING_LABELS[o.rating]}</span>
			</li>
		{/each}
	</ul>
{/if}

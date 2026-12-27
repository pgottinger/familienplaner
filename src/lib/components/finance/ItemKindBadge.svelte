<!--
	Art eines Plan-Postens als Zeichen: ＋ Einnahme (grün), − Ausgabe (rot), ⇄ Umbuchung (blau).
	Das Zeichen unterscheidet, die Farbe kommt nur dazu; vorgelesen wird der Name der Art.
-->
<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import { ITEM_KIND_LABELS, type ItemKind } from '#lib/finance/plan.ts';

	interface Props {
		kind: ItemKind;
		/** In der Legende steht der Name daneben. */
		decorative?: boolean;
		class?: string;
	}

	let { kind, decorative = false, class: className }: Props = $props();

	const STYLES = {
		income: {
			icon: 'plus',
			cls: 'bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300'
		},
		expense: {
			icon: 'minus',
			cls: 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
		},
		transfer: { icon: 'swap', cls: 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300' }
	} as const;
</script>

<span
	class={[
		'inline-flex size-6 shrink-0 items-center justify-center rounded-full',
		STYLES[kind].cls,
		className
	]}
	title={decorative ? undefined : ITEM_KIND_LABELS[kind]}
>
	<Icon
		name={STYLES[kind].icon}
		class="size-4"
		strokeWidth={2.5}
		label={decorative ? undefined : ITEM_KIND_LABELS[kind]}
	/>
</span>

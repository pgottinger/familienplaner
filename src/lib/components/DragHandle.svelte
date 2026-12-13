<!--
	Griff zum Sortieren (links in der Zeile, siehe docs/ux-richtlinien.md).
	Ziehen mit Maus oder Finger, Pfeiltasten verschieben um eine Stelle.
	Nur mit JavaScript sinnvoll – daher erst nach dem Laden anzeigen (`mounted`).
-->
<script lang="ts">
	import type { Sortable } from '#lib/sortable.svelte.ts';
	import Icon from './Icon.svelte';

	interface Props {
		sorter: Sortable;
		/** Eintrag dieses Griffs. */
		id: string;
		/** Alle IDs der Liste in der angezeigten Reihenfolge. */
		ids: string[];
		/** Name des Eintrags für Screenreader. */
		label: string;
		/** Hinweis, warum Ziehen gerade nicht geht (z. B. offline). */
		disabledTitle?: string;
		class?: string;
	}

	let { sorter, id, ids, label, disabledTitle, class: className }: Props = $props();
	const enabled = $derived(sorter.canDrag(id));
</script>

<button
	type="button"
	onpointerdown={(e) => sorter.start(e, id, ids)}
	onkeydown={(e) => sorter.key(e, id, ids)}
	disabled={!enabled}
	aria-label="„{label}“ verschieben (Pfeiltasten)"
	title={enabled ? 'Ziehen zum Sortieren' : (disabledTitle ?? 'Nicht möglich')}
	class={[
		'flex w-8 shrink-0 cursor-grab touch-none items-center justify-center text-slate-400 select-none active:cursor-grabbing disabled:cursor-not-allowed disabled:opacity-30 dark:text-slate-500',
		className
	]}
>
	<Icon name="grip" class="size-5" strokeWidth={3} />
</button>

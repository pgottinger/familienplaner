<!--
	Sortierbare Liste nach den UX-Richtlinien („Sortieren per Ziehen“): Griff links, Ziehen
	fügt ein, Pfeiltasten am Griff; ohne JavaScript Pfeil-Knöpfe hoch/runter. Die Action
	`action` bekommt `id`, `beforeId` und `afterId` (wie bei den Wochenaufgaben).
-->
<script lang="ts" generics="T extends { id: string; label: string }">
	import { enhance } from '$app/forms';
	import { onMount, tick, type Snippet } from 'svelte';
	import { flip } from 'svelte/animate';
	import DragHandle from './DragHandle.svelte';
	import Icon from './Icon.svelte';
	import { DRAGGING_CLASS, Sortable } from '#lib/sortable.svelte.ts';
	import { moveId, neighboursAt } from '#lib/reorder.ts';

	interface Props {
		items: T[];
		/** Action zum Speichern der Reihenfolge, z. B. "?/reorder". */
		action: string;
		row: Snippet<[T]>;
		label: string;
		/** Klassen der Liste; Standard `ui-list` (eigene Karte). */
		class?: string;
	}

	let { items, action, row, label, class: className = 'ui-list' }: Props = $props();

	let mounted = $state(false);
	onMount(() => (mounted = true));
	let reorderForm: HTMLFormElement | undefined = $state();
	let reorderId = $state('');
	let reorderBefore = $state('');
	let reorderAfter = $state('');

	const sorter = new Sortable({
		onSave: (id, order) => {
			const n = neighboursAt(order, order.indexOf(id));
			reorderId = id;
			reorderBefore = n.beforeId;
			reorderAfter = n.afterId;
			void tick().then(() => reorderForm?.requestSubmit());
		}
	});

	const list = $derived(sorter.order(items, (i) => i.id));
	const ids = $derived(list.map((i) => i.id));
</script>

<form
	bind:this={reorderForm}
	method="POST"
	{action}
	class="hidden"
	use:enhance={() =>
		async ({ update }) => {
			await update({ reset: false });
			sorter.settled();
		}}
>
	<input type="hidden" name="id" value={reorderId} />
	<input type="hidden" name="beforeId" value={reorderBefore} />
	<input type="hidden" name="afterId" value={reorderAfter} />
</form>

<ul class={className} aria-label={label}>
	{#each list as item, i (item.id)}
		<li
			{...sorter.item(item.id)}
			animate:flip={{ duration: sorter.flipDuration }}
			class={['relative flex items-stretch', sorter.isDragging(item.id) && DRAGGING_CLASS]}
		>
			{#if mounted}
				<DragHandle {sorter} id={item.id} {ids} label={item.label} class="pl-1" />
			{:else}
				<div class="flex w-8 shrink-0 flex-col justify-center pl-1">
					{#each [{ to: i - 1, icon: 'chevronUp', text: 'nach oben' }, { to: i + 1, icon: 'chevronDown', text: 'nach unten' }] as const as m (m.icon)}
						{@const n = neighboursAt(moveId(ids, i, m.to), m.to)}
						<form method="POST" {action}>
							<input type="hidden" name="id" value={item.id} />
							<input type="hidden" name="beforeId" value={n.beforeId} />
							<input type="hidden" name="afterId" value={n.afterId} />
							<button
								type="submit"
								disabled={m.to < 0 || m.to >= ids.length}
								aria-label="„{item.label}“ {m.text}"
								class="flex h-9 w-7 items-center justify-center text-slate-500 disabled:opacity-30"
							>
								<Icon name={m.icon} class="size-5" />
							</button>
						</form>
					{/each}
				</div>
			{/if}
			<div class="min-w-0 flex-1">{@render row(item)}</div>
		</li>
	{/each}
</ul>

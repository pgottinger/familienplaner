<!--
	Sortierbare Zeilen einer Tabelle (Posten im Plan, ab Tablet) nach den UX-Richtlinien:
	Griff links in der ersten Zelle, Ziehen fügt ein, Pfeiltasten am Griff; ohne JavaScript
	Pfeil-Knöpfe hoch/runter. Wie `SortableList.svelte`, aber für `<tr>`: Im `<tbody>` darf
	kein verstecktes Formular stehen, daher sendet das Ziehen per `fetch` an die Action
	(`id`, `beforeId`, `afterId`) und lädt danach die Daten neu.
-->
<script lang="ts" generics="T extends { id: string; label: string }">
	import { applyAction, deserialize } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { onMount, type Snippet } from 'svelte';
	import { flip } from 'svelte/animate';
	import DragHandle from './DragHandle.svelte';
	import Icon from './Icon.svelte';
	import { DRAGGING_CLASS, Sortable } from '#lib/sortable.svelte.ts';
	import { moveId, neighboursAt } from '#lib/reorder.ts';

	interface Props {
		items: T[];
		/** Action zum Speichern der Reihenfolge, z. B. "?/reorder". */
		action: string;
		/** Inhalt der ersten Zelle (Zeilenkopf) neben dem Griff. */
		head: Snippet<[T]>;
		/** Übrige Zellen der Zeile. */
		cells: Snippet<[T]>;
		rowClass?: (item: T) => unknown;
		headClass?: string;
	}

	let { items, action, head, cells, rowClass, headClass }: Props = $props();

	let mounted = $state(false);
	onMount(() => (mounted = true));

	async function save(id: string, order: string[]) {
		const n = neighboursAt(order, order.indexOf(id));
		const body = new FormData();
		body.set('id', id);
		body.set('beforeId', n.beforeId);
		body.set('afterId', n.afterId);
		try {
			const res = await fetch(action, {
				method: 'POST',
				body,
				headers: { 'x-sveltekit-action': 'true' }
			});
			const result = deserialize(await res.text());
			if (result.type === 'success') await invalidateAll();
			await applyAction(result);
		} finally {
			sorter.settled();
		}
	}

	const sorter = new Sortable({ onSave: (id, order) => void save(id, order) });

	const list = $derived(sorter.order(items, (i) => i.id));
	const ids = $derived(list.map((i) => i.id));
</script>

{#each list as item, i (item.id)}
	<tr
		{...sorter.item(item.id)}
		animate:flip={{ duration: sorter.flipDuration }}
		class={[rowClass?.(item), sorter.isDragging(item.id) && DRAGGING_CLASS]}
	>
		<th scope="row" class={headClass}>
			<div class="flex items-center gap-1">
				{#if mounted}
					<DragHandle {sorter} id={item.id} {ids} label={item.label} class="-ml-2 min-h-11" />
				{:else}
					<div class="-ml-2 flex w-8 shrink-0 flex-col justify-center">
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
									class="flex h-6 w-7 items-center justify-center text-slate-500 disabled:opacity-30"
								>
									<Icon name={m.icon} class="size-5" />
								</button>
							</form>
						{/each}
					</div>
				{/if}
				<div class="min-w-0 flex-1">{@render head(item)}</div>
			</div>
		</th>
		{@render cells(item)}
	</tr>
{/each}

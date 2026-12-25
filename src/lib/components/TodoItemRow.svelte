<!--
	Eine Zeile eines Todos: Abhak-Button (große Tippfläche), Titel mit Fälligkeit,
	Avatare der Zuständigen; Antippen des Textes öffnet die Bearbeiten-Seite.
	Abhaken wird sofort angezeigt (optimistisch) und funktioniert auch ohne JavaScript.
-->
<script lang="ts">
	import { enhance } from '$app/forms';
	import Avatar from './Avatar.svelte';
	import TodoCheck from './TodoCheck.svelte';
	import { reopenLock, type Actor } from '#lib/score/undo.ts';

	type PersonRef = { id: string; name: string; kuerzel: string; farbe: string };

	interface Props {
		item: {
			id: string;
			title: string;
			note: string | null;
			due: { label: string; tone: 'overdue' | 'today' | 'soon' | 'later' } | null;
			assignees: PersonRef[];
			done: boolean;
			doneByName: string | null;
			doneById?: string | null;
		};
		/** Bereits aufgelöster Link zur Bearbeiten-Seite. */
		href: string;
		/** Ziel der Form Action, z. B. "?/toggle". */
		action?: string;
		/** Zusatzinfo, z. B. Listenname in „Meine Todos“. */
		context?: string;
		/** Überfällige Einträge farblich hinterlegen. */
		highlightOverdue?: boolean;
		/**
		 * Wer die Seite ansieht (Seitendaten mit `person` und `device`): Erledigt jemand
		 * anderes, dürfen nur diese Person und Eltern wieder öffnen (TM-06) – der Knopf ist
		 * dann gesperrt. Ohne Angabe entscheidet nur der Server.
		 */
		viewer?: { person: Actor | null; device: unknown };
	}

	let {
		item,
		href,
		action = '?/toggle',
		context,
		highlightOverdue = false,
		viewer
	}: Props = $props();

	const lockedHint = $derived(
		viewer && item.done && item.doneById
			? reopenLock({ id: item.doneById, name: item.doneByName ?? '' }, viewer)
			: null
	);

	/** Optimistischer Zustand bis zur Antwort des Servers. */
	let pending = $state<boolean | null>(null);
	const done = $derived(pending ?? item.done);
	const overdue = $derived(!done && item.due?.tone === 'overdue');
	const locked = $derived(done && !!lockedHint);

	const toneClass = {
		overdue: 'font-semibold text-red-600 dark:text-red-400',
		today: 'font-semibold text-amber-700 dark:text-amber-400',
		soon: 'text-teal-700 dark:text-teal-300',
		later: 'text-slate-500 dark:text-slate-400'
	};
</script>

<li class={['flex items-stretch', highlightOverdue && overdue && 'bg-red-50 dark:bg-red-950/40']}>
	<form
		method="POST"
		{action}
		class="flex shrink-0"
		use:enhance={() => {
			pending = !done;
			return async ({ update }) => {
				await update({ reset: false });
				pending = null;
			};
		}}
	>
		<input type="hidden" name="id" value={item.id} />
		<input type="hidden" name="done" value={done ? '0' : '1'} />
		<button
			type="submit"
			disabled={locked}
			title={locked ? lockedHint : undefined}
			class="group flex min-h-14 w-14 items-center justify-center focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-teal-600 disabled:cursor-not-allowed disabled:opacity-60"
			aria-label={locked
				? `„${item.title}“: ${lockedHint}`
				: done
					? `„${item.title}“ wieder öffnen`
					: `„${item.title}“ erledigt`}
		>
			<TodoCheck checked={done} />
		</button>
	</form>
	<!-- eslint-disable svelte/no-navigation-without-resolve -- href kommt bereits aufgelöst -->
	<a
		{href}
		class="flex min-w-0 flex-1 items-center gap-3 py-3 pr-4 hover:bg-slate-50 dark:hover:bg-slate-800/60"
	>
		<span class="min-w-0 flex-1">
			<span
				class={[
					'block break-words',
					done && 'text-slate-500 line-through decoration-slate-400 dark:text-slate-400'
				]}
			>
				{item.title}
			</span>
			{#if context || item.due || item.note || (done && item.doneByName)}
				<span class="mt-0.5 flex flex-wrap gap-x-2 text-sm text-slate-500 dark:text-slate-400">
					{#if item.due && !done}<span class={toneClass[item.due.tone]}>{item.due.label}</span>{/if}
					{#if context}<span class="truncate">{context}</span>{/if}
					{#if done && item.doneByName}<span>von {item.doneByName}</span>{/if}
					{#if item.note && !done}<span class="min-w-0 flex-1 truncate">{item.note}</span>{/if}
				</span>
			{/if}
		</span>
		{#if item.assignees.length > 0}
			<span class="flex shrink-0 -space-x-2" title={item.assignees.map((p) => p.name).join(', ')}>
				{#each item.assignees.slice(0, 3) as p (p.id)}
					<Avatar person={p} size="sm" class="ring-2 ring-white dark:ring-slate-900" />
				{/each}
				{#if item.assignees.length > 3}
					<span
						class="flex size-7 items-center justify-center rounded-full bg-slate-200 text-[0.7rem] font-semibold text-slate-700 ring-2 ring-white dark:bg-slate-700 dark:text-slate-200 dark:ring-slate-900"
					>
						+{item.assignees.length - 3}
					</span>
				{/if}
			</span>
			<span class="sr-only">Zuständig: {item.assignees.map((p) => p.name).join(', ')}</span>
		{/if}
	</a>
	<!-- eslint-enable svelte/no-navigation-without-resolve -->
</li>

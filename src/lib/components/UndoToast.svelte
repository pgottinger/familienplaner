<!--
	Hinweisleiste „… gelöscht – Rückgängig“ (siehe docs/ux-richtlinien.md, Abschnitt Löschen).
	Einzelne Einträge werden sofort gelöscht; die Leiste schickt die Daten zum
	Wiederherstellen als versteckte Felder an `action`.
	Mit JavaScript blendet sie sich nach 8 s aus, ohne JavaScript steht sie bis
	zur nächsten Aktion (sie kommt aus dem Ergebnis der Form Action).
-->
<script lang="ts">
	import { enhance, type SubmitFunction } from '$app/forms';

	type FieldValue = string | number | boolean | null | undefined;

	interface Props {
		/** Text der Meldung, z. B. „Milch“ gelöscht; null = keine Leiste. */
		message: string | null;
		/** Action zum Wiederherstellen, z. B. "?/restore". */
		action: string;
		/** Versteckte Felder fürs Wiederherstellen; Listen werden mehrfach gesendet. */
		fields: Record<string, FieldValue | string[]>;
		/** Eigene Behandlung beim Absenden (z. B. erst Offline-Warteschlange übertragen). */
		submit?: SubmitFunction;
	}

	let { message, action, fields, submit }: Props = $props();

	let hidden = $state(false);
	$effect(() => {
		// Jede neue Meldung (neues Ergebnis) zeigt die Leiste erneut für 8 s.
		void message;
		void fields;
		hidden = false;
		const timer = setTimeout(() => (hidden = true), 8000);
		return () => clearTimeout(timer);
	});

	const entries = $derived(
		Object.entries(fields).flatMap(([name, v]) =>
			(Array.isArray(v) ? v : [v]).map((value) => [name, value == null ? '' : String(value)])
		)
	);

	const onSubmit: SubmitFunction = (input) => {
		hidden = true;
		return submit?.(input);
	};
</script>

{#if message && !hidden}
	<!-- Über der Tab-Leiste (Handy) bzw. unten neben der Seitenleiste (Desktop). -->
	<div
		class="fixed inset-x-0 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-30 flex justify-center px-4 md:bottom-6 md:left-60"
	>
		<div
			role="status"
			class="flex w-full max-w-md items-center gap-3 rounded-xl bg-slate-900 py-2 pr-2 pl-4 text-white shadow-lg dark:bg-slate-100 dark:text-slate-900"
		>
			<span class="min-w-0 flex-1 truncate">{message}</span>
			<form method="POST" {action} use:enhance={onSubmit}>
				{#each entries as [name, value], i (i)}
					<input type="hidden" {name} {value} />
				{/each}
				<button
					type="submit"
					class="rounded-lg px-3 py-2 font-semibold text-teal-300 hover:bg-white/10 dark:text-teal-700 dark:hover:bg-slate-900/10"
				>
					Rückgängig
				</button>
			</form>
		</div>
	</div>
{/if}

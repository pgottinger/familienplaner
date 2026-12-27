<!--
	Kurze Hinweisleiste unten (docs/ux-richtlinien.md, Abschnitte Löschen und Rückmeldungen):
	Erfolgsmeldungen („Gespeichert.“) und „… gelöscht – Rückgängig“. Für Rückgängig
	schickt sie die Daten zum Wiederherstellen als versteckte Felder an `undo.action`.
	Mit JavaScript blendet sie sich nach 8 s aus, ohne JavaScript steht sie bis
	zur nächsten Aktion (sie kommt aus dem Ergebnis der Form Action).
-->
<script lang="ts">
	import { enhance, type SubmitFunction } from '$app/forms';
	import { page } from '$app/state';

	type FieldValue = string | number | boolean | null | undefined;

	interface Undo {
		/** Action zum Wiederherstellen, z. B. "?/restore". */
		action: string;
		/** Versteckte Felder fürs Wiederherstellen; Listen werden mehrfach gesendet. */
		fields: Record<string, FieldValue | string[]>;
		/** Eigene Behandlung beim Absenden (z. B. erst Offline-Warteschlange übertragen). */
		submit?: SubmitFunction;
	}

	interface Props {
		/** Text der Meldung, z. B. „Milch“ gelöscht; null = keine Leiste. */
		message: string | null;
		/** Mit Knopf „Rückgängig“. */
		undo?: Undo;
		/** Neuer Wert = Leiste erneut zeigen, auch bei gleichem Text (z. B. Zähler). */
		key?: unknown;
	}

	let { message, undo, key }: Props = $props();

	let hidden = $state(false);
	// Nach Inhalt vergleichen: Lädt die Seite nach einer Live-Meldung neu, ist es dieselbe Leiste.
	const undoKey = $derived(JSON.stringify(undo?.fields));
	$effect(() => {
		// Jede neue Meldung bzw. jedes neue Ergebnis zeigt die Leiste erneut für 8 s
		// (auch zweimal hintereinander „Gespeichert.“).
		void message;
		void key;
		void page.form;
		void page.url.search;
		void undoKey;
		hidden = false;
		const timer = setTimeout(() => (hidden = true), 8000);
		return () => clearTimeout(timer);
	});

	const entries = $derived(
		Object.entries(undo?.fields ?? {}).flatMap(([name, v]) =>
			(Array.isArray(v) ? v : [v]).map((value) => [name, value == null ? '' : String(value)])
		)
	);

	const onSubmit: SubmitFunction = (input) => {
		hidden = true;
		return undo?.submit?.(input);
	};
</script>

{#if message && !hidden}
	<!-- Unten, neben der Seitenleiste bzw. über der Leiste des Familiengeräts (Variablen der Hüllen). -->
	<div
		class="fixed right-0 bottom-[calc(var(--bottom-bar,0rem)+1.25rem+env(safe-area-inset-bottom))] left-(--sidebar,0px) z-30 flex justify-center px-4"
	>
		<div
			role="status"
			class="flex min-h-13 w-full max-w-md items-center gap-3 rounded-xl bg-slate-900 py-2 pr-2 pl-4 text-white shadow-lg dark:bg-slate-100 dark:text-slate-900"
		>
			<!-- Umbrechen statt abschneiden: „… gelöscht“ steht am Ende und muss lesbar bleiben. -->
			<span class="min-w-0 flex-1 break-words">{message}</span>
			{#if undo}
				<form method="POST" action={undo.action} use:enhance={onSubmit}>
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
			{/if}
		</div>
	</div>
{/if}

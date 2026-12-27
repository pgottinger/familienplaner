<!--
	Posten, der vor der Version endet (#154), drei Knöpfe als Symbole: Häkchen „übernehmen“
	verlängert ihn bis zum Ende der Version, Tauschpfeile „Nachfolger“ öffnen das Formular mit
	seinen Werten und ersetzen ihn beim Speichern, ✕ „nicht übernehmen“ nimmt ihn aus dieser
	Version (mit „Rückgängig“). Bewusst drei Aktionen je Zeile: Jeder Posten braucht genau eine
	Entscheidung.
-->
<script lang="ts">
	import { enhance } from '$app/forms';
	import Icon from '#lib/components/Icon.svelte';
	import { monthShort } from '#lib/finance/months.ts';

	interface Props {
		item: { id: string; name: string };
		/** Monat, bis zu dem „übernehmen“ verlängert. */
		until: string;
		/** Adresse einer Action der Plan-Seite. */
		action: (name: string) => string;
		/** Formular für den Nachfolger, mit Ansicht und Filter für den Rückweg. */
		successorHref: (id: string) => string;
	}

	let { item, until, action, successorHref }: Props = $props();
	/** Nur Symbole, 44 × 44 px. */
	const BTN = 'flex size-11 items-center justify-center rounded-lg';
</script>

<span class="inline-flex shrink-0 items-center">
	<form method="POST" action={action('extendItem')} use:enhance>
		<input type="hidden" name="id" value={item.id} />
		<button
			type="submit"
			class={[BTN, 'text-teal-700 hover:bg-teal-50 dark:text-teal-400 dark:hover:bg-teal-950']}
			aria-label="„{item.name}“ bis {monthShort(until)} übernehmen"
			title="Übernehmen (gilt danach bis {monthShort(until)})"
		>
			<Icon name="check" class="size-5" strokeWidth={2.5} />
		</button>
	</form>
	<!-- eslint-disable svelte/no-navigation-without-resolve -- Pfad aus resolve() der Seite -->
	<a
		href={successorHref(item.id)}
		class={[BTN, 'text-sky-700 hover:bg-sky-50 dark:text-sky-400 dark:hover:bg-sky-950']}
		aria-label="Nachfolger für „{item.name}“ anlegen"
		title="Nachfolger anlegen (neuer Posten mit diesen Werten ersetzt den bisherigen)"
	>
		<Icon name="swap" class="size-5" />
	</a>
	<form method="POST" action={action('skipItem')} use:enhance>
		<input type="hidden" name="id" value={item.id} />
		<button
			type="submit"
			class={[BTN, 'text-red-700 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950']}
			aria-label="„{item.name}“ nicht übernehmen"
			title="Nicht übernehmen (aus dieser Version entfernen)"
		>
			<Icon name="x" class="size-5" strokeWidth={2.5} />
		</button>
	</form>
</span>

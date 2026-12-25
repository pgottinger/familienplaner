<script lang="ts">
	import type { Component } from 'svelte';
	import type { HelpArea, HelpTopic } from './topics.ts';
	import HelpAufgaben from './HelpAufgaben.svelte';
	import HelpEinkauf from './HelpEinkauf.svelte';
	import HelpEinstellungen from './HelpEinstellungen.svelte';
	import HelpEssen from './HelpEssen.svelte';
	import HelpFinanzen from './HelpFinanzen.svelte';
	import HelpKalender from './HelpKalender.svelte';
	import HelpSchule from './HelpSchule.svelte';
	import HelpSparen from './HelpSparen.svelte';
	import HelpStart from './HelpStart.svelte';
	import HelpStatistik from './HelpStatistik.svelte';
	import HelpTodos from './HelpTodos.svelte';

	interface Props {
		topic: HelpTopic;
		/** Familiengerät: Hinweis auf „Wer bist du?“ anhängen. */
		kiosk?: boolean;
	}

	let { topic, kiosk = false }: Props = $props();

	const areas: Record<HelpArea, Component<{ key: string }>> = {
		start: HelpStart,
		kalender: HelpKalender,
		todos: HelpTodos,
		einkauf: HelpEinkauf,
		essen: HelpEssen,
		aufgaben: HelpAufgaben,
		statistik: HelpStatistik,
		schule: HelpSchule,
		sparen: HelpSparen,
		finanzen: HelpFinanzen,
		einstellungen: HelpEinstellungen
	};

	const Area = $derived(areas[topic.area]);
</script>

<Area key={topic.key} />

{#if kiosk && topic.key !== 'kiosk'}
	<h3>Am Familiengerät</h3>
	<p>
		Beim Abhaken, Übernehmen, Einkauf-Abschließen und Bewerten fragt die App
		<strong>„Wer bist du?“</strong> – tippe auf dein Bild. Eintragen und Ändern geht ohne Nachfrage.
	</p>
{/if}

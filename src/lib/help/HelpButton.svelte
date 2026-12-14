<!--
	Fragezeichen-Knopf mit der Hilfe zur aktuellen Seite (Issue #18). Das Fenster ist ein
	natives Popover: Öffnen, Schließen per ✕, Escape und Tipp daneben funktionieren auch
	ohne JavaScript. Mit JavaScript schließt es zusätzlich beim Seitenwechsel.
-->
<script lang="ts">
	import { page } from '$app/state';
	import Icon from '#lib/components/Icon.svelte';
	import HelpContent from './HelpContent.svelte';
	import { helpFor } from './topics.ts';

	interface Props {
		/** Familiengerät: eigene Startseiten-Hilfe und Hinweis auf „Wer bist du?“. */
		kiosk?: boolean;
		/** Klassen für den Knopf (Kopfzeile bzw. Leiste des Familiengeräts). */
		class?: string;
	}

	let { kiosk = false, class: className = '' }: Props = $props();

	const topic = $derived(helpFor(page.route.id, kiosk));

	let panel: HTMLElement | undefined = $state();

	$effect(() => {
		void page.url.pathname;
		if (panel?.matches(':popover-open')) panel.hidePopover();
	});
</script>

{#if topic}
	<button
		type="button"
		popovertarget="hilfe"
		aria-label="Hilfe zu dieser Seite"
		title="Hilfe"
		class={className}
	>
		<Icon name="help" class="size-6" />
	</button>

	<!-- Keine display-Klasse am Popover selbst: sonst bliebe es auch geschlossen sichtbar. -->
	<div
		bind:this={panel}
		id="hilfe"
		popover="auto"
		role="dialog"
		aria-labelledby="hilfe-titel"
		class="fixed inset-0 m-auto h-fit max-h-[calc(100dvh-2rem)] w-[min(36rem,calc(100vw-2rem))] overflow-y-auto overscroll-contain rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-xl backdrop:bg-slate-900/50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
	>
		<div
			class="sticky top-0 flex items-center gap-3 border-b border-slate-200 bg-white/95 py-2 pr-2 pl-5 backdrop-blur dark:border-slate-700 dark:bg-slate-900/95"
		>
			<Icon name="help" class="size-5 shrink-0 text-teal-700 dark:text-teal-300" />
			<h2 id="hilfe-titel" class="min-w-0 flex-1 truncate text-lg font-semibold">
				{topic.title}
			</h2>
			<button
				type="button"
				popovertarget="hilfe"
				popovertargetaction="hide"
				aria-label="Hilfe schließen"
				class="flex size-11 shrink-0 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
			>
				<Icon name="x" class="size-5" />
			</button>
		</div>
		<div
			class="px-5 pt-3 pb-5 text-[0.95rem] leading-relaxed text-slate-700 dark:text-slate-300 [&_h3]:mt-5 [&_h3]:font-semibold [&_h3]:text-slate-900 dark:[&_h3]:text-slate-100 [&_li]:mt-1 [&_ol]:mt-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:mt-2 [&_strong]:font-semibold [&_strong]:text-slate-900 dark:[&_strong]:text-slate-100 [&_table]:mt-2 [&_ul]:mt-2 [&_ul]:list-disc [&_ul]:pl-5"
		>
			<HelpContent {topic} {kiosk} />
		</div>
	</div>
{/if}

<!--
	„Demo-Modus“ in Seitenleiste, Menü am Handy und Menü am Avatar (Issue #222). Vor dem Start
	werden wartende Einkaufsänderungen übertragen; geht das nicht, startet die Demo nicht –
	sonst wären sie verloren. Danach löscht der Browser die gespeicherten echten Seiten. Ohne
	JavaScript schickt der Browser das Formular direkt ab.
-->
<script lang="ts">
	import { OFFLINE_OFF, connection } from '#lib/connection.svelte.ts';
	import { prepareDemoSwitch } from '#lib/shopping/offline.svelte.ts';
	import Icon from './Icon.svelte';

	interface Props {
		/** Stil des Knopfs, passend zur Umgebung. */
		class: string;
		iconClass?: string;
		/** Nur das Symbol zeigen (eingeklappte Seitenleiste). */
		iconOnly?: boolean;
	}

	let { class: className, iconClass = '', iconOnly = false }: Props = $props();

	let busy = $state(false);
	const off = $derived(!connection.reachable);

	async function start(event: SubmitEvent & { currentTarget: HTMLFormElement }) {
		event.preventDefault();
		const form = event.currentTarget;
		if (busy) return;
		busy = true;
		if (await prepareDemoSwitch()) {
			form.submit();
			return;
		}
		busy = false;
		alert(
			'Änderungen an der Einkaufsliste sind noch nicht übertragen. Die Demo startet erst, wenn sie gespeichert sind – bitte gleich noch einmal versuchen.'
		);
	}
</script>

<!-- Zurück-Taste nach dem Start: Die Seite kommt evtl. unverändert aus dem Speicher. -->
<svelte:window onpageshow={() => (busy = false)} />

<form method="POST" action="/demo?/start" onsubmit={start} class={[off && OFFLINE_OFF]} inert={off}>
	<button
		type="submit"
		disabled={busy}
		title={off ? 'Offline nicht möglich' : iconOnly ? 'Demo-Modus' : undefined}
		class={className}
	>
		<Icon name="demo" class="size-5 shrink-0 {iconClass}" />
		<span class={[iconOnly && 'sr-only']} aria-live="polite">
			{busy ? 'Demo wird vorbereitet …' : 'Demo-Modus'}
		</span>
	</button>
</form>

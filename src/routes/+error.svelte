<script lang="ts">
	import { resolve } from '$app/paths';
	import Icon from '#lib/components/Icon.svelte';
	import { browser } from '$app/env';
	import { page } from '$app/state';
	import { DEMO_BLOCKED_MESSAGE } from '#lib/demo.ts';
	import { PARENT_ONLY_MESSAGE } from '#lib/roles.ts';

	const messages: Record<number, { title: string; text: string }> = {
		403: { title: 'Kein Zugriff', text: 'Diese Seite darfst du leider nicht öffnen.' },
		404: { title: 'Seite nicht gefunden', text: 'Diese Seite gibt es nicht (mehr).' },
		500: {
			title: 'Etwas ist schiefgelaufen',
			text: 'Ein Fehler ist aufgetreten. Bitte versuche es gleich noch einmal.'
		}
	};

	// Ohne Verbindung (der Service Worker antwortet mit 503, Issue #32): offline gehen
	// nur Startseite und Einkaufslisten.
	const isOffline = $derived(page.status === 503 || (browser && !navigator.onLine));

	// Finanzen (Issue #114): Kinder und das Familiengerät sehen nur diesen schlichten
	// Hinweis, keinen Inhalt und keinen Menüpunkt.
	const parentOnly = $derived(page.status === 403 && page.error?.message === PARENT_ONLY_MESSAGE);

	// Demo-Modus (Issue #222): Status, Google-Zugang und Familiengeräte.
	const demoBlocked = $derived(page.status === 403 && page.error?.message === DEMO_BLOCKED_MESSAGE);

	const info = $derived(
		parentOnly
			? { title: PARENT_ONLY_MESSAGE, text: 'Diese Seite gibt es für dich nicht.' }
			: demoBlocked
				? {
						title: DEMO_BLOCKED_MESSAGE,
						text: 'Diese Seite gehört zum echten System. Beende die Demo, um sie zu öffnen.'
					}
				: isOffline
					? {
							title: 'Offline nicht verfügbar',
							text: 'Diese Funktion geht nur mit Verbindung. Die Startseite und die Einkaufslisten kannst du auch offline öffnen.'
						}
					: (messages[page.status] ?? {
							title: 'Fehler',
							text: page.error?.message ?? 'Ein unbekannter Fehler ist aufgetreten.'
						})
	);
</script>

<svelte:head>
	<title>{info.title} · Familienplaner</title>
</svelte:head>

<main class="flex min-h-dvh flex-col items-center justify-center gap-4 pt-safe px-safe text-center">
	{#if isOffline}
		<p class="text-teal-700 dark:text-teal-300" aria-hidden="true">
			<Icon name="offline" class="size-14" />
		</p>
	{:else}
		<p class="text-5xl font-bold text-teal-700 dark:text-teal-300">{page.status}</p>
	{/if}
	<h1 class="text-xl font-semibold">{info.title}</h1>
	<p class="max-w-sm text-slate-600 dark:text-slate-400">{info.text}</p>
	<a
		href={resolve('/(app)')}
		class="mt-2 rounded-lg bg-teal-700 px-5 py-2.5 font-medium text-white hover:bg-teal-800"
	>
		Zur Startseite
	</a>
</main>

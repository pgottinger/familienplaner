<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';

	const messages: Record<number, { title: string; text: string }> = {
		403: { title: 'Kein Zugriff', text: 'Diese Seite darfst du leider nicht öffnen.' },
		404: { title: 'Seite nicht gefunden', text: 'Diese Seite gibt es nicht (mehr).' },
		500: {
			title: 'Etwas ist schiefgelaufen',
			text: 'Ein Fehler ist aufgetreten. Bitte versuche es gleich noch einmal.'
		}
	};

	const info = $derived(
		messages[page.status] ?? {
			title: 'Fehler',
			text: page.error?.message ?? 'Ein unbekannter Fehler ist aufgetreten.'
		}
	);
</script>

<svelte:head>
	<title>{info.title} · Familienplaner</title>
</svelte:head>

<main class="flex min-h-dvh flex-col items-center justify-center gap-4 pt-safe px-safe text-center">
	<p class="text-5xl font-bold text-teal-700 dark:text-teal-300">{page.status}</p>
	<h1 class="text-xl font-semibold">{info.title}</h1>
	<p class="max-w-sm text-slate-600 dark:text-slate-400">{info.text}</p>
	<a
		href={resolve('/(app)')}
		class="mt-2 rounded-lg bg-teal-700 px-5 py-2.5 font-medium text-white hover:bg-teal-800"
	>
		Zur Startseite
	</a>
</main>

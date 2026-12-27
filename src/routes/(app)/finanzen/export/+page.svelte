<!-- Export als Excel (Issue #114, US-8, Bild 13). Der Download kommt von
     /api/finanzen/export; die Datei entsteht dabei und wird nicht gespeichert. -->
<script lang="ts">
	import { invalidate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { live } from '#lib/live.svelte.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	live('finance');
	const format = new Intl.DateTimeFormat('de-DE', {
		timeZone: 'Europe/Berlin',
		dateStyle: 'short',
		timeStyle: 'short'
	});
	const CONTENT = [
		'Übersicht der Versionen',
		'Verträge mit Anbieter und Vertragsnummer, Vollmachten der Konten',
		'Konten mit Beschreibung, Kategorien',
		'Je Version ein Blatt im Aufbau der bisherigen Tabelle',
		'Liquiditätsverlauf, Geldflüsse, alle Posten',
		'Kontostände je Monat mit Kommentar, Soll und Abweichung',
		'Sparpläne',
		'Protokoll'
	];
</script>

<svelte:head>
	<title>Export · Finanzen · Familienplaner</title>
</svelte:head>

<div class="mx-auto max-w-xl space-y-4">
	<div>
		<BackLink href={resolve('/(app)/finanzen')}>Übersicht</BackLink>
		<h2 class="mt-1 text-2xl font-bold">Export</h2>
	</div>
	<section class="space-y-3 ui-card">
		<h3 class="ui-section-title">Inhalt der Datei</h3>
		<ul class="space-y-1.5">
			{#each CONTENT as line (line)}
				<li class="flex items-center gap-2">
					<Icon name="check" class="size-4 text-teal-700 dark:text-teal-300" />{line}
				</li>
			{/each}
		</ul>
		<!-- data-sveltekit-reload: echter Download statt Navigation im Browser. -->
		<a
			href={resolve('/api/finanzen/export')}
			onclick={() => setTimeout(() => void invalidate('live:finance'), 2000)}
			data-sveltekit-reload
			download
			class="ui-btn-primary w-full"
		>
			Als Excel herunterladen
		</a>
	</section>
	<section class="space-y-2">
		<h3 class="px-1 ui-section-title">Letzte Exporte</h3>
		{#if data.exports.length === 0}
			<div class="ui-empty">Noch nie exportiert.</div>
		{:else}
			<ul class="ui-list">
				{#each data.exports as e (e.id)}
					<li class="flex justify-between px-4 py-3">
						<span>{format.format(e.at)}</span><span class="text-slate-600 dark:text-slate-400">
							{e.person}
						</span>
					</li>
				{/each}
			</ul>
		{/if}
	</section>
</div>

<!-- Über die App: Kurzbeschreibung, Version, Lizenz und Links zu Website und Quellcode. -->
<script lang="ts">
	import { asset, resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const REPO = 'https://github.com/pgottinger/familienplaner';
	const links = [
		{
			href: 'https://pgottinger.github.io/familienplaner/',
			title: 'Website',
			detail: 'Alle Bereiche mit Screenshots'
		},
		{ href: REPO, title: 'GitHub', detail: 'Quellcode, Dokumentation und Issues' },
		{ href: `${REPO}/releases`, title: 'Änderungen', detail: 'Was in welcher Version neu ist' }
	];
</script>

<svelte:head>
	<title>Über die App · Familienplaner</title>
</svelte:head>

<div class="mx-auto max-w-xl space-y-6">
	<div>
		<BackLink href={resolve('/(app)/einstellungen')}>Einstellungen</BackLink>
		<h2 class="mt-1 text-2xl font-bold">Über die App</h2>
	</div>

	<section class="ui-card">
		<div class="flex items-center gap-4">
			<img src={asset('icons/icon.svg')} alt="" class="size-14 shrink-0" />
			<div class="min-w-0">
				<h3 class="text-lg font-semibold">Familienplaner</h3>
				<p class="text-sm text-slate-600 dark:text-slate-400">Version {data.version}</p>
			</div>
		</div>
		<p class="mt-4">
			Kalender, Listen, Essensplan, Aufgaben, Schule und Finanzen der Familie an einem Ort. Die App
			läuft auf dem eigenen Raspberry Pi, die Daten bleiben in Familienhand.
		</p>
		<p class="mt-2 ui-hint">Freie Software unter der MIT-Lizenz.</p>
	</section>

	<!-- eslint-disable svelte/no-navigation-without-resolve -- feste Adressen außerhalb der App -->
	<ul class="ui-list">
		{#each links as link (link.href)}
			<li>
				<a
					href={link.href}
					target="_blank"
					rel="noopener noreferrer"
					class="flex items-center gap-3 px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800"
				>
					<span class="min-w-0 flex-1">
						<span class="block font-medium">{link.title}</span>
						<span class="block text-sm text-slate-600 dark:text-slate-400">{link.detail}</span>
					</span>
					<Icon name="externalLink" class="size-5 shrink-0 text-slate-400" />
				</a>
			</li>
		{/each}
	</ul>
</div>

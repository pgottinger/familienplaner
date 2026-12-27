<script lang="ts">
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import { live } from '#lib/live.svelte.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	live('finance');
	const format = new Intl.DateTimeFormat('de-DE', {
		timeZone: 'Europe/Berlin',
		day: '2-digit',
		month: '2-digit',
		year: 'numeric',
		hour: '2-digit',
		minute: '2-digit'
	});
</script>

<svelte:head>
	<title>Protokoll · Finanzen · Familienplaner</title>
</svelte:head>

<div class="space-y-4">
	<div>
		<BackLink href={resolve('/(app)/finanzen')}>Übersicht</BackLink>
		<h2 class="mt-1 text-2xl font-bold">Protokoll</h2>
	</div>
	{#if data.entries.length === 0}
		<div class="ui-empty">Noch keine Einträge.</div>
	{:else}
		<ul class="ui-list">
			{#each data.entries as e (e.id)}
				<!-- Ab Desktop eine Zeile mit Zeit und Person vorn, am Handy darunter. -->
				<li class="px-4 py-3 lg:flex lg:flex-row-reverse lg:justify-end lg:gap-4 lg:py-2">
					<p class="min-w-0">{e.label}</p>
					<p class="text-sm text-slate-600 lg:w-60 lg:shrink-0 dark:text-slate-400">
						{format.format(e.at)} · {e.person}
					</p>
				</li>
			{/each}
		</ul>
	{/if}
</div>

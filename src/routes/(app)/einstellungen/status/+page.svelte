<!--
	Betriebsstatus (Issue #125): dieselben Punkte wie scripts/status.sh. Oben, was die App
	selbst prüft; darunter der letzte Stand vom Pi (Datei von status.sh). Nur für Admins.
-->
<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { formatTimestamp } from '#lib/calendar/format.ts';
	import type { StatusItem } from '#lib/server/status/index.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const status = $derived(data.status);
	const hostItems = $derived<StatusItem[]>([
		...status.host.items,
		...(status.host.notice ? [status.host.notice] : [])
	]);
	let refreshing = $state(false);

	async function refresh(event: MouseEvent) {
		event.preventDefault();
		refreshing = true;
		try {
			await invalidateAll();
		} finally {
			refreshing = false;
		}
	}
</script>

<svelte:head>
	<title>Status · Familienplaner</title>
</svelte:head>

{#snippet rows(items: StatusItem[])}
	<ul class="ui-list">
		{#each items as item, i (i)}
			<li class="flex items-start gap-3 px-4 py-3">
				{#if item.level === 'warn'}
					<Icon name="alert" class="mt-0.5 size-5 shrink-0 text-amber-600 dark:text-amber-400" />
				{:else if item.level === 'ok'}
					<Icon name="check" class="mt-0.5 size-5 shrink-0 text-teal-700 dark:text-teal-300" />
				{:else}
					<span class="size-5 shrink-0" aria-hidden="true"></span>
				{/if}
				<span class="min-w-0 flex-1">
					<span class="block font-medium">
						{item.label}
						{#if item.level === 'warn'}<span class="sr-only">(Warnung)</span>{/if}
					</span>
					<span
						class={[
							'block text-sm break-words',
							item.level === 'warn'
								? 'text-amber-700 dark:text-amber-400'
								: 'text-slate-600 dark:text-slate-400'
						]}
					>
						{item.text}
					</span>
				</span>
			</li>
		{/each}
	</ul>
{/snippet}

<div class="mx-auto max-w-xl space-y-6">
	<div>
		<BackLink href={resolve('/(app)/einstellungen')}>Einstellungen</BackLink>
		<div class="mt-1 flex items-center justify-between gap-3">
			<h2 class="text-2xl font-bold">Status</h2>
			<!-- Ohne JavaScript lädt der Link die Seite neu, mit JavaScript nur die Daten. -->
			<a
				href={resolve('/(app)/einstellungen/status')}
				onclick={refresh}
				class="inline-flex min-h-11 items-center gap-1 text-sm ui-link"
				aria-busy={refreshing}
			>
				<Icon name="refresh" class={refreshing ? 'size-4 animate-spin' : 'size-4'} />
				Neu prüfen
			</a>
		</div>
	</div>

	{#if status.warnings === 0}
		<p class="ui-hint">Alles in Ordnung.</p>
	{:else}
		<p role="alert" class="ui-alert-warning">
			{status.warnings === 1
				? '1 Punkt braucht Aufmerksamkeit.'
				: `${status.warnings} Punkte brauchen Aufmerksamkeit.`}
		</p>
	{/if}

	<section class="space-y-2">
		<h3 class="ui-section-title">App</h3>
		{@render rows(status.items)}
	</section>

	<section class="space-y-2">
		<h3 class="ui-section-title">Pi</h3>
		{#if status.host.checkedAt !== null}
			<p class="ui-hint">Stand {formatTimestamp(status.host.checkedAt)} Uhr (scripts/status.sh)</p>
		{/if}
		{@render rows(hostItems)}
	</section>
</div>

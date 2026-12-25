<script lang="ts">
	import { resolve } from '$app/paths';
	import Avatar from '#lib/components/Avatar.svelte';
	import BackLink from '#lib/components/BackLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { live } from '#lib/live.svelte.ts';
	import { roleSummary } from '#lib/roles.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const isAdmin = $derived(data.person.isAdmin);

	// Personenänderungen anderer Admins (Topic `persons` lädt die ganze Seite neu).
	live('persons');
</script>

<svelte:head>
	<title>Personen · Familienplaner</title>
</svelte:head>

<div class="mx-auto max-w-xl space-y-6">
	<div>
		<BackLink href={resolve('/(app)/einstellungen')}>Einstellungen</BackLink>
		<div class="mt-1 flex items-center justify-between gap-3">
			<h2 class="text-2xl font-bold">Personen</h2>
			{#if isAdmin}
				<a href={resolve('/(app)/einstellungen/personen/neu')} class="ui-btn-primary py-2 text-sm">
					<Icon name="plus" class="size-5" /> Neue Person
				</a>
			{/if}
		</div>
	</div>

	<ul class="ui-list">
		{#each data.persons as p (p.id)}
			<li>
				<svelte:element
					this={isAdmin ? 'a' : 'div'}
					href={isAdmin ? resolve('/(app)/einstellungen/personen/[id]', { id: p.id }) : undefined}
					class={[
						'flex items-center gap-3 p-4',
						isAdmin && 'hover:bg-slate-50 dark:hover:bg-slate-800'
					]}
				>
					<Avatar person={p} />
					<span class="min-w-0 flex-1">
						<span class="block truncate font-medium">
							{p.name}
							{#if p.id === data.person.id}<span
									class="font-normal text-slate-500 dark:text-slate-400"
								>
									(du)
								</span>{/if}
						</span>
						<span class="block ui-hint">
							{roleSummary(p)}
							{#if p.locked}· <span class="text-red-600 dark:text-red-400">gesperrt</span>{/if}
						</span>
					</span>
					{#if isAdmin}<Icon name="chevronRight" class="size-5 text-slate-400" />{/if}
				</svelte:element>
			</li>
		{/each}
	</ul>
</div>

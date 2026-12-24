<!-- Pläne bearbeiten (Issue #66): je Kind die Pläne mit Gültigkeit und „Neuer Plan“. -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import Avatar from '#lib/components/Avatar.svelte';
	import BackLink from '#lib/components/BackLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { live } from '#lib/live.svelte.ts';
	import { planState, validityLabel } from '#lib/school/view.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	live('school');

	const back = $derived(
		`${resolve('/(app)/schule')}${data.selected ? `?kind=${data.selected}` : ''}`
	);
	const STATE_LABELS = { current: 'gilt jetzt', future: 'künftig', past: 'abgelöst' } as const;
</script>

<svelte:head>
	<title>Pläne · Schule · Familienplaner</title>
</svelte:head>

<!-- eslint-disable svelte/no-navigation-without-resolve -- Pfade aus resolve(), nur Query ergänzt -->
<div class="mx-auto max-w-xl space-y-6">
	<div>
		<BackLink href={back}>Schule</BackLink>
		<h2 class="mt-1 text-2xl font-bold">Stundenpläne</h2>
	</div>

	{#if data.children.length === 0}
		<div class="space-y-2 ui-empty">
			<p class="font-medium">Noch keine Kinder.</p>
			<p class="ui-hint">Stundenpläne gibt es für Personen mit der Rolle „Kind“.</p>
		</div>
	{/if}

	{#each data.children as { child, plans } (child.id)}
		<section class="space-y-2" aria-labelledby="kind-{child.id}">
			<div class="flex items-center gap-2 px-1">
				<Avatar person={child} size="sm" />
				<h3 id="kind-{child.id}" class="min-w-0 flex-1 truncate font-semibold">{child.name}</h3>
				<a
					href={`${resolve('/(app)/schule/neu')}?kind=${child.id}`}
					class="flex min-h-11 items-center gap-1 text-sm ui-link"
				>
					<Icon name="plus" class="size-4" /> Neuer Plan
				</a>
			</div>
			{#if plans.length === 0}
				<p class="ui-empty py-4">Noch kein Plan.</p>
			{:else}
				<ul class="ui-list">
					{#each [...plans].reverse() as plan (plan.id)}
						{@const state = planState(plan.validFrom, plan.validTo, data.today)}
						<li>
							<a
								href={resolve('/(app)/schule/plan/[planId]', { planId: plan.id })}
								class="flex min-h-14 items-center gap-3 px-4 py-2 hover:bg-slate-50 dark:hover:bg-slate-800/60"
							>
								<span class="min-w-0 flex-1">
									<span class="block font-medium">
										{validityLabel(plan.validFrom, plan.validTo)}
									</span>
									<span
										class={[
											'text-sm',
											state === 'current'
												? 'text-teal-700 dark:text-teal-300'
												: 'text-slate-500 dark:text-slate-400'
										]}
									>
										{STATE_LABELS[state]}
									</span>
								</span>
								<Icon name="chevronRight" class="size-5 text-slate-400" />
							</a>
						</li>
					{/each}
				</ul>
			{/if}
		</section>
	{/each}
</div>
<!-- eslint-enable svelte/no-navigation-without-resolve -->

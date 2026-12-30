<!--
	Posten für die Einkommensteuer auswählen (Issue #219): alle Posten der Version mit ihrem
	Betrag im Jahr zum Abhaken. „Speichern“ klebt unten, weil die Liste lang ist.
-->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import Money from '#lib/components/finance/Money.svelte';
	import { live } from '#lib/live.svelte.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	live('finance');
</script>

<svelte:head>
	<title>Posten für die Einkommensteuer · Finanzen · Familienplaner</title>
</svelte:head>

<div class="space-y-4">
	<div>
		<BackLink
			href="{resolve('/(app)/finanzen/plan/steuer')}?version={data.version.id}&jahr={data.year}"
		>
			Einkommensteuer {data.year}
		</BackLink>
		<h2 class="mt-1 text-2xl font-bold">Posten auswählen</h2>
		<p class="mt-1 text-sm text-slate-600 dark:text-slate-400">
			Plan {data.version.name} · Beträge {data.year}
		</p>
	</div>

	{#if data.categories.length === 0}
		<div class="ui-empty"><p>Noch keine Posten in dieser Version.</p></div>
	{:else}
		<form method="POST" use:enhance>
			<div class="ui-columns">
				{#each data.categories as c (c.id)}
					<section class="ui-list" aria-labelledby="kategorie-{c.id}">
						<h3
							id="kategorie-{c.id}"
							class="bg-slate-50 px-4 py-3 font-semibold dark:bg-slate-800/50"
						>
							{c.name}
						</h3>
						<ul class="divide-y divide-slate-100 dark:divide-slate-800">
							{#each c.items as i (i.id)}
								<li>
									{#if i.checked}<input type="hidden" name="loaded" value={i.id} />{/if}
									<label
										class="flex min-h-11 cursor-pointer items-center gap-3 px-4 py-2 hover:bg-slate-50 dark:hover:bg-slate-800/50"
									>
										<input
											type="checkbox"
											name="item"
											value={i.id}
											checked={i.checked}
											class="ui-checkbox shrink-0"
										/>
										<span class="min-w-0 flex-1 wrap-anywhere">{i.name}</span>
										<span class="shrink-0 text-sm text-slate-600 dark:text-slate-400">
											{#if i.cents === null}
												nicht gültig
											{:else}
												<Money cents={i.cents} tone={false} />
											{/if}
										</span>
									</label>
								</li>
							{/each}
						</ul>
					</section>
				{/each}
			</div>
			<div
				class="sticky bottom-0 z-10 -mx-4 border-t border-slate-200 bg-white/95 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] dark:border-slate-800 dark:bg-slate-900/95"
			>
				<button type="submit" class="ui-btn-primary w-full lg:w-auto lg:min-w-60">Speichern</button>
			</div>
		</form>
	{/if}
</div>

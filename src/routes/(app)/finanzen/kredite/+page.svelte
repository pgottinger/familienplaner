<!-- Kredite (Issue #114, Stufe 3, US-12/US-13): Restschuld nach der letzten Rate und Monat
     „schuldenfrei“ je Kredit. Kredite sind keine Konten und keine Spalten des Plans (E-23c). -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import Icon from '#lib/components/Icon.svelte';
	import FinanzTabs from '#lib/components/finance/FinanzTabs.svelte';
	import { live } from '#lib/live.svelte.ts';
	import { formatEuro } from '#lib/finance/money.ts';
	import { monthShort } from '#lib/finance/months.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	live('finance');
</script>

<svelte:head>
	<title>Kredite · Finanzen · Familienplaner</title>
</svelte:head>

<div class="space-y-4">
	<FinanzTabs active="kredite" />
	<div class="max-w-xl space-y-4">
		<div class="flex items-center justify-between gap-2">
			<h2 class="text-xl font-bold">Kredite</h2>
			<a href={resolve('/(app)/finanzen/kredite/neu')} class="ui-btn-primary py-2">
				<Icon name="plus" class="size-5" /> Kredit
			</a>
		</div>

		{#if data.loans.length === 0}
			<div class="ui-empty">
				<p class="font-medium">Noch keine Kredite</p>
				<p class="mt-1">Mit den Eckdaten aus dem Vertrag der Bank anlegen.</p>
			</div>
		{:else}
			<ul class="ui-list">
				{#each data.loans as l (l.id)}
					<li>
						<a
							href={resolve('/(app)/finanzen/kredite/[id]', { id: l.id })}
							class="flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/50"
						>
							<span class="min-w-0 flex-1">
								<span class="block font-medium">{l.name}</span>
								<span class="block text-sm text-slate-600 dark:text-slate-400">{l.subtitle}</span>
								{#if l.error}
									<span class="block text-sm font-medium text-red-700 dark:text-red-400">
										{l.error}
									</span>
								{:else if l.planDiffers}
									<span class="block text-sm font-medium text-amber-800 dark:text-amber-300">
										Plan und Kredit weichen ab
									</span>
								{/if}
							</span>
							{#if l.residual !== null}
								<span class="text-right tabular-nums">
									<span class="block font-semibold">{formatEuro(l.residual, { whole: true })}</span>
									<span class="block text-sm text-slate-600 dark:text-slate-400">
										{l.residual === 0
											? 'abbezahlt'
											: l.debtFree
												? `schuldenfrei ${monthShort(l.debtFree)}`
												: ''}
									</span>
								</span>
							{/if}
							<Icon name="chevronRight" class="size-4 text-slate-400" />
						</a>
					</li>
				{/each}
			</ul>
		{/if}
	</div>
</div>

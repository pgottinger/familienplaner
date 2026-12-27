<!-- Konten (Issue #114, US-3): jedes Konto ist eine Spalte des Plans, die Reihenfolge hier
     ist die Spaltenreihenfolge. -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import Icon from '#lib/components/Icon.svelte';
	import SortableList from '#lib/components/SortableList.svelte';
	import FinanzTabs from '#lib/components/finance/FinanzTabs.svelte';
	import { live } from '#lib/live.svelte.ts';
	import { formatEuro } from '#lib/finance/money.ts';
	import { monthShort } from '#lib/finance/months.ts';
	import { formatTenthsPct } from '#lib/finance/savings.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	live('finance');
	const accountHref = (id: string) => resolve('/(app)/finanzen/konten/[id]', { id });
	type Row = (typeof data.active)[number];
</script>

<svelte:head>
	<title>Konten · Finanzen · Familienplaner</title>
</svelte:head>

{#snippet row(a: Row)}
	<a
		href={accountHref(a.id)}
		class="flex min-h-14 items-center gap-3 py-3 pr-4 pl-1 hover:bg-slate-50 dark:hover:bg-slate-800/50"
	>
		<span class="min-w-0 flex-1">
			<span class="block font-medium">
				{a.label}
				{#if a.isMain}<span
						class="ml-1 rounded bg-teal-100 px-1.5 text-xs font-semibold text-teal-800 dark:bg-teal-950 dark:text-teal-200"
					>
						Hauptkonto
					</span>{/if}
			</span>
			<span class="block text-sm text-slate-600 dark:text-slate-400">
				{[a.kind, a.bank, a.owner].filter(Boolean).join(' · ')}{a.liquidity
					? ' · Verlauf'
					: ''}{a.vl ? ` · ${a.vl}` : ''}
			</span>
		</span>
		{#if a.latest}
			<span class="text-right tabular-nums">
				<span
					class={['block font-semibold', a.latest.cents < 0 && 'text-red-700 dark:text-red-400']}
				>
					{formatEuro(a.latest.cents, { whole: true })}
				</span>
				<span class="block text-sm text-slate-600 dark:text-slate-400">
					{monthShort(a.latest.month)}{a.deviation && a.deviation.tenthsPct !== null
						? ` · ${formatTenthsPct(a.deviation.tenthsPct)}`
						: ''}
				</span>
			</span>
		{/if}
		<Icon name="chevronRight" class="size-4 text-slate-400" />
	</a>
{/snippet}

<div class="space-y-4">
	<FinanzTabs active="konten" />
	<div class="max-w-xl space-y-4">
		<div class="flex items-center justify-between gap-2">
			<h2 class="text-xl font-bold">Konten</h2>
			<div class="flex gap-2">
				<a href={resolve('/(app)/finanzen/konten/neu')} class="ui-btn-secondary py-2">
					<Icon name="plus" class="size-5" /> Konto
				</a>
				{#if data.active.length}
					<a href={resolve('/(app)/finanzen/konten/staende')} class="ui-btn-primary py-2">
						Stände eintragen
					</a>
				{/if}
			</div>
		</div>

		{#if data.active.length === 0}
			<div class="ui-empty">
				<p class="font-medium">Noch keine Konten</p>
				<p class="mt-1">Zuerst das Hauptkonto mit dem Gehaltseingang anlegen.</p>
			</div>
		{:else}
			<SortableList items={data.active} action="?/reorder" {row} label="Konten" />
		{/if}

		{#if data.archived.length}
			<details class="group space-y-2">
				<summary
					class="flex min-h-11 cursor-pointer list-none items-center gap-2 px-1 ui-section-title"
				>
					<Icon name="chevronRight" class="size-4 transition-transform group-open:rotate-90" />
					Archiviert ({data.archived.length})
				</summary>
				<ul class="ui-list">
					{#each data.archived as a (a.id)}
						<li>{@render row(a)}</li>
					{/each}
				</ul>
			</details>
		{/if}

		<a
			href={resolve('/(app)/finanzen/foerdermodelle')}
			class="flex min-h-14 items-center gap-3 ui-card"
		>
			<span class="min-w-0 flex-1">
				<span class="block font-medium">Fördermodelle</span>
				<span class="block text-sm text-slate-600 dark:text-slate-400">
					Zulagen für die Altersvorsorge, Frühstart-Rente
				</span>
			</span>
			<Icon name="chevronRight" class="size-5 text-slate-400" />
		</a>
	</div>
</div>

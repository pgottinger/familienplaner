<!-- Konten (Issue #114, US-3), nach Kontoart gruppiert (Issue #184). Jedes Konto ist eine
     Spalte des Plans; die Reihenfolge ändert man mit „Sortieren“ innerhalb der Gruppe. -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import Icon from '#lib/components/Icon.svelte';
	import SortableList from '#lib/components/SortableList.svelte';
	import AccountGroupBar from '#lib/components/finance/AccountGroupBar.svelte';
	import { GROUP_COLORS } from '#lib/components/finance/account-colors.ts';
	import FinanzTabs from '#lib/components/finance/FinanzTabs.svelte';
	import { live } from '#lib/live.svelte.ts';
	import { ACCOUNT_GROUPS, groupAccounts } from '#lib/finance/accounts.ts';
	import { formatEuro } from '#lib/finance/money.ts';
	import { monthLabel, monthShort } from '#lib/finance/months.ts';
	import { formatTenthsPct } from '#lib/finance/savings.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	live('finance');
	const base = resolve('/(app)/finanzen/konten');
	const accountHref = (id: string) => resolve('/(app)/finanzen/konten/[id]', { id });
	type Row = (typeof data.active)[number];

	const groups = $derived(groupAccounts(data.active));
	const hasPension = $derived(groups.some((g) => g.key === 'pension'));
	const whole = (cents: number) => formatEuro(cents, { whole: true });

	/** Kontoart nur, wo die Gruppe mehrere hat und der Name sie nicht schon nennt. */
	function kindOf(a: Row): string {
		const mixed = (ACCOUNT_GROUPS.find((g) => g.kinds.includes(a.kind))?.kinds.length ?? 0) > 1;
		return mixed && !a.vl && !a.label.toLowerCase().includes(a.kindLabel.toLowerCase())
			? a.kindLabel
			: '';
	}
	const percent = (a: Row) =>
		a.deviation && a.deviation.tenthsPct !== null ? formatTenthsPct(a.deviation.tenthsPct) : '';
</script>

<svelte:head>
	<title>Konten · Finanzen · Familienplaner</title>
</svelte:head>

{#snippet row(a: Row)}
	<a
		href={accountHref(a.id)}
		class={[
			'flex min-h-14 items-center gap-3 py-2.5 pr-4 hover:bg-slate-50 dark:hover:bg-slate-800/50',
			// Mit Griff davor weniger Einzug.
			data.sorting && !a.archived ? 'pl-1' : 'pl-4'
		]}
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
				{[kindOf(a), a.bank, a.owner, a.liquidity ? 'Verlauf' : '', a.vl]
					.filter(Boolean)
					.join(' · ')}
			</span>
			{#if a.deviation && a.deviation.cents < 0}
				<span class="block text-sm font-medium text-amber-800 dark:text-amber-300">
					{whole(-a.deviation.cents)} unter Soll{percent(a) ? ` (${percent(a)})` : ''}
				</span>
			{:else if a.deviation && a.deviation.cents > 0}
				<span class="block text-sm text-slate-600 dark:text-slate-400">
					{whole(a.deviation.cents)} über Soll{percent(a) ? ` (${percent(a)})` : ''}
				</span>
			{/if}
			{#if a.attorneyMissing}
				<span class="block text-sm font-medium text-amber-800 dark:text-amber-300">
					Vollmacht fehlt
				</span>
			{/if}
		</span>
		{#if a.latest}
			<span class="shrink-0 text-right tabular-nums">
				<span
					class={['block font-semibold', a.latest.cents < 0 && 'text-red-700 dark:text-red-400']}
				>
					{whole(a.latest.cents)}
				</span>
				{#if a.archived || a.latest.month !== data.latestMonth}
					<span class="block text-sm text-slate-600 dark:text-slate-400">
						Stand {monthShort(a.latest.month)}
					</span>
				{/if}
			</span>
		{:else}
			<span class="shrink-0 text-sm text-slate-600 dark:text-slate-400">kein Stand</span>
		{/if}
		<Icon name="chevronRight" class="size-4 shrink-0 text-slate-400" />
	</a>
{/snippet}

<!-- eslint-disable svelte/no-navigation-without-resolve -- Pfade aus resolve(), nur Query ergänzt -->
<div class="space-y-4">
	<FinanzTabs active="konten" />
	<div class="flex flex-wrap items-end justify-between gap-3">
		{#if data.latestMonth}
			<div>
				<h2 class="text-sm text-slate-600 dark:text-slate-400">
					Vermögen · {data.mixedMonths ? 'letzte Stände' : `Ende ${monthLabel(data.latestMonth)}`}
				</h2>
				<p
					class={[
						'text-3xl font-bold tabular-nums',
						data.totalCents < 0 && 'text-red-700 dark:text-red-400'
					]}
				>
					{whole(data.totalCents)}
				</p>
			</div>
		{:else}
			<h2 class="text-xl font-bold">Konten</h2>
		{/if}
		<div class="flex flex-wrap gap-2">
			{#if data.sorting}
				<a href={base} class="ui-btn-primary py-2">Fertig</a>
			{:else}
				{#if data.active.length > 1}
					<a href="{base}?sortieren" class="ui-btn-secondary py-2">Sortieren</a>
				{/if}
				<a href={resolve('/(app)/finanzen/konten/neu')} class="ui-btn-secondary py-2">
					<Icon name="plus" class="size-5" /> Konto
				</a>
				{#if data.active.length}
					<a href={resolve('/(app)/finanzen/konten/staende')} class="ui-btn-primary py-2">
						<span>Stände <span class="max-sm:sr-only">eintragen</span></span>
					</a>
				{/if}
			{/if}
		</div>
	</div>

	{#if data.active.length === 0}
		<div class="ui-empty">
			<p class="font-medium">Noch keine Konten</p>
			<p class="mt-1">Zuerst das Hauptkonto mit dem Gehaltseingang anlegen.</p>
		</div>
	{:else}
		<AccountGroupBar {groups} />
	{/if}

	<div class="grid items-start gap-4 md:grid-cols-2 2xl:grid-cols-4">
		{#each groups as g (g.key)}
			<section class="ui-list overflow-hidden" aria-labelledby="gruppe-{g.key}">
				<div class="flex items-center gap-2 bg-slate-50 px-4 py-3 dark:bg-slate-800/50">
					<span class={['size-3 shrink-0 rounded-sm', GROUP_COLORS[g.key]]} aria-hidden="true"
					></span>
					<h3 id="gruppe-{g.key}" class="flex-1 font-semibold">{g.label}</h3>
					{#if g.sumCents !== null}
						<span class="font-semibold tabular-nums">{whole(g.sumCents)}</span>
						{#if g.share !== null}
							<span class="w-10 text-right text-sm text-slate-600 tabular-nums dark:text-slate-400">
								{Math.round(g.share)} %
							</span>
						{/if}
					{/if}
				</div>
				{#if data.sorting}
					<SortableList
						items={g.accounts}
						action="?sortieren&/reorder"
						{row}
						label={g.label}
						class="divide-y divide-slate-200 dark:divide-slate-800"
					/>
				{:else}
					<ul class="divide-y divide-slate-200 dark:divide-slate-800">
						{#each g.accounts as a (a.id)}<li>{@render row(a)}</li>{/each}
					</ul>
				{/if}
				{#if g.key === 'pension'}
					<a
						href={resolve('/(app)/finanzen/foerdermodelle')}
						class="flex min-h-12 items-center justify-between px-4 text-sm ui-link"
					>
						Fördermodelle <Icon name="chevronRight" class="size-4" />
					</a>
				{/if}
			</section>
		{/each}
		{#if !hasPension}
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
		{/if}
	</div>

	{#if data.archived.length}
		<details class="group space-y-2">
			<summary
				class="flex min-h-11 cursor-pointer list-none items-center gap-2 px-1 ui-section-title"
			>
				<Icon name="chevronRight" class="size-4 transition-transform group-open:rotate-90" />
				Archiviert ({data.archived.length})
			</summary>
			<ul class="max-w-xl ui-list">
				{#each data.archived as a (a.id)}
					<li>{@render row(a)}</li>
				{/each}
			</ul>
		</details>
	{/if}
</div>

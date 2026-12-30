<!--
	Posten des Plans als Liste je Kategorie (Issue #184): Suche, Kontofilter (`?konto=`) und
	Sortieren (`?sortieren`). Ab Desktop sind die Blöcke offen und laufen mehrspaltig, am
	Handy zugeklappt. Vor dem Hydrieren regelt das reines CSS, damit nichts springt und die
	Seite ohne JavaScript geht.
-->
<script lang="ts">
	import { dayText } from '#lib/finance/booking-day.ts';
	import { resolve } from '$app/paths';
	import { onMount } from 'svelte';
	import { SvelteMap } from 'svelte/reactivity';
	import Icon from '#lib/components/Icon.svelte';
	import SortableList from '#lib/components/SortableList.svelte';
	import ItemKindBadge from '#lib/components/finance/ItemKindBadge.svelte';
	import ItemKindLegend from '#lib/components/finance/ItemKindLegend.svelte';
	import Money from '#lib/components/finance/Money.svelte';
	import { formatEuro } from '#lib/finance/money.ts';
	import { monthLabel, monthShort } from '#lib/finance/months.ts';
	import { blockFlow, filterBlocks, rowAccounts, rowAmount } from '#lib/finance/plan-list.ts';
	import type { ItemKind } from '#lib/finance/plan.ts';
	import EndedActions from './EndedActions.svelte';
	import type { PageData } from './$types';

	interface Props {
		plan: NonNullable<PageData['plan']>;
		accountId: string | null;
		/** Suchtext aus der Adresse (Formular ohne JavaScript). */
		search: string;
		sorting: boolean;
		newItemHref: string;
		/** Seite eines Postens, mit Filter und Suche für den Rückweg. */
		itemHref: (id: string, search?: string) => string;
		successorHref: (id: string) => string;
		listHref: string;
		sortHref: string;
		action: (name: string) => string;
	}

	let {
		plan: p,
		accountId,
		search,
		sorting,
		newItemHref,
		itemHref,
		successorHref,
		listHref,
		sortHref,
		action
	}: Props = $props();

	type Block = (typeof p.blocks)[number];
	type Row = Block['rows'][number];

	// Tippen filtert sofort; die Adresse gibt den Anfangswert vor.
	let query = $derived(search);
	const nameOf = (id: string) => p.columns.find((c) => c.id === id)?.name ?? '';
	const amount = (cents: number) => formatEuro(cents, { symbol: false });
	const short = (cents: number) => formatEuro(cents, { symbol: false, whole: cents % 100 === 0 });

	const account = $derived(p.columns.find((c) => c.id === accountId) ?? null);
	const total = $derived(account ? (p.totals[account.id] ?? { in: 0, out: 0, net: 0 }) : null);
	const blocks = $derived(
		sorting ? p.blocks : filterBlocks<Row, Block>(p.blocks, { accountId, query }, nameOf)
	);
	const count = $derived(blocks.reduce((s, b) => s + b.rows.length, 0));

	/** „Umbuchung, wird unten ausgegeben“: Geld geht nur auf ein Kostenkonto (U-4). */
	const movesOnly = (b: Block) =>
		b.stage === 'running' && b.rows.some((r) => r.kind === 'transfer') && !accountId;

	// Auf- und zugeklappt: Standard nach Breite, was man antippt, bleibt so.
	let mounted = $state(false);
	let desktop = $state(false);
	const touched = new SvelteMap<string, boolean>();
	onMount(() => {
		const media = matchMedia('(min-width: 64rem)');
		const update = () => (desktop = media.matches);
		update();
		// Nach dem Speichern eines Postens: seine Kategorie (`#block-…`) offen zeigen.
		const target = /^#block-(.+)$/.exec(location.hash)?.[1];
		if (target) touched.set(target, true);
		mounted = true;
		media.addEventListener('change', update);
		return () => media.removeEventListener('change', update);
	});
	const filtered = $derived(sorting || !!accountId || !!query.trim());
	const isOpen = (id: string) => touched.get(id) ?? (filtered || desktop);
	function toggle(event: MouseEvent, id: string) {
		event.preventDefault();
		touched.set(id, !isOpen(id));
	}

	/** Zweite Zeile: Konten, Jahresbetrag, Buchungstag und Besonderheiten. */
	function details(r: Row): string {
		return [
			rowAccounts(r, nameOf, short, accountId),
			r.yearCents !== null ? `${short(r.yearCents)} im Jahr` : '',
			dayText(r.bookingDay),
			r.loan ? `Kredit ${r.loan.name}` : '',
			r.active ? '' : 'nicht gültig'
		]
			.filter(Boolean)
			.join(' · ');
	}
</script>

<!-- Einnahme „+“ und grün, Ausgabe „−“, Umbuchung ohne Vorzeichen (das Geld bleibt da). -->
{#snippet flow(kind: ItemKind, cents: number, cls: string)}
	<Money
		{cents}
		plus={kind !== 'transfer'}
		class={[
			kind === 'income' && 'text-green-800 dark:text-green-400',
			kind === 'transfer' && 'text-sky-800 dark:text-sky-300',
			cls
		]}
		tone={false}
	/>
{/snippet}

{#snippet rowView(r: Row)}
	<!-- eslint-disable svelte/no-navigation-without-resolve -- Pfad aus resolve() der Seite -->
	<div class="flex items-center">
		<a
			href={itemHref(r.id, query)}
			class={[
				'flex min-h-11 min-w-0 flex-1 items-center gap-3 py-1.5 pr-4 hover:bg-slate-50 dark:hover:bg-slate-800/50',
				// Mit Griff davor weniger Einzug.
				sorting ? 'pl-1' : 'pl-4',
				!r.active && 'opacity-60'
			]}
		>
			<ItemKindBadge kind={r.kind} />
			<span class="min-w-0 flex-1 sm:flex sm:flex-wrap sm:items-baseline sm:gap-x-2">
				<span class="block">{r.name}</span>
				<span class="block text-sm text-slate-600 dark:text-slate-400">{details(r)}</span>
				{#if r.endUncertain}
					<span
						class="rounded bg-amber-100 px-1.5 text-xs text-amber-800 dark:bg-amber-950 dark:text-amber-300"
					>
						{r.validTo ? `bis ${monthShort(r.validTo)}, ` : 'Ende '}unsicher
					</span>
				{/if}
				{#if r.taxRelevant}
					<span
						title="Relevant für die Einkommensteuer"
						class="rounded bg-slate-200 px-1.5 text-xs text-slate-700 dark:bg-slate-700 dark:text-slate-200"
					>
						Steuer
					</span>
				{/if}
			</span>
			{#if accountId}
				<Money cents={r.monthly[accountId] ?? 0} plus tone={false} class="shrink-0" />
			{:else}
				{@render flow(r.kind, r.kind === 'expense' ? -rowAmount(r) : rowAmount(r), 'shrink-0')}
			{/if}
		</a>
		{#if r.ended}
			<span class="pr-2">
				<EndedActions item={r} until={p.version.extendTo} {action} {successorHref} />
			</span>
		{/if}
	</div>
{/snippet}

<!-- eslint-disable svelte/no-navigation-without-resolve -- Pfade aus resolve(), nur Query ergänzt -->
<div class="min-w-0 space-y-3">
	{#if account && total && !sorting}
		<div class="flex flex-wrap items-center gap-x-3 gap-y-2">
			<a href={listHref} class="ui-chip ui-chip-on" aria-label="Filter {account.name} aufheben">
				Nur {account.name}
				<Icon name="x" class="ml-1 size-4" />
			</a>
			<p class="text-sm">
				Eingang <b class="tabular-nums">{amount(total.in)}</b> · Ausgang
				<b class="tabular-nums">{amount(total.out)}</b> ·
				{#if total.net < 0}
					<b class="text-red-700 tabular-nums dark:text-red-400">fehlen {formatEuro(-total.net)}</b>
				{:else}
					bleiben <b class="tabular-nums">{formatEuro(total.net)}</b>
				{/if}
			</p>
		</div>
	{/if}

	{#if p.blocks.length}
		<div class="flex flex-wrap items-center gap-x-4 gap-y-2">
			{#if sorting}
				<p class="flex-1 text-sm text-slate-600 dark:text-slate-400">
					Reihenfolge der Posten in ihrer Kategorie
				</p>
				<a href={listHref} class="ui-btn-primary py-2">Fertig</a>
			{:else}
				<form
					method="GET"
					action={resolve('/(app)/finanzen/plan')}
					role="search"
					class="relative w-full sm:w-72"
					onsubmit={(e) => {
						// Gefiltert ist schon; Enter schließt nur die Bildschirmtastatur.
						e.preventDefault();
						(document.activeElement as HTMLElement | null)?.blur();
					}}
				>
					<input type="hidden" name="version" value={p.version.id} />
					{#if accountId}<input type="hidden" name="konto" value={accountId} />{/if}
					<Icon
						name="search"
						class="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-slate-400"
					/>
					<input
						type="search"
						name="suche"
						bind:value={query}
						class="ui-input mt-0 py-2 pl-10"
						placeholder="Posten suchen"
						aria-label="Posten suchen"
						autocomplete="off"
					/>
				</form>
				<p class="text-sm text-slate-600 dark:text-slate-400" aria-live="polite">
					{count} Posten · {monthLabel(p.month)}
				</p>
				<div class="ml-auto flex items-center gap-4">
					{#if !p.version.locked}
						<a href={sortHref} class="min-h-11 content-center text-sm ui-link">Sortieren</a>
					{/if}
					<a
						href="{resolve('/(app)/finanzen/plan/steuer')}?version={p.version.id}"
						class="ui-btn-secondary py-2"
					>
						Einkommensteuer
					</a>
				</div>
			{/if}
		</div>
	{/if}

	{#if blocks.length}<ItemKindLegend />{/if}

	{#if p.blocks.length === 0}
		<div class="ui-empty">
			<p>Noch keine Posten in dieser Version.</p>
			{#if !p.version.locked}
				<p class="mt-1"><a class="ui-link" href={newItemHref}>Ersten Posten anlegen</a></p>
			{/if}
		</div>
	{:else if blocks.length === 0}
		<div class="ui-empty">
			<p>Keine Posten gefunden.</p>
			<p class="mt-1">
				<a
					class="ui-link"
					href={listHref}
					onclick={(e) => {
						if (accountId || search) return;
						e.preventDefault();
						query = '';
					}}
				>
					Alle zeigen
				</a>
			</p>
		</div>
	{/if}

	<!-- Beim Sortieren eine Spalte: Zeilen sollen beim Ziehen nicht in die nächste springen. -->
	<div class={sorting ? 'max-w-2xl' : 'columns-[30rem] gap-4'}>
		{#each blocks as b (b.id)}
			<details
				id="block-{b.id}"
				class={[
					'group mb-4 scroll-mt-20 break-inside-avoid ui-list',
					!mounted && (filtered ? '' : 'lg:details-content:[content-visibility:visible]')
				]}
				open={mounted ? isOpen(b.id) : filtered}
			>
				<summary
					class="flex min-h-12 cursor-pointer list-none items-center gap-2 bg-slate-50 px-4 py-2 dark:bg-slate-800/50 [&::-webkit-details-marker]:hidden"
					onclick={(e) => toggle(e, b.id)}
				>
					<Icon
						name="chevronRight"
						class="size-4 shrink-0 text-slate-400 transition-transform group-open:rotate-90"
					/>
					<span class="min-w-0 flex-1">
						<h3 class="inline font-semibold">{b.name}</h3>
						<span class="text-sm text-slate-600 dark:text-slate-400">{b.rows.length}</span>
						{#if movesOnly(b)}
							<span class="block text-sm text-slate-600 dark:text-slate-400">
								Umbuchung, wird unten ausgegeben
							</span>
						{/if}
					</span>
					{#if accountId && !sorting}
						<Money cents={b.sum} plus tone={false} class="font-semibold" />
					{:else}
						{@const f = blockFlow(b)}
						{#if f.cents}{@render flow(f.kind, f.cents, 'font-semibold')}{:else}–{/if}
					{/if}
				</summary>
				{#if sorting}
					{#snippet sortRow(r: Row)}{@render rowView(r)}{/snippet}
					<SortableList
						items={b.rows}
						action={action('reorderItem')}
						row={sortRow}
						label="Posten in {b.name}"
						class="border-t border-slate-200 dark:border-slate-800"
					/>
				{:else}
					<ul
						class="divide-y divide-slate-100 border-t border-slate-200 dark:divide-slate-800 dark:border-slate-800"
					>
						{#each b.rows as r (r.id)}<li>{@render rowView(r)}</li>{/each}
					</ul>
				{/if}
			</details>
		{/each}
	</div>
</div>

<!--
	Finanzen · Plan (Issue #114, neu geordnet mit #184): eine Version des Plans als Liste mit
	Kaskade und Kontofilter, als Tabelle mit Konten als Spalten, als Liquiditätsverlauf
	oder als Geldfluss (Issue #216).
	Jahresbeträge stehen als Monatsanteil (÷ 12) in den Konten.
-->
<script lang="ts">
	import { goto } from '$app/navigation';
	import { SvelteURLSearchParams } from 'svelte/reactivity';
	import { resolve } from '$app/paths';
	import Icon from '#lib/components/Icon.svelte';
	import Toast from '#lib/components/Toast.svelte';
	import FinanzTabs from '#lib/components/finance/FinanzTabs.svelte';
	import { live } from '#lib/live.svelte.ts';
	import { monthShort } from '#lib/finance/months.ts';
	import { planFilterParams } from '#lib/finance/plan-links.ts';
	import EndedActions from './EndedActions.svelte';
	import PlanFlow from './PlanFlow.svelte';
	import PlanLiquidity from './PlanLiquidity.svelte';
	import PlanList from './PlanList.svelte';
	import PlanSummary from './PlanSummary.svelte';
	import PlanTable from './PlanTable.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	live('finance');

	const base = resolve('/(app)/finanzen/plan');
	const VIEWS = [
		{ key: 'liste', label: 'Liste' },
		{ key: 'tabelle', label: 'Tabelle' },
		{ key: 'verlauf', label: 'Verlauf' },
		{ key: 'geldfluss', label: 'Geldfluss' }
	] as const;
	const view = $derived(data.ansicht);

	/** Adresse einer Ansicht der gezeigten Version; „Liste“ ist der Standard. */
	function href(target: typeof view, extra: Record<string, string> = {}): string {
		const q = new SvelteURLSearchParams();
		if (data.plan && data.plan.version.status !== 'current') q.set('version', data.plan.version.id);
		if (target !== 'liste') q.set('ansicht', target);
		for (const [k, v] of Object.entries(extra)) q.set(k, v);
		const s = q.toString();
		return s ? `${base}?${s}` : base;
	}
	const tableHref = (allAccounts: boolean, allOpen: boolean) =>
		href('tabelle', { ...(allAccounts && { alle: '' }), ...(allOpen && { auf: '' }) });
	/** Action der Seite; Version, Ansicht und Filter bleiben in der Adresse. */
	function actionHref(name: string): string {
		const h =
			view === 'tabelle'
				? tableHref(data.alle, data.auf)
				: href(view, {
						...(data.konto && { konto: data.konto }),
						...(data.suche && { suche: data.suche }),
						...(data.sortieren && { sortieren: '' })
					});
		return `${h}${h.includes('?') ? '&' : '?'}/${name}`;
	}
	/** Ansicht und Filter für die Seiten der Posten, damit der Rückweg wieder hierher führt. */
	const filterQuery = (suche: string) =>
		planFilterParams({
			ansicht: view,
			konto: data.konto,
			suche,
			alle: data.alle,
			auf: data.auf,
			sortieren: data.sortieren
		}).toString();
	function itemHref(id: string, suche = data.suche): string {
		const q = filterQuery(suche);
		return `${resolve('/(app)/finanzen/plan/posten/[id]', { id })}${q && `?${q}`}`;
	}
	function successorHref(id: string): string {
		const q = filterQuery(data.suche);
		return `${resolve('/(app)/finanzen/plan/posten/neu')}?nachfolger=${id}${q && `&${q}`}`;
	}
	const newItemHref = $derived.by(() => {
		const q = filterQuery(data.suche);
		return data.plan
			? `${resolve('/(app)/finanzen/plan/posten/neu')}?version=${data.plan.version.id}${q && `&${q}`}`
			: resolve('/(app)/finanzen/plan/posten/neu');
	});

	/** Zustand wie in Bild 4: „gilt jetzt“, „ab 01/2027“ (Zukunft), „abgeschlossen“. */
	function statusLabel(v: { status: string; validFrom: string }): string {
		if (v.status === 'current') return 'gilt jetzt';
		if (v.status === 'future') return `ab ${monthShort(v.validFrom)}`;
		return 'abgeschlossen';
	}

	// Version und Ansicht behalten, sonst spränge die Seite zur aktuellen Version.
	const undo = (token: string) => ({ action: actionHref('restoreItem'), fields: { token } });
	const toast = $derived(
		form && 'restored' in form && form.restored
			? { message: `„${form.restored}“ wiederhergestellt.`, undo: undefined }
			: form && 'skipped' in form && form.skipped
				? { message: `„${form.skipped.name}“ nicht übernommen`, undo: undo(form.skipped.token) }
				: data.deleted
					? { message: `„${data.deleted.label}“ gelöscht`, undo: undo(data.deleted.token) }
					: null
	);
</script>

<svelte:head>
	<title>Plan · Finanzen · Familienplaner</title>
</svelte:head>

<!-- eslint-disable svelte/no-navigation-without-resolve -- Pfade aus resolve(), nur Query ergänzt -->
<div class="space-y-4">
	<FinanzTabs active="plan" />

	{#if form && 'itemError' in form && form.itemError}
		<p role="alert" class="ui-alert-error">{form.itemError}</p>
	{/if}

	{#if !data.plan}
		<div class="ui-empty">
			<p class="font-medium">Noch keine Version des Plans</p>
			<p class="mt-1">
				<a class="ui-link" href={resolve('/(app)/finanzen/plan/versionen/neu')}>
					Erste Version anlegen
				</a>
			</p>
		</div>
	{:else}
		{@const p = data.plan}
		<div class="flex flex-wrap items-center gap-2">
			<form method="GET" action={base} class="flex items-center gap-2">
				<label for="version" class="sr-only">Version</label>
				<select
					id="version"
					name="version"
					class="ui-input mt-0 w-auto min-w-36 py-2"
					onchange={(e) =>
						goto(
							`${base}?version=${e.currentTarget.value}${view === 'liste' ? '' : `&ansicht=${view}`}`
						)}
				>
					{#each data.versions as v (v.id)}
						<option value={v.id} selected={v.id === p.version.id}>Version {v.name}</option>
					{/each}
				</select>
				{#if view !== 'liste'}<input type="hidden" name="ansicht" value={view} />{/if}
				<noscript><button type="submit" class="ui-btn-secondary py-2">Zeigen</button></noscript>
			</form>
			<span
				class={[
					'rounded-full px-2.5 py-1 text-xs font-semibold',
					p.version.status === 'current'
						? 'bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300'
						: 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
				]}
			>
				{statusLabel(p.version)}{p.version.locked ? ' · gesperrt' : ''}
			</span>
			<a
				href={resolve('/(app)/finanzen/plan/versionen')}
				class="min-h-11 content-center text-sm ui-link"
			>
				Versionen
			</a>
			{#if p.previous}
				<a
					class="min-h-11 content-center text-sm ui-link"
					href="{resolve('/(app)/finanzen/plan/versionen')}?vergleich={p.version.id}"
				>
					Vergleich mit {p.previous.name}
				</a>
			{/if}
			<div class="flex w-full items-center gap-2 md:ml-auto md:w-auto">
				<!-- Tabelle erst ab Tablet; am Handy nur, wenn sie über einen Link offen ist. -->
				<nav aria-label="Ansicht" class="flex gap-2 max-sm:gap-1.5">
					{#each VIEWS as v (v.key)}
						<a
							href={href(v.key)}
							aria-current={view === v.key ? 'page' : undefined}
							class={[
								'ui-chip min-h-11 px-4 max-sm:px-3',
								v.key === 'tabelle' && view !== 'tabelle' && 'max-md:hidden',
								view === v.key ? 'ui-chip-on' : 'ui-chip-off'
							]}
						>
							{v.label}
						</a>
					{/each}
				</nav>
				{#if !p.version.locked}
					<a
						href={newItemHref}
						class="ml-auto ui-btn-primary py-2 whitespace-nowrap max-sm:gap-1 max-sm:px-3"
					>
						<Icon name="plus" class="size-5" /> Posten
					</a>
				{/if}
			</div>
		</div>

		{#if p.uncertain.length}
			<p id="unsicher" class="ui-alert-warning">
				{p.uncertain.length === 1
					? '1 Posten mit unsicherem Ende:'
					: `${p.uncertain.length} Posten mit unsicherem Ende:`}
				{#each p.uncertain as u, i (u.id)}
					{i ? ', ' : ' '}<a href={itemHref(u.id)} class="font-semibold underline">{u.name}</a>
					{u.validTo ? `(bis ${monthShort(u.validTo)})` : ''}
				{/each}
			</p>
		{/if}

		{#if p.ended.length}
			<section id="uebernehmen" class="ui-alert-warning" aria-labelledby="uebernehmen-titel">
				<p id="uebernehmen-titel">
					{p.ended.length === 1
						? '1 Posten gilt in dieser Version nicht mehr:'
						: `${p.ended.length} Posten gelten in dieser Version nicht mehr:`}
				</p>
				<ul class="mt-1">
					{#each p.ended as e (e.id)}
						<!-- Am Handy rutschen die Knöpfe unter den Namen (drei Knöpfe brauchen Platz). -->
						<li class="flex flex-wrap items-center gap-x-2">
							<span class="min-w-0 flex-1 basis-40 py-1">
								<a href={itemHref(e.id)} class="font-semibold underline">{e.name}</a>
								{#if e.validTo}<span class="text-sm whitespace-nowrap">
										· bis {monthShort(e.validTo)}
									</span>{/if}
							</span>
							<span class="ml-auto">
								<EndedActions
									item={e}
									until={p.version.extendTo}
									action={actionHref}
									{successorHref}
								/>
							</span>
						</li>
					{/each}
				</ul>
			</section>
		{/if}

		{#if view === 'liste'}
			<div class="grid items-start gap-4 lg:grid-cols-[21.25rem_minmax(0,1fr)]">
				<div
					class={[
						'lg:sticky lg:top-20 lg:max-h-[calc(100dvh-6rem)] lg:overflow-y-auto',
						data.konto && 'max-lg:hidden'
					]}
				>
					<PlanSummary
						plan={p}
						accountId={data.konto}
						accountHref={(id: string | null) => href('liste', id ? { konto: id } : {})}
					/>
				</div>
				<PlanList
					plan={p}
					accountId={data.konto}
					search={data.suche}
					sorting={data.sortieren}
					{newItemHref}
					{itemHref}
					{successorHref}
					listHref={href('liste')}
					sortHref={href('liste', { sortieren: '' })}
					action={actionHref}
				/>
			</div>
		{:else if view === 'tabelle'}
			<PlanTable
				plan={p}
				allAccounts={data.alle}
				allOpen={data.auf}
				{tableHref}
				{itemHref}
				{successorHref}
				action={actionHref}
			/>
		{:else if view === 'geldfluss'}
			<PlanFlow
				plan={p}
				accountId={data.konto}
				accountHref={(id: string | null) => href('geldfluss', id ? { konto: id } : {})}
				{itemHref}
			/>
		{:else}
			<PlanLiquidity
				list={p.liquidity}
				accountId={p.selectedLiquidity}
				accountHref={(id: string) => href('verlauf', { konto: id })}
			/>
		{/if}
	{/if}
</div>

<Toast message={toast?.message ?? null} undo={toast?.undo} />

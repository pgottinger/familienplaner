<!--
	Finanzen · Plan (Issue #114, Bilder 2, 3, 14, 16): eine Version des Plans als Kaskade
	(Handy), Tabelle mit Konten als Spalten (ab Tablet), Konten mit Geldflüssen und
	Liquiditätsverlauf. Jahresbeträge stehen als Monatsanteil (÷ 12) in den Konten.
-->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { goto } from '$app/navigation';
	import { SvelteURLSearchParams } from 'svelte/reactivity';
	import { resolve } from '$app/paths';
	import Icon from '#lib/components/Icon.svelte';
	import SortableList from '#lib/components/SortableList.svelte';
	import SortableTableRows from '#lib/components/SortableTableRows.svelte';
	import Toast from '#lib/components/Toast.svelte';
	import FinanzTabs from '#lib/components/finance/FinanzTabs.svelte';
	import LiquidityChart from '#lib/components/finance/LiquidityChart.svelte';
	import Money from '#lib/components/finance/Money.svelte';
	import { live } from '#lib/live.svelte.ts';
	import { formatEuro } from '#lib/finance/money.ts';
	import { dayLabel, monthLabel, monthShort } from '#lib/finance/months.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	live('finance');

	const base = resolve('/(app)/finanzen/plan');
	type View = 'kaskade' | 'tabelle' | 'konten' | 'verlauf';

	function href(view: View | null, extra: Record<string, string> = {}): string {
		const q = new SvelteURLSearchParams();
		if (data.plan && data.plan.version.status !== 'current') q.set('version', data.plan.version.id);
		if (view) q.set('ansicht', view);
		for (const [k, v] of Object.entries(extra)) q.set(k, v);
		const s = q.toString();
		return s ? `${base}?${s}` : base;
	}
	/** Action der Seite, Version und Ansicht bleiben in der Adresse. */
	function actionHref(name: string): string {
		const h = href(data.ansicht);
		return `${h}${h.includes('?') ? '&' : '?'}/${name}`;
	}
	/** Zeilen der Tabelle (Posten): blass, wenn im gezeigten Monat nicht gültig. */
	const HEAD_CLASS = 'sticky left-0 bg-white px-3 py-1.5 text-left font-normal dark:bg-slate-900';
	const rowClass = (r: { active: boolean }) => [
		'border-b border-slate-100 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50',
		!r.active && 'opacity-60'
	];
	const itemHref = (id: string) => resolve('/(app)/finanzen/plan/posten/[id]', { id });
	const newItemHref = $derived(
		data.plan
			? `${resolve('/(app)/finanzen/plan/posten/neu')}?version=${data.plan.version.id}`
			: resolve('/(app)/finanzen/plan/posten/neu')
	);

	/** Zustand wie in Bild 4: „gilt jetzt“, „ab 01/2027“ (Zukunft), „abgeschlossen“. */
	function statusLabel(v: { status: string; validFrom: string }): string {
		if (v.status === 'current') return 'gilt jetzt';
		if (v.status === 'future') return `ab ${monthShort(v.validFrom)}`;
		return 'abgeschlossen';
	}

	// Blöcke der Tabelle einklappen (Standard: aufgeklappt wie in Excel). Nur mit JavaScript.
	let collapsed = $state<string[]>([]);
	function toggle(id: string) {
		collapsed = collapsed.includes(id) ? collapsed.filter((x) => x !== id) : [...collapsed, id];
	}
	const amount = (cents: number) => formatEuro(cents, { symbol: false });
	/** Ohne Cent, wenn es glatte Euro sind (Untertitel der Kaskade wie im Mockup). */
	const short = (cents: number) => formatEuro(cents, { symbol: false, whole: cents % 100 === 0 });
	const plain = (cents: number) => formatEuro(Math.abs(cents), { symbol: false });

	/** Ohne Wahl: am Handy Kaskade, ab Tablet die Tabelle (U-6). */
	const chosen = $derived(data.ansicht);
	const chips: { key: View; label: string; cls: string }[] = [
		{ key: 'kaskade', label: 'Kaskade', cls: '' },
		{ key: 'tabelle', label: 'Tabelle', cls: 'hidden md:flex' },
		{ key: 'konten', label: 'Konten', cls: '' },
		{ key: 'verlauf', label: 'Verlauf', cls: '' }
	];
	const ON = 'bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-white';
	const OFF = 'text-slate-600 dark:text-slate-400';
	/** Ohne Wahl ist „Kaskade“ nur am Handy aktiv (ab Tablet die Tabelle). */
	const ON_PHONE = `${ON} md:bg-transparent md:text-slate-600 md:shadow-none md:dark:bg-transparent md:dark:text-slate-400`;
	function chipClass(key: View): string {
		if (chosen) return chosen === key ? ON : OFF;
		if (key === 'kaskade') return ON_PHONE;
		return key === 'tabelle' ? ON : OFF;
	}

	/** Mehrere Hauptkonten: Kaskade gemeinsam plus eine Spalte je Hauptkonto (E-21). */
	const multi = $derived((data.plan?.mains.length ?? 0) > 1);
	const mainLabel = $derived(data.plan?.mains.map((m) => m.name).join(' + ') ?? '');
	/** Summe einer Zeile über die Hauptkonten (Spalte „Hauptkonten“ der Tabelle). */
	function joint(values: Record<string, number | undefined>): number {
		return data.plan?.mains.reduce((s, m) => s + (values[m.id] ?? 0), 0) ?? 0;
	}
	const SPLIT_ROWS = [
		['Einnahmen', 'income', false],
		['Laufende Kosten', 'running', false],
		['Nach laufenden Kosten', 'afterRunning', true],
		['Sparen', 'saving', false],
		['Nach Sparen', 'afterSaving', true],
		['Sonstige Ausgaben', 'other', false],
		['Frei verfügbar', 'free', true]
	] as const;

	const stageNames = {
		running: 'Laufende Kosten',
		saving: 'Sparen',
		other: 'Sonstige Ausgaben'
	} as const;
	const liquidity = $derived(
		data.plan?.liquidity.find((l) => l.accountId === data.plan?.selectedLiquidity) ?? null
	);
	const maxFlow = $derived(
		Math.max(
			1,
			...(data.plan?.columns.map((c) =>
				Math.max(data.plan?.totals[c.id]?.in ?? 0, data.plan?.totals[c.id]?.out ?? 0)
			) ?? [])
		)
	);

	/** Knöpfe an Posten, die vor der Version enden: nur Symbole, 44 × 44 px. */
	const ENDED_BTN = 'flex size-11 items-center justify-center rounded-lg';

	const toast = $derived(
		form && 'deleted' in form && form.deleted
			? {
					message: `„${form.deleted.name}“ ${form.deleted.skipped ? 'nicht übernommen' : 'gelöscht'}`,
					// Version und Ansicht behalten, sonst spränge die Seite zur aktuellen Version.
					undo: { action: actionHref('restoreItem'), fields: { token: form.deleted.token } }
				}
			: form && 'restored' in form && form.restored
				? { message: `„${form.restored}“ wiederhergestellt`, undo: undefined }
				: null
	);
</script>

<svelte:head>
	<title>Plan · Finanzen · Familienplaner</title>
</svelte:head>

<!--
	Posten, der vor der Version endet (#154), drei Knöpfe als Symbole: Häkchen „übernehmen“
	verlängert ihn bis zum Ende der Version, Tauschpfeile „Nachfolger“ öffnen das Formular mit
	seinen Werten und ersetzen ihn beim Speichern, ✕ „nicht übernehmen“ nimmt ihn aus dieser
	Version (mit „Rückgängig“). Bewusst drei Aktionen je Zeile: Jeder Posten braucht genau eine
	Entscheidung.
-->
{#snippet extendButton(item: { id: string; name: string }, until: string)}
	<span class="inline-flex shrink-0 items-center">
		<form method="POST" action={actionHref('extendItem')} use:enhance>
			<input type="hidden" name="id" value={item.id} />
			<button
				type="submit"
				class={[
					ENDED_BTN,
					'text-teal-700 hover:bg-teal-50 dark:text-teal-400 dark:hover:bg-teal-950'
				]}
				aria-label="„{item.name}“ bis {monthShort(until)} übernehmen"
				title="Übernehmen (gilt danach bis {monthShort(until)})"
			>
				<Icon name="check" class="size-5" strokeWidth={2.5} />
			</button>
		</form>
		<a
			href="{resolve('/(app)/finanzen/plan/posten/neu')}?nachfolger={item.id}"
			class={[ENDED_BTN, 'text-sky-700 hover:bg-sky-50 dark:text-sky-400 dark:hover:bg-sky-950']}
			aria-label="Nachfolger für „{item.name}“ anlegen"
			title="Nachfolger anlegen (neuer Posten mit diesen Werten ersetzt den bisherigen)"
		>
			<Icon name="swap" class="size-5" />
		</a>
		<form method="POST" action={actionHref('skipItem')} use:enhance>
			<input type="hidden" name="id" value={item.id} />
			<button
				type="submit"
				class={[ENDED_BTN, 'text-red-700 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950']}
				aria-label="„{item.name}“ nicht übernehmen"
				title="Nicht übernehmen (aus dieser Version entfernen)"
			>
				<Icon name="x" class="size-5" strokeWidth={2.5} />
			</button>
		</form>
	</span>
{/snippet}

{#snippet signed(cents: number, cls = '')}
	<Money {cents} class={cls} />
{/snippet}

<!-- Betrag in „Je Hauptkonto“: 0 als „–“ wie in der Tabelle. -->
{#snippet splitCell(cents: number)}
	{#if cents}<Money {cents} />{:else}<span class="text-slate-400">–</span>{/if}
{/snippet}

<!-- Zelle der Spalte „Hauptkonten“ (Summe über die Hauptkonten, nur bei mehreren). -->
{#snippet jointCell(v: number, strong = false)}
	<td
		class={[
			'px-3 py-1.5 text-right',
			strong && 'font-semibold',
			v < 0 && 'text-red-700 dark:text-red-400',
			!v && 'text-slate-400'
		]}
	>
		{v ? amount(v) : '–'}
	</td>
{/snippet}

<!-- eslint-disable svelte/no-navigation-without-resolve -- Pfade aus resolve(), nur Query ergänzt -->
<div class="mx-auto max-w-xl space-y-4 md:max-w-none">
	<div class="md:max-w-xl"><FinanzTabs active="plan" /></div>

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
					onchange={(e) => goto(`${base}?version=${e.currentTarget.value}`)}
				>
					{#each data.versions as v (v.id)}
						<option value={v.id} selected={v.id === p.version.id}>Version {v.name}</option>
					{/each}
				</select>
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
			{#if !p.version.locked}
				<a href={newItemHref} class="ml-auto ui-btn-primary py-2">
					<Icon name="plus" class="size-5" /> Posten
				</a>
			{/if}
		</div>

		<nav
			aria-label="Ansicht"
			class="flex rounded-xl bg-slate-200/70 p-1 md:max-w-xl dark:bg-slate-800"
		>
			{#each chips as chip (chip.key)}
				<a
					href={href(chip.key)}
					aria-current={chosen === chip.key ? 'page' : undefined}
					class={[
						'min-h-11 flex-1 items-center justify-center rounded-lg text-sm font-semibold',
						chip.cls || 'flex',
						chipClass(chip.key)
					]}
				>
					{chip.label}
				</a>
			{/each}
		</nav>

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
							<span class="ml-auto">{@render extendButton(e, p.version.extendTo)}</span>
						</li>
					{/each}
				</ul>
			</section>
		{/if}

		<!-- Kaskade (Bild 2) -->
		{#if chosen === 'kaskade' || !chosen}
			<div class={['space-y-4', !chosen && 'md:hidden']}>
				{#if p.cascade}
					{@const c = p.cascade}
					<section class="ui-list" aria-labelledby="kaskade-titel">
						<h3
							id="kaskade-titel"
							class="bg-slate-50 px-4 py-2 ui-section-title dark:bg-slate-800/50"
						>
							{multi ? `Hauptkonten: ${mainLabel}` : mainLabel} · {monthLabel(p.month)}
						</h3>
						<div class="flex items-center gap-3 px-4 py-3">
							<span
								class="flex size-9 shrink-0 items-center justify-center rounded-lg bg-green-100 font-bold text-green-800 dark:bg-green-950 dark:text-green-300"
								aria-hidden="true"
							>
								+
							</span>
							<div class="min-w-0 flex-1">
								<p class="font-medium">Einnahmen</p>
								<p class="truncate text-sm text-slate-600 dark:text-slate-400">
									{c.lines.income.map((l) => l.name).join(', ') || 'keine'}
								</p>
							</div>
							{@render signed(c.income, 'font-semibold')}
						</div>
						{#each ['running', 'saving', 'other'] as const as stage (stage)}
							{@const lines = c.lines[stage]}
							<div class="flex items-center gap-3 px-4 py-3">
								<span
									class={[
										'flex size-9 shrink-0 items-center justify-center rounded-lg font-bold',
										stage === 'other'
											? 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300'
											: 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300'
									]}
									aria-hidden="true"
								>
									{stage === 'running' ? '⇄' : stage === 'saving' ? '↗' : '−'}
								</span>
								<div class="min-w-0 flex-1">
									<p class="font-medium">{stageNames[stage]}</p>
									<p class="text-sm text-slate-600 dark:text-slate-400">
										{#if stage === 'other'}
											{multi ? 'direkt von den Hauptkonten' : `direkt vom ${mainLabel}`}, {lines.length}
											Posten
										{:else}
											{lines
												.map((l) =>
													stage === 'running' && l.others.length
														? l.others
																.map(
																	(o) =>
																		`→ ${o.name} ${formatEuro(o.cents, { symbol: false, whole: o.cents % 100 === 0 })}`
																)
																.join(' · ')
														: `${l.name} ${short(-l.cents)}`
												)
												.join(' · ') || 'keine'}
										{/if}
									</p>
								</div>
								{@render signed(c[stage], 'font-semibold')}
							</div>
							{#if stage !== 'other'}
								<div
									class="flex items-center justify-between bg-slate-50 px-4 py-2.5 font-semibold dark:bg-slate-800/50"
								>
									<span>{stage === 'running' ? 'Nach laufenden Kosten' : 'Nach Sparen'}</span>
									{@render signed(stage === 'running' ? c.afterRunning : c.afterSaving)}
								</div>
							{/if}
						{/each}
						<div
							class="flex items-center justify-between bg-teal-50 px-4 py-3 text-lg font-semibold text-teal-800 dark:bg-teal-950/60 dark:text-teal-200"
						>
							<span>Frei verfügbar</span>
							{@render signed(c.free)}
						</div>
					</section>
					{#if multi}
						<!-- Anteil je Hauptkonto: geht jedes Konto auf? Die Spalte „Hauptkonten“ wiederholt die
						     Kaskade darüber und fehlt am Handy, damit zwei Konten ohne Scrollen passen. -->
						<section class="space-y-2" aria-labelledby="je-konto-titel">
							<h3 id="je-konto-titel" class="px-1 ui-section-title">Je Hauptkonto</h3>
							<div
								class="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900"
							>
								<table class="w-full text-sm tabular-nums">
									<caption class="sr-only">
										Kaskade der Hauptkonten und je Hauptkonto, je Monat
									</caption>
									<thead>
										<tr
											class="border-b border-slate-200 text-slate-600 dark:border-slate-800 dark:text-slate-400"
										>
											<th
												scope="col"
												class="sticky left-0 bg-white px-3 py-2 text-left font-medium dark:bg-slate-900"
											>
												<span class="sr-only">Stufe</span>
											</th>
											<th scope="col" class="hidden px-3 py-2 text-right font-medium md:table-cell">
												Hauptkonten
											</th>
											{#each p.mains as m (m.id)}
												<th scope="col" class="px-3 py-2 text-right font-medium">{m.name}</th>
											{/each}
										</tr>
									</thead>
									<tbody>
										{#each SPLIT_ROWS as [label, key, strong] (key)}
											<tr
												class={[
													'border-b border-slate-100 last:border-0 dark:border-slate-800',
													key === 'free' && 'bg-teal-50 dark:bg-teal-950'
												]}
											>
												<th
													scope="row"
													class={[
														'sticky left-0 px-3 py-1.5 text-left',
														key === 'free'
															? 'bg-teal-50 dark:bg-teal-950'
															: 'bg-white dark:bg-slate-900',
														strong ? 'font-semibold' : 'font-normal'
													]}
												>
													{label}
												</th>
												<td
													class={[
														'hidden px-3 py-1.5 text-right md:table-cell',
														strong && 'font-semibold'
													]}
												>
													{@render splitCell(c[key])}
												</td>
												{#each p.mains as m (m.id)}
													<td class={['px-3 py-1.5 text-right', strong && 'font-semibold']}>
														{@render splitCell(c.accounts[m.id]?.[key] ?? 0)}
													</td>
												{/each}
											</tr>
										{/each}
									</tbody>
								</table>
							</div>
						</section>
					{/if}
				{:else}
					<p class="ui-alert-warning">
						Kein Hauptkonto festgelegt. Unter
						<a class="underline" href={resolve('/(app)/finanzen/konten')}>Konten</a> ein Konto als Hauptkonto
						markieren, dann rechnet die Kaskade.
					</p>
				{/if}

				<section class="space-y-2" aria-labelledby="bloecke-titel">
					<h3 id="bloecke-titel" class="px-1 ui-section-title">Blöcke · alle Konten</h3>
					{#if p.blocks.length === 0}
						<div class="ui-empty">
							<p>Noch keine Posten in dieser Version.</p>
							{#if !p.version.locked}
								<p class="mt-1"><a class="ui-link" href={newItemHref}>Ersten Posten anlegen</a></p>
							{/if}
						</div>
					{/if}
					<div class="ui-list">
						{#each p.blocks as b (b.id)}
							<details class="group">
								<summary
									class="flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 py-3"
								>
									<span class="min-w-0 flex-1">
										<span class="block font-medium">{b.name}</span>
										<span class="block text-sm text-slate-600 dark:text-slate-400">
											{b.rows.length} Posten{b.yearlyCount
												? ` · ${b.yearlyCount} mit Jahresbetrag`
												: ''}
										</span>
									</span>
									<span class="font-semibold tabular-nums">{b.sum ? amount(b.sum) : '–'}</span>
									<Icon
										name="chevronRight"
										class="size-4 text-slate-400 transition-transform group-open:rotate-90"
									/>
								</summary>
								{#snippet blockRow(r: (typeof b.rows)[number])}
									{@const own = Object.entries(r.monthly)}
									<div class="flex items-center">
										<a
											href={itemHref(r.id)}
											class={[
												'flex min-h-12 min-w-0 flex-1 items-center gap-3 py-2 pr-4 hover:bg-slate-50 dark:hover:bg-slate-800/50',
												// Mit Griff davor weniger Einzug.
												p.version.locked ? 'pl-6' : 'pl-1',
												!r.active && 'opacity-60'
											]}
										>
											<span class="min-w-0 flex-1">
												<span class="block">{r.name}</span>
												<span class="block text-sm text-slate-600 dark:text-slate-400">
													{own
														.map(
															([id, cents]) =>
																`${p.columns.find((x) => x.id === id)?.name ?? ''} ${formatEuro(cents, { symbol: false })}`
														)
														.join(' · ')}
													{r.yearCents !== null ? ` · ${amount(r.yearCents)} im Jahr` : ''}
													{r.bookingDay ? ` · am ${r.bookingDay}.` : ''}
													{!r.active ? ' · nicht gültig' : ''}
													{r.endUncertain ? ' · Ende unsicher' : ''}
													{r.loan ? ` · Kredit ${r.loan.name}` : ''}
												</span>
											</span>
										</a>
										{#if r.ended}
											<span class="pr-2">{@render extendButton(r, p.version.extendTo)}</span>
										{/if}
									</div>
								{/snippet}
								{#if p.version.locked}
									<ul class="border-t border-slate-200 dark:border-slate-800">
										{#each b.rows as r (r.id)}<li>{@render blockRow(r)}</li>{/each}
									</ul>
								{:else}
									<SortableList
										items={b.rows}
										action={actionHref('reorderItem')}
										row={blockRow}
										label="Posten in {b.name}"
										class="border-t border-slate-200 dark:border-slate-800"
									/>
								{/if}
							</details>
						{/each}
					</div>
				</section>
			</div>
		{/if}

		<!-- Tabelle mit Konten als Spalten (Bild 14), ab Tablet -->
		{#if chosen === 'tabelle' || !chosen}
			{@const cols = p.columns}
			{@const cell = (cents: number | undefined) => (cents ? amount(cents) : '–')}
			{@const extraCols = multi ? 1 : 0}
			{#snippet rowHead(r: (typeof p.blocks)[number]['rows'][number])}
				<a href={itemHref(r.id)} class="hover:underline">{r.name}</a>
				{#if r.loan}<a
						href={resolve('/(app)/finanzen/kredite/[id]', { id: r.loan.id })}
						class="ml-1 ui-link"
						aria-label="Kredit {r.loan.name}"
						title="Kredit {r.loan.name}"
					>
						↗
					</a>{/if}
				{#if r.endUncertain}<span
						class="ml-1 rounded bg-amber-100 px-1 text-xs text-amber-800 dark:bg-amber-950 dark:text-amber-300"
					>
						Ende unsicher
					</span>{/if}
				{#if !r.active}<span class="ml-1 text-xs text-slate-500"> nicht gültig </span>{/if}
				{#if r.ended}<span class="ml-1 inline-block">
						{@render extendButton(r, p.version.extendTo)}
					</span>{/if}
			{/snippet}
			{#snippet rowCells(r: (typeof p.blocks)[number]['rows'][number])}
				<td class="px-3 py-1.5 text-right">
					{r.yearCents !== null ? amount(r.yearCents) : ''}
				</td>
				{#if multi}
					{@render jointCell(joint(r.monthly))}
				{/if}
				{#each cols as a (a.id)}
					{@const v = r.monthly[a.id] ?? 0}
					<td
						class={[
							'px-3 py-1.5 text-right',
							v < 0 && 'text-red-700 dark:text-red-400',
							!v && 'text-slate-400'
						]}
					>
						{cell(v)}
					</td>
				{/each}
			{/snippet}
			<div
				class={[
					'hidden overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm md:block dark:border-slate-800 dark:bg-slate-900'
				]}
			>
				<table class="w-full min-w-max text-sm tabular-nums">
					<caption class="sr-only">
						Plan {p.version.name}, Beträge je Monat, Konten als Spalten
					</caption>
					<thead>
						<tr
							class="border-b border-slate-200 text-slate-600 dark:border-slate-800 dark:text-slate-400"
						>
							<th
								scope="col"
								class="sticky left-0 bg-white px-3 py-2 text-left font-medium dark:bg-slate-900"
							>
								Posten
							</th>
							<th scope="col" class="px-3 py-2 text-right font-medium">pro Jahr</th>
							{#if multi}
								<th scope="col" class="px-3 py-2 text-right font-medium">Hauptkonten</th>
							{/if}
							{#each cols as a (a.id)}
								<th scope="col" class="px-3 py-2 text-right font-medium">{a.name}</th>
							{/each}
						</tr>
					</thead>
					<tbody>
						{#if p.cascade}
							{@const c = p.cascade}
							{@const stageSum = (stage: string, id: string) =>
								p.blocks
									.filter((b) => b.stage === stage)
									.reduce((s, b) => s + (b.perAccount[id] ?? 0), 0)}
							<tr class="bg-slate-50 dark:bg-slate-800/50">
								<th
									scope="rowgroup"
									colspan={2 + extraCols + cols.length}
									class="sticky left-0 px-3 py-1.5 text-left ui-section-title"
								>
									Kaskade ({multi ? `Hauptkonten: ${mainLabel}` : mainLabel})
								</th>
							</tr>
							{#each [['Einnahmen', 'income'], ['Laufende Kosten', 'running'], ['Nach laufenden Kosten', 'afterRunning'], ['Sparen', 'saving'], ['Nach Sparen', 'afterSaving']] as const as [label, what] (label)}
								{@const subtotal = what === 'afterRunning' || what === 'afterSaving'}
								<tr class="border-b border-slate-100 dark:border-slate-800">
									<th
										scope="row"
										class={[
											'sticky left-0 bg-white px-3 py-1.5 text-left dark:bg-slate-900',
											subtotal ? 'font-semibold' : 'font-normal'
										]}
									>
										{label}
									</th>
									<td></td>
									{#if multi}
										{@render jointCell(c[what], subtotal)}
									{/if}
									{#each cols as a (a.id)}
										{@const v = subtotal ? (c.accounts[a.id]?.[what] ?? 0) : stageSum(what, a.id)}
										<td
											class={[
												'px-3 py-1.5 text-right',
												v < 0 && 'text-red-700 dark:text-red-400',
												subtotal && 'font-semibold',
												!v && 'text-slate-400'
											]}
										>
											{cell(v)}
										</td>
									{/each}
								</tr>
							{/each}
							{#each p.blocks.filter((b) => b.stage === 'other') as b (b.id)}
								<tr class="border-b border-slate-100 dark:border-slate-800">
									<th
										scope="row"
										class="sticky left-0 bg-white px-3 py-1.5 text-left font-normal dark:bg-slate-900"
									>
										<a href="#block-{b.id}" class="hover:underline">{b.name}</a>
									</th>
									<td></td>
									{#if multi}
										{@render jointCell(joint(b.perAccount))}
									{/if}
									{#each cols as a (a.id)}
										{@const v = b.perAccount[a.id] ?? 0}
										<td
											class={[
												'px-3 py-1.5 text-right',
												v < 0 && 'text-red-700 dark:text-red-400',
												!v && 'text-slate-400'
											]}
										>
											{cell(v)}
										</td>
									{/each}
								</tr>
							{/each}
							<tr class="border-b border-slate-100 dark:border-slate-800">
								<th
									scope="row"
									class="sticky left-0 bg-white px-3 py-1.5 text-left font-semibold dark:bg-slate-900"
								>
									Frei verfügbar
								</th>
								<td></td>
								{#if multi}
									{@render jointCell(c.free, true)}
								{/if}
								{#each cols as a (a.id)}
									{@const free = c.accounts[a.id]?.free ?? 0}
									<td
										class={[
											'px-3 py-1.5 text-right font-semibold',
											a.isMain && free < 0 && 'text-red-700 dark:text-red-400',
											!a.isMain && 'text-slate-400'
										]}
									>
										{a.isMain ? cell(free) : '–'}
									</td>
								{/each}
							</tr>
						{/if}
						<tr class="border-b-2 border-slate-300 dark:border-slate-700">
							<th
								scope="row"
								class="sticky left-0 bg-white px-3 py-2 text-left font-bold dark:bg-slate-900"
							>
								Gesamt
							</th>
							<td></td>
							{#if multi}
								{@const net = p.mains.reduce((sum, m) => sum + (p.totals[m.id]?.net ?? 0), 0)}
								<td
									class={[
										'px-3 py-2 text-right font-bold',
										net < 0 && 'text-red-700 dark:text-red-400'
									]}
								>
									{amount(net)}
								</td>
							{/if}
							{#each cols as a (a.id)}
								{@const v = p.totals[a.id]?.net ?? 0}
								<td
									class={[
										'px-3 py-2 text-right font-bold',
										v < 0 && 'text-red-700 dark:text-red-400'
									]}
								>
									{amount(v)}
								</td>
							{/each}
						</tr>
						{#each p.blocks as b (b.id)}
							{@const shut = collapsed.includes(b.id)}
							<tr id="block-{b.id}" class="bg-slate-50 dark:bg-slate-800">
								<th
									scope="rowgroup"
									colspan={shut ? 2 : 2 + extraCols + cols.length}
									class="sticky left-0 bg-slate-50 px-3 py-0.5 text-left ui-section-title dark:bg-slate-800"
								>
									<button
										type="button"
										class="inline-flex min-h-11 items-center gap-1 uppercase"
										aria-expanded={!shut}
										onclick={() => toggle(b.id)}
									>
										<Icon
											name="chevronRight"
											class={`size-4 transition-transform ${shut ? '' : 'rotate-90'}`}
										/>
										{b.name} · {b.sum ? amount(b.sum) : '–'}
									</button>
								</th>
								{#if shut}
									<!-- Eingeklappt: Summen je Konto in der Kopfzeile des Blocks. -->
									{#if multi}
										{@render jointCell(joint(b.perAccount), true)}
									{/if}
									{#each cols as a (a.id)}
										{@const v = b.perAccount[a.id] ?? 0}
										<td
											class={[
												'px-3 py-1.5 text-right font-semibold',
												v < 0 && 'text-red-700 dark:text-red-400',
												!v && 'text-slate-400'
											]}
										>
											{cell(v)}
										</td>
									{/each}
								{/if}
							</tr>
							{#if shut}
								<!-- eingeklappt: keine Zeilen -->
							{:else if p.version.locked}
								{#each b.rows as r (r.id)}
									<tr class={rowClass(r)}>
										<th scope="row" class={HEAD_CLASS}>{@render rowHead(r)}</th>
										{@render rowCells(r)}
									</tr>
								{/each}
							{:else}
								<SortableTableRows
									items={b.rows}
									action={actionHref('reorderItem')}
									head={rowHead}
									cells={rowCells}
									{rowClass}
									headClass={HEAD_CLASS.replace('py-1.5', 'py-0')}
								/>
							{/if}
						{/each}
					</tbody>
				</table>
			</div>
		{/if}

		<!-- Konten und Geldflüsse (Bild 3) -->
		{#if chosen === 'konten'}
			<section class="space-y-2" aria-labelledby="konten-titel">
				<h3 id="konten-titel" class="px-1 ui-section-title">Gesamt je Konto · Monat</h3>
				<ul class="ui-list md:grid md:grid-cols-2 md:divide-y-0">
					{#each p.columns as a (a.id)}
						{@const t = p.totals[a.id] ?? { in: 0, out: 0, net: 0 }}
						<li class="space-y-2 px-4 py-3">
							<div class="flex items-center justify-between gap-2">
								<span class="font-medium">{a.name}{a.isMain ? ' (Hauptkonto)' : ''}</span>
								{#if t.net < 0}
									<span
										class="rounded-full bg-red-100 px-2.5 py-0.5 text-sm font-semibold text-red-800 dark:bg-red-950 dark:text-red-300"
									>
										fehlen {formatEuro(-t.net)}
									</span>
								{:else}
									<span
										class="rounded-full bg-green-100 px-2.5 py-0.5 text-sm font-semibold text-green-800 tabular-nums dark:bg-green-950 dark:text-green-300"
									>
										{formatEuro(t.net, { plus: true })}
									</span>
								{/if}
							</div>
							<dl class="grid grid-cols-[5rem_1fr_auto] items-center gap-x-2 gap-y-1 text-sm">
								<dt class="text-slate-600 dark:text-slate-400">Eingang</dt>
								<dd class="h-2 rounded-full bg-slate-100 dark:bg-slate-800">
									<div
										class="h-2 rounded-full bg-green-600"
										style="width: {(t.in / maxFlow) * 100}%"
									></div>
								</dd>
								<dd class="text-right tabular-nums">{amount(t.in)}</dd>
								<dt class="text-slate-600 dark:text-slate-400">Ausgang</dt>
								<dd class="h-2 rounded-full bg-slate-100 dark:bg-slate-800">
									<div
										class="h-2 rounded-full bg-red-500"
										style="width: {(t.out / maxFlow) * 100}%"
									></div>
								</dd>
								<dd class="text-right tabular-nums">{amount(t.out)}</dd>
							</dl>
						</li>
					{/each}
				</ul>
			</section>
			<section class="space-y-2" aria-labelledby="fluesse-titel">
				<h3 id="fluesse-titel" class="px-1 ui-section-title">Flüsse zwischen Konten</h3>
				{#if p.flows.length === 0}
					<div class="ui-empty">Keine Umbuchungen in dieser Version.</div>
				{:else}
					<ul class="ui-list">
						{#each p.flows as f, i (i)}
							<li class="flex items-center gap-3 px-4 py-3">
								<span class="min-w-0 flex-1">
									<span class="block">
										{f.from} →
										{f.to.length === 1
											? f.to[0].name
											: f.to.map((t) => `${t.name} ${plain(t.cents)}`).join(' · ')}
									</span>
									<span class="block truncate text-sm text-slate-600 dark:text-slate-400">
										{f.items.join(', ')}
									</span>
								</span>
								<span class="font-semibold tabular-nums">{amount(f.total)}</span>
							</li>
						{/each}
					</ul>
				{/if}
			</section>
		{/if}

		<!-- Liquiditätsverlauf (Bild 16) -->
		{#if chosen === 'verlauf'}
			{#if !liquidity}
				<div class="ui-empty">
					<p>Für kein Konto ist der Verlauf eingeschaltet.</p>
					<p class="mt-1">
						Unter <a class="ui-link" href={resolve('/(app)/finanzen/konten')}>Konten</a> beim Hauptkonto
						„Liquiditätsverlauf zeigen“ wählen.
					</p>
				</div>
			{:else}
				{@const l = liquidity}
				{#if p.liquidity.length > 1}
					<div class="flex flex-wrap gap-2">
						{#each p.liquidity as x (x.accountId)}
							<a
								href={href('verlauf', { konto: x.accountId })}
								class={['ui-chip', x.accountId === l.accountId ? 'ui-chip-on' : 'ui-chip-off']}
								aria-current={x.accountId === l.accountId ? 'page' : undefined}
							>
								{x.name}
							</a>
						{/each}
					</div>
				{/if}
				<section class="space-y-3 ui-card">
					<div class="flex flex-wrap justify-between gap-x-4 gap-y-1 text-sm">
						<span>
							<span class="font-semibold">{l.name}</span> · Zyklus {dayLabel(l.start)}–{dayLabel(
								l.end
							)} · Start
							<span class="whitespace-nowrap tabular-nums">{formatEuro(l.startCents)}</span>
							{#if l.startFrom.kind === 'balance'}
								{#if l.startFrom.stale}
									<span class="block text-amber-800 dark:text-amber-300">
										aus dem Stand vom {dayLabel(l.startFrom.date)}{l.startFrom.date.slice(0, 4)},
										<a class="underline" href={resolve('/(app)/finanzen/konten/staende')}>
											älter als der Zyklus
										</a>
									</span>
								{:else}
									<span class="block text-slate-600 dark:text-slate-400">
										passend zum Stand vom {dayLabel(l.startFrom.date)}:
										<span class="whitespace-nowrap tabular-nums">
											{formatEuro(l.startFrom.balanceCents)}
										</span>
									</span>
								{/if}
							{/if}
						</span>
						<span
							class={l.min < l.bufferCents ? 'font-semibold text-red-700 dark:text-red-400' : ''}
						>
							Tiefster Stand <span class="tabular-nums">{formatEuro(l.min)}</span> am {dayLabel(
								l.minDate
							)}
						</span>
						<span class="text-slate-600 dark:text-slate-400">
							Puffer {formatEuro(l.bufferCents, { whole: true })}
						</span>
					</div>
					<LiquidityChart
						start={l.start}
						startCents={l.startCents}
						bufferCents={l.bufferCents}
						days={l.days}
						min={l.min}
						minDate={l.minDate}
						undated={l.undated?.balance ?? null}
						label="Verlauf {l.name}"
					/>
				</section>
				<section class="space-y-2" aria-labelledby="tage-titel">
					<h3 id="tage-titel" class="px-1 ui-section-title">
						Buchungstage {dayLabel(l.start)}–{dayLabel(l.end)}
					</h3>
					<ul class="ui-list">
						{#each l.days as d (d.date)}
							<li
								class={[
									'flex items-start gap-3 px-4 py-3',
									d.belowBuffer && 'bg-amber-50 dark:bg-amber-950/40'
								]}
							>
								<span class="w-10 shrink-0 font-semibold">{dayLabel(d.date)}</span>
								<span class="min-w-0 flex-1 text-sm">
									{#each d.bookings as b, i (i)}
										{i ? ' · ' : ''}{b.name} <Money cents={b.cents} plus />
									{/each}
									{#if d.belowZero}<span class="block font-semibold text-red-700 dark:text-red-400">
											unter 0 €
										</span>
									{:else if d.belowBuffer}<span
											class="block font-semibold text-amber-800 dark:text-amber-300"
										>
											unter dem Puffer
										</span>{/if}
								</span>
								<span
									class={[
										'shrink-0 font-semibold tabular-nums',
										d.balance < 0 && 'text-red-700 dark:text-red-400'
									]}
								>
									{amount(d.balance)}
								</span>
							</li>
						{/each}
						{#if l.undated}
							<li class="flex items-start gap-3 px-4 py-3">
								<span class="w-10 shrink-0 text-sm font-semibold">ohne Tag</span>
								<span class="min-w-0 flex-1 text-sm">
									{#each l.undated.bookings as b, i (i)}{i ? ' · ' : ''}{b.name}
										<Money cents={b.cents} plus />{/each}
								</span>
								<span class="shrink-0 font-semibold tabular-nums">{amount(l.undated.balance)}</span>
							</li>
						{/if}
					</ul>
				</section>
			{/if}
		{/if}
	{/if}
</div>

<Toast message={toast?.message ?? null} undo={toast?.undo} />

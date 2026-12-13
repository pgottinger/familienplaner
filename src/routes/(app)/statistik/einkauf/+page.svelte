<!--
	Einkaufsstatistik aus der Kaufhistorie (Tabelle `purchase`).
	Diagramme: einfarbige Balken (teal-600, in hell und dunkel per Validator geprüft),
	direkte Beschriftung statt Legende (je nur eine Reihe), Tabellenansicht für den Verlauf.
-->
<script lang="ts">
	import { resolve } from '$app/paths';
	import Avatar from '#lib/components/Avatar.svelte';
	import BucketChart from '#lib/components/BucketChart.svelte';
	import StatsPeriodNav from '#lib/components/StatsPeriodNav.svelte';
	import StatsColumns from '#lib/components/StatsColumns.svelte';
	import { enhance } from '$app/forms';
	import Icon from '#lib/components/Icon.svelte';
	import { live } from '#lib/live.svelte.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	live('shopping');

	const s = $derived(data.stats);
	const fmt = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 });
	const fullDateFmt = new Intl.DateTimeFormat('de-DE', {
		day: 'numeric',
		month: 'long',
		year: 'numeric',
		timeZone: 'Europe/Berlin'
	});

	const maxCount = $derived(Math.max(1, ...s.topArticles.map((a) => a.count)));
	const maxListTrips = $derived(Math.max(1, ...s.byList.map((l) => l.trips)));
	const maxPersonTrips = $derived(Math.max(1, ...s.byPerson.map((p) => p.trips)));

	function lastBought(date: Date): string {
		const days = Math.floor((Date.now() - date.getTime()) / 864e5);
		if (days <= 0) return 'zuletzt heute';
		if (days === 1) return 'zuletzt gestern';
		return `zuletzt vor ${days} Tagen`;
	}

	// Ausgaben (Issue #30)
	const sp = $derived(data.spending);
	const euro = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
	const euroShort = new Intl.NumberFormat('de-DE', {
		style: 'currency',
		currency: 'EUR',
		maximumFractionDigits: 0
	});
	const money = (cents: number) => euro.format(cents / 100);
	const maxListCents = $derived(Math.max(1, ...sp.byList.map((l) => l.cents)));
	const tripFmt = new Intl.DateTimeFormat('de-DE', {
		weekday: 'short',
		day: 'numeric',
		month: 'numeric',
		timeZone: 'Europe/Berlin'
	});

	/** Link zum Bearbeiten des Betrags in der Zeile (ohne JavaScript über ?betrag=). */
	const editHref = (id: string | null) =>
		`${resolve('/(app)/statistik/einkauf')}?zeitraum=${data.period}` +
		(id ? `&betrag=${encodeURIComponent(id)}` : '');
	const amountError = $derived(form?.amount ?? null);
	const editing = $derived(amountError?.id ?? data.editId);

	function focusInput(node: HTMLInputElement) {
		node.focus();
		node.select();
	}

	const pct = (value: number, max: number) => `${Math.max(2, (value / max) * 100)}%`;
	const bar = 'rounded-r bg-teal-600';
</script>

<svelte:head>
	<title>Einkaufsstatistik · Familienplaner</title>
</svelte:head>

<div class="space-y-6">
	<!-- Zeitraum -->
	<StatsPeriodNav
		periods={data.periods}
		current={data.period}
		href={resolve('/(app)/statistik/einkauf')}
	/>

	{#if s.totalItems === 0}
		<div class="space-y-2 ui-card text-center">
			<p class="font-medium">Noch keine Einkäufe in diesem Zeitraum.</p>
			<p class="ui-hint">
				Die Statistik füllt sich, sobald ein Einkauf mit „Einkauf abschließen“ beendet wird.
				{#if s.firstPurchaseAt}
					Erster erfasster Einkauf: {fullDateFmt.format(s.firstPurchaseAt)}.
				{/if}
			</p>
		</div>
	{:else}
		<!-- Kennzahlen -->
		<dl class="grid grid-cols-2 gap-3 lg:grid-cols-4">
			<div class="ui-card">
				<dt class="ui-hint">Einkäufe</dt>
				<dd class="mt-1 text-3xl font-bold tabular-nums">{s.totalTrips}</dd>
			</div>
			<div class="ui-card">
				<dt class="ui-hint">pro Woche</dt>
				<dd class="mt-1 text-3xl font-bold tabular-nums">{fmt.format(s.tripsPerWeek)}</dd>
				{#if s.shortHistory}
					<dd class="mt-1 text-xs text-slate-500 dark:text-slate-400">erst wenige Tage erfasst</dd>
				{/if}
			</div>
			<div class="ui-card">
				<dt class="ui-hint">Artikel gekauft</dt>
				<dd class="mt-1 text-3xl font-bold tabular-nums">{s.totalItems}</dd>
			</div>
			<div class="ui-card">
				<dt class="ui-hint">Artikel je Einkauf</dt>
				<dd class="mt-1 text-3xl font-bold tabular-nums">{fmt.format(s.itemsPerTrip)}</dd>
			</div>
		</dl>

		<StatsColumns>
			<!-- Ausgaben (Issue #30) -->
			<section class="space-y-3 ui-card" aria-labelledby="spend-heading">
				<div>
					<h3 id="spend-heading" class="font-bold">Ausgaben</h3>
					<p class="ui-hint">
						{#if sp.tripsWithAmount > 0}
							{sp.tripsWithAmount} von {sp.trips}
							{sp.trips === 1 ? 'Einkauf' : 'Einkäufen'} mit Betrag
						{:else}
							Noch keine Beträge – beim Abschließen eintragen oder unter „Letzte Einkäufe“
							nachtragen.
						{/if}
					</p>
				</div>
				{#if sp.tripsWithAmount > 0}
					<dl class="grid grid-cols-3 gap-2">
						<div>
							<dt class="text-xs text-slate-500 dark:text-slate-400">Summe</dt>
							<dd class="text-lg font-bold tabular-nums">
								{euroShort.format(sp.totalCents / 100)}
							</dd>
						</div>
						<div>
							<dt class="text-xs text-slate-500 dark:text-slate-400">pro Monat</dt>
							<dd class="text-lg font-bold tabular-nums">
								{sp.perMonthCents === null ? '–' : euroShort.format(sp.perMonthCents / 100)}
							</dd>
							{#if sp.perMonthCents === null}
								<dd class="text-xs text-slate-500 dark:text-slate-400">ab 4 Wochen</dd>
							{/if}
						</div>
						<div>
							<dt class="text-xs text-slate-500 dark:text-slate-400">je Einkauf</dt>
							<dd class="text-lg font-bold tabular-nums">{money(sp.perTripCents)}</dd>
						</div>
					</dl>
					<BucketChart
						buckets={sp.buckets.map((b) => ({
							start: b.start,
							values: [Math.round(b.cents / 100)]
						}))}
						granularity={sp.granularity}
						series={['€']}
						label="Ausgaben in Euro pro {sp.granularity === 'week' ? 'Woche' : 'Monat'}"
					/>
					<ul class="space-y-3 border-t border-slate-200 pt-3 dark:border-slate-800">
						{#each sp.byList as l (l.name)}
							<li>
								<div class="flex items-baseline justify-between gap-3">
									<span class="min-w-0 truncate font-medium">{l.name}</span>
									<span class="shrink-0 text-sm tabular-nums">
										<span class="font-semibold">{money(l.cents)}</span>
										<span class="text-slate-500 dark:text-slate-400">
											· Ø {money(Math.round(l.cents / l.trips))}
										</span>
									</span>
								</div>
								<div class="mt-1 h-2" aria-hidden="true">
									<div class="h-full {bar}" style:width={pct(l.cents, maxListCents)}></div>
								</div>
							</li>
						{/each}
					</ul>
				{/if}
			</section>

			<!-- Am meisten gekauft -->
			<section class="space-y-3 ui-card" aria-labelledby="top-heading">
				<h3 id="top-heading" class="font-bold">Am meisten gekauft</h3>
				<ol class="space-y-3">
					{#each s.topArticles as a, i (a.name)}
						<li>
							<div class="flex items-baseline justify-between gap-3">
								<span class="min-w-0 truncate font-medium">
									<span class="text-slate-500 tabular-nums dark:text-slate-400">{i + 1}.</span>
									{a.name}
								</span>
								<span class="shrink-0 text-sm font-semibold tabular-nums">{a.count}×</span>
							</div>
							<div class="mt-1 h-2" aria-hidden="true">
								<div class="h-full {bar}" style:width={pct(a.count, maxCount)}></div>
							</div>
							<p class="mt-1 text-xs text-slate-500 dark:text-slate-400">
								{#if a.avgIntervalDays !== null}
									im Schnitt alle {a.avgIntervalDays}
									{a.avgIntervalDays === 1 ? 'Tag' : 'Tage'} ·
								{/if}
								{lastBought(a.lastBoughtAt)}
							</p>
						</li>
					{/each}
				</ol>
			</section>

			<!-- Einkaufshäufigkeit -->
			<section class="space-y-3 ui-card" aria-labelledby="freq-heading">
				<div>
					<h3 id="freq-heading" class="font-bold">Einkaufshäufigkeit</h3>
					<p class="ui-hint">
						Einkäufe pro {s.granularity === 'week' ? 'Woche' : 'Monat'} · ein Einkauf = alle Käufe einer
						Liste an einem Tag
					</p>
				</div>

				<BucketChart
					buckets={s.buckets.map((b) => ({ start: b.start, values: [b.trips, b.items] }))}
					granularity={s.granularity}
					series={['Einkäufe', 'Artikel']}
					label="Einkäufe pro {s.granularity === 'week' ? 'Woche' : 'Monat'}"
				/>
			</section>

			<!-- Nach Geschäft -->
			<section class="space-y-3 ui-card" aria-labelledby="list-heading">
				<h3 id="list-heading" class="font-bold">Nach Geschäft</h3>
				<ul class="space-y-3">
					{#each s.byList as l (l.id ?? l.name)}
						<li>
							<div class="flex items-baseline justify-between gap-3">
								<span class="min-w-0 truncate font-medium">{l.name}</span>
								<span class="shrink-0 text-sm tabular-nums">
									<span class="font-semibold">{l.trips}</span>
									{l.trips === 1 ? 'Einkauf' : 'Einkäufe'} · {l.items} Artikel
								</span>
							</div>
							<div class="mt-1 h-2" aria-hidden="true">
								<div class="h-full {bar}" style:width={pct(l.trips, maxListTrips)}></div>
							</div>
						</li>
					{/each}
				</ul>
			</section>

			<!-- Wer kauft ein -->
			{#if s.byPerson.length > 0}
				<section class="space-y-3 ui-card" aria-labelledby="person-heading">
					<h3 id="person-heading" class="font-bold">Wer kauft ein</h3>
					<ul class="space-y-3">
						{#each s.byPerson as p (p.id)}
							<li class="flex items-center gap-3">
								{#if p.farbe && p.kuerzel}
									<Avatar person={{ name: p.name, farbe: p.farbe, kuerzel: p.kuerzel }} size="sm" />
								{/if}
								<div class="min-w-0 flex-1">
									<div class="flex items-baseline justify-between gap-3">
										<span class="truncate font-medium">{p.name}</span>
										<span class="shrink-0 text-sm tabular-nums">
											<span class="font-semibold">{p.trips}</span>
											{p.trips === 1 ? 'Einkauf' : 'Einkäufe'} · {p.items} Artikel
										</span>
									</div>
									<div class="mt-1 h-2" aria-hidden="true">
										<div class="h-full {bar}" style:width={pct(p.trips, maxPersonTrips)}></div>
									</div>
								</div>
							</li>
						{/each}
					</ul>
				</section>
			{/if}

			<!-- Letzte Einkäufe mit Betrag zum Nachtragen (inline bearbeiten, 1 Feld) -->
			<!-- eslint-disable svelte/no-navigation-without-resolve -- editHref() baut auf resolve() auf -->
			{#if data.trips.length > 0}
				<section class="space-y-3" aria-labelledby="trips-heading">
					<h3 id="trips-heading" class="ui-section-title">Letzte Einkäufe</h3>
					<ul class="ui-list">
						{#each data.trips as t (t.id)}
							<li class="flex min-h-14 items-center gap-3 px-4 py-2">
								{#if t.person}
									<Avatar person={t.person} size="sm" />
								{:else}
									<span class="size-7 shrink-0"></span>
								{/if}
								<span class="min-w-0 flex-1">
									<span class="block truncate font-medium">{t.listName || 'Gelöschte Liste'}</span>
									<span class="block text-xs text-slate-500 dark:text-slate-400">
										{tripFmt.format(t.at)}{t.count !== null ? ` · ${t.count} Artikel` : ''}
									</span>
								</span>
								{#if editing === t.id}
									<form
										method="POST"
										action="?/amount&zeitraum={data.period}"
										use:enhance
										class="flex shrink-0 items-center gap-1"
									>
										<input type="hidden" name="id" value={t.id} />
										<label for="amount-{t.id}" class="sr-only">Betrag in Euro</label>
										<input
											id="amount-{t.id}"
											name="amount"
											type="text"
											inputmode="decimal"
											autocomplete="off"
											placeholder="0,00"
											value={amountError?.id === t.id ? amountError.value : t.amountInput}
											aria-invalid={amountError?.id === t.id ? 'true' : undefined}
											use:focusInput
											onkeydown={(e) => {
												// Esc = Abbrechen-Link (✕) auslösen
												if (e.key === 'Escape') e.currentTarget.form?.querySelector('a')?.click();
											}}
											class="ui-input mt-0 w-24 text-right tabular-nums"
										/>
										<button
											type="submit"
											class="flex size-11 items-center justify-center rounded-lg text-teal-700 hover:bg-slate-100 dark:text-teal-300 dark:hover:bg-slate-800"
											aria-label="Betrag speichern"
										>
											<Icon name="check" class="size-5" />
										</button>
										<a
											href={editHref(null)}
											data-sveltekit-noscroll
											class="flex size-11 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
											aria-label="Abbrechen"
										>
											<Icon name="x" class="size-5" />
										</a>
									</form>
								{:else}
									<span
										class={[
											'shrink-0 tabular-nums',
											t.amountCents === null
												? 'text-sm text-slate-400 dark:text-slate-500'
												: 'font-semibold'
										]}
									>
										{t.amountCents === null ? 'ohne Betrag' : money(t.amountCents)}
									</span>
									<a
										href={editHref(t.id)}
										data-sveltekit-noscroll
										class="-mr-2 flex size-11 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
										aria-label="Betrag für {t.listName} bearbeiten"
										title="Betrag bearbeiten"
									>
										<Icon name="pencil" class="size-5" />
									</a>
								{/if}
							</li>
						{/each}
					</ul>
					{#if amountError}
						<p class="ui-field-error">{amountError.error}</p>
					{/if}
				</section>
			{/if}
			<!-- eslint-enable svelte/no-navigation-without-resolve -->
		</StatsColumns>

		{#if s.firstPurchaseAt}
			<p class="text-center text-xs text-slate-500 dark:text-slate-400">
				Erfasst seit {fullDateFmt.format(s.firstPurchaseAt)}. Gezählt wird beim Abschließen eines
				Einkaufs.
			</p>
		{/if}
	{/if}
</div>

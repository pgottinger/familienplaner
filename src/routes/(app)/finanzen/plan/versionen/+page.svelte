<!-- Versionen des Plans (Issue #114, US-7, Bild 4): Zeitraum, Zustand, Vergleich mit der
     Vorversion. Ab Tablet stehen die Versionen als kompakte Karten in einer Reihe, damit der
     Vergleich darunter die ganze Breite hat. Der Vergleich besteht aus zwei Karten:
     Unterschiede der Posten und Kaskade. -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import ItemKindBadge from '#lib/components/finance/ItemKindBadge.svelte';
	import { live } from '#lib/live.svelte.ts';
	import { formatEuro } from '#lib/finance/money.ts';
	import { monthShort } from '#lib/finance/months.ts';
	import { ITEM_KIND_LABELS, type ChangeField, type ItemKind } from '#lib/finance/plan.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	live('finance');

	/** Geänderte Konten stehen ausgeschrieben unter dem Posten. */
	const FIELD: Record<Exclude<ChangeField, 'accounts'>, string> = {
		amount: 'Betrag',
		basis: 'Monat/Jahr',
		bookingDay: 'Buchungstag',
		validity: 'Gültigkeit',
		category: 'Kategorie',
		kind: 'Art'
	};
	const KIND: Record<ItemKind, string> = {
		income: 'Einnahmen',
		expense: 'Ausgaben',
		transfer: 'Umbuchungen'
	};
	const fieldsText = (fields: ChangeField[], oldKind: ItemKind | null) =>
		fields
			.filter((f) => f !== 'accounts')
			.map((f) => (f === 'kind' && oldKind ? `vorher ${ITEM_KIND_LABELS[oldKind]}` : FIELD[f]))
			.join(', ');
	const CASCADE = {
		income: 'Einnahmen',
		running: 'Laufende Kosten',
		afterRunning: 'Nach laufenden Kosten',
		saving: 'Sparen',
		afterSaving: 'Nach Sparen',
		other: 'Sonstige Ausgaben',
		free: 'Frei verfügbar'
	} as const;
	const per = (basis: string) => (basis === 'year' ? '/ Jahr' : '/ Monat');
	const range = (v: (typeof data.versions)[number]) =>
		`${monthShort(v.validFrom)}–${v.validTo ? monthShort(v.validTo) : 'offen'}`;
</script>

<svelte:head>
	<title>Versionen · Finanzen · Familienplaner</title>
</svelte:head>

<!-- eslint-disable svelte/no-navigation-without-resolve -- Pfade aus resolve(), nur Query ergänzt -->
<div class="space-y-4">
	<div class="flex items-end justify-between gap-2">
		<div>
			<BackLink href={resolve('/(app)/finanzen/plan')}>Plan</BackLink>
			<h2 class="mt-1 text-2xl font-bold">Versionen</h2>
		</div>
		<a href={resolve('/(app)/finanzen/plan/versionen/neu')} class="ui-btn-primary py-2">
			<Icon name="plus" class="size-5" /> Neue Version
		</a>
	</div>

	<div class="space-y-4">
		{#if data.versions.length === 0}
			<div class="ui-empty">Noch keine Version. Die erste Version beginnt meist im Januar.</div>
		{:else}
			<ul
				class="ui-list md:grid md:grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] md:gap-3 md:divide-y-0 md:overflow-visible md:rounded-none md:border-0 md:bg-transparent md:shadow-none md:dark:bg-transparent"
			>
				{#each data.versions as v (v.id)}
					<li
						class="md:overflow-hidden md:rounded-2xl md:border md:border-slate-200 md:bg-white md:shadow-sm md:dark:border-slate-800 md:dark:bg-slate-900"
					>
						<a
							href={resolve('/(app)/finanzen/plan/versionen/[id]', { id: v.id })}
							class="flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/50"
						>
							<span class="min-w-0 flex-1">
								<span class="flex flex-wrap items-center gap-x-2 gap-y-1">
									<span class="font-semibold">{v.name}</span>
									<span
										class={[
											'rounded-full px-2.5 py-0.5 text-xs font-semibold',
											v.status === 'current'
												? 'bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300'
												: v.status === 'future'
													? 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300'
													: 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
										]}
									>
										{v.locked ? '🔒 ' : ''}{v.status === 'current'
											? 'gilt jetzt'
											: v.status === 'future'
												? `ab ${monthShort(v.validFrom)}`
												: 'abgeschlossen'}
									</span>
								</span>
								<span class="block text-sm text-slate-600 dark:text-slate-400">
									{range(v)} · {v.itemCount} Posten
								</span>
							</span>
							<Icon name="chevronRight" class="size-4 text-slate-400" />
						</a>
					</li>
				{/each}
			</ul>
		{/if}

		{#if data.comparison}
			{@const c = data.comparison}
			<section class="space-y-3" aria-labelledby="vergleich-titel">
				<h3 id="vergleich-titel" class="text-lg font-semibold">{c.to} gegenüber {c.from}</h3>
				{#if data.versions.length > 2}
					<div class="flex flex-wrap gap-2">
						{#each data.versions.slice(0, -1) as v (v.id)}
							<a
								href="?vergleich={v.id}"
								class={['ui-chip', v.id === c.toId ? 'ui-chip-on' : 'ui-chip-off']}
							>
								{v.name}
							</a>
						{/each}
					</div>
				{/if}
				<div class="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
					<div class="space-y-3 ui-card">
						<h4 class="font-semibold">Unterschiede</h4>
						{#each c.groups as g (g.kind)}
							<div>
								<h5 class="flex items-center gap-2 text-sm font-semibold">
									<ItemKindBadge kind={g.kind} decorative />
									{KIND[g.kind]}
								</h5>
								<ul class="mt-1 divide-y divide-slate-200 text-sm dark:divide-slate-800">
									{#each g.changes as x, i (i)}
										<li class="flex justify-between gap-3 py-2 pl-8">
											<span class="min-w-0 break-words">
												{x.name}
												{#if x.status === 'added'}
													<span
														class="rounded bg-teal-100 px-1 text-xs text-teal-800 dark:bg-teal-950 dark:text-teal-300"
													>
														neu
													</span>
												{:else if x.status === 'removed'}
													<span class="rounded bg-slate-200 px-1 text-xs dark:bg-slate-800">
														entfällt
													</span>
												{:else if fieldsText(x.fields, x.oldKind)}
													<span class="text-slate-600 dark:text-slate-400">
														({fieldsText(x.fields, x.oldKind)})
													</span>
												{/if}
												{#if x.accounts}
													<span class="block text-slate-600 dark:text-slate-400">
														Konto vorher: {x.accounts.before}
													</span>
													<span class="block text-slate-600 dark:text-slate-400">
														Konto jetzt: {x.accounts.after}
													</span>
												{/if}
											</span>
											{#if x.delta}<span class="shrink-0 tabular-nums">
													{formatEuro(x.delta, { plus: true })}
													{per(x.basis)}
												</span>{/if}
										</li>
									{/each}
								</ul>
							</div>
						{:else}
							<p class="ui-hint">Keine Unterschiede.</p>
						{/each}
					</div>
					<div class="space-y-2 ui-card">
						<h4 class="font-semibold">Kaskade je Monat</h4>
						<table class="w-full text-sm tabular-nums">
							<caption class="sr-only">Kaskade je Monat vorher und nachher</caption>
							<thead>
								<tr class="text-slate-600 dark:text-slate-400">
									<th scope="col" class="py-1 text-left font-medium">
										<span class="sr-only">Stufe</span>
									</th>
									<th scope="col" class="py-1 pl-2 text-right font-medium sm:pl-3">{c.from}</th>
									<th scope="col" class="py-1 pl-2 text-right font-medium sm:pl-3">{c.to}</th>
									<th scope="col" class="py-1 pl-2 text-right font-medium sm:pl-3">Änderung</th>
								</tr>
							</thead>
							<tbody class="divide-y divide-slate-200 dark:divide-slate-800">
								{#each c.cascade as row (row.key)}
									{@const strong =
										row.key === 'afterRunning' || row.key === 'afterSaving' || row.key === 'free'}
									<tr class={strong ? 'font-semibold' : ''}>
										<th
											scope="row"
											class="py-1.5 text-left font-[inherit] break-words hyphens-auto"
										>
											{CASCADE[row.key]}
										</th>
										<td class="py-1.5 pl-2 text-right whitespace-nowrap sm:pl-3">
											{row.before === null ? '–' : formatEuro(row.before, { symbol: false })}
										</td>
										<td class="py-1.5 pl-2 text-right whitespace-nowrap sm:pl-3">
											{row.after === null ? '–' : formatEuro(row.after, { symbol: false })}
										</td>
										<td class="py-1.5 pl-2 text-right whitespace-nowrap sm:pl-3">
											{row.before === null || row.after === null || row.after === row.before
												? ''
												: formatEuro(row.after - row.before, { symbol: false, plus: true })}
										</td>
									</tr>
								{/each}
								{#each c.perAccount as row (row.id)}
									<tr>
										<th scope="row" class="py-1.5 pl-3 text-left font-normal">
											frei {row.name}
										</th>
										<td class="py-1.5 pl-2 text-right whitespace-nowrap sm:pl-3">
											{row.before === null ? '–' : formatEuro(row.before, { symbol: false })}
										</td>
										<td class="py-1.5 pl-2 text-right whitespace-nowrap sm:pl-3">
											{row.after === null ? '–' : formatEuro(row.after, { symbol: false })}
										</td>
										<td class="py-1.5 pl-2 text-right whitespace-nowrap sm:pl-3">
											{row.before === null || row.after === null || row.after === row.before
												? ''
												: formatEuro(row.after - row.before, { symbol: false, plus: true })}
										</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
				</div>
			</section>
		{/if}
	</div>
</div>

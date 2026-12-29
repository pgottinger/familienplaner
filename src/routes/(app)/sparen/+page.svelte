<!--
	Kindersparplan (Issue #157): Sparkonto eines Kindes mit Stand, dem, was als Nächstes kommt,
	Prognose für zwei Jahre („Was wäre, wenn …?“), Erklärung der Zinsen mit den eigenen Zahlen
	und Kontoauszug. Alle sehen alle Konten; Eltern buchen und ändern den Sparplan.
	Bewusste Abweichung von den UX-Richtlinien (Abschnitt Hilfe): „Wie entstehen Zinsen?“ steht
	auf der Seite, weil die Erklärung für Kinder Inhalt ist und mit den eigenen Zahlen rechnet.
	Ab `lg` zwei Spalten (links Konto und Kontoauszug, rechts Prognose und Zinsen), ab `2xl` drei;
	die Reihenfolge im Dokument bleibt die vom Handy.
-->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import Icon from '#lib/components/Icon.svelte';
	import Toast from '#lib/components/Toast.svelte';
	import ChildChips from '#lib/components/school/ChildChips.svelte';
	import GrowthChart from '#lib/components/savings/GrowthChart.svelte';
	import { live } from '#lib/live.svelte.ts';
	import { euroInput, formatEuro } from '#lib/finance/money.ts';
	import { monthLabel } from '#lib/finance/months.ts';
	import {
		bookingLabel,
		dateLong,
		dayMonthLong,
		ENTRY_KIND_LABELS,
		formatPercent,
		inDays,
		INTERVAL_PHRASES,
		interestLabel,
		monthName,
		TRIAL_RATES
	} from '#lib/savings/format.ts';
	import { accountLink } from '#lib/savings/plan.ts';
	import type { BookingKind } from '#lib/savings/ledger.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	live('savings');

	const base = resolve('/(app)/sparen');
	const holder = $derived(data.holder);
	const account = $derived(data.account);
	const planRate = $derived(account?.rule?.rateCents ?? 0);
	const shownRate = $derived(account?.trialRate ?? planRate);
	const end = $derived(account?.forecast.end ?? null);
	const nextMonths = $derived(account?.nextInterest?.months ?? []);
	const projected = $derived(nextMonths.some((m) => m.month >= data.today.slice(0, 7)));

	const euro = (cents: number) => formatEuro(cents);
	const signed = (cents: number) => formatEuro(cents, { plus: true });

	const ICONS: Record<BookingKind, 'piggy' | 'plus' | 'cart' | 'x'> = {
		rate: 'piggy',
		interest: 'plus',
		deposit: 'plus',
		withdrawal: 'cart',
		skip: 'x'
	};
	const BADGE: Record<BookingKind, string> = {
		rate: 'bg-teal-100 text-teal-700 dark:bg-teal-950 dark:text-teal-300',
		deposit: 'bg-teal-100 text-teal-700 dark:bg-teal-950 dark:text-teal-300',
		interest: 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300',
		withdrawal: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
		skip: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
	};
	const AMOUNT: Record<BookingKind, string> = {
		rate: 'text-teal-700 dark:text-teal-300',
		deposit: 'text-teal-700 dark:text-teal-300',
		interest: 'text-amber-700 dark:text-amber-300',
		withdrawal: '',
		skip: 'text-slate-500 dark:text-slate-400'
	};

	const deleted = $derived(form && 'deletedEntry' in form ? form.deletedEntry : undefined);
	const entryError = $derived(form && 'entryError' in form ? form.entryError : null);
</script>

<svelte:head>
	<title>Sparen · Familienplaner</title>
</svelte:head>

<!-- eslint-disable svelte/no-navigation-without-resolve -- Pfade aus resolve(), nur Query ergänzt -->
<div class={['mx-auto max-w-xl space-y-5', account && 'lg:max-w-none']}>
	{#if !holder || !account}
		<div class="space-y-2 ui-empty">
			<p class="font-medium">Noch kein Sparkonto.</p>
			{#if data.missing.length}
				<p>
					<a href={resolve('/(app)/sparen/sparplan')} class="ui-link">Sparkonto anlegen</a>
				</p>
			{:else if data.editor}
				<p class="ui-hint">Sparkonten gibt es für Personen mit der Rolle „Kind“.</p>
			{:else}
				<p class="ui-hint">Sparkonten legen die Eltern an.</p>
			{/if}
		</div>
	{:else}
		<div class="space-y-5 lg:flex lg:items-start lg:gap-3 lg:space-y-0">
			<div class="flex min-w-0 flex-1 items-start gap-3">
				<div class="min-w-0 flex-1">
					<ChildChips
						options={data.holders}
						selected={holder.id}
						href={(id: string) => accountLink(base, id)}
					/>
				</div>
				{#if data.editor}
					<a
						href="{resolve('/(app)/sparen/sparplan')}?kind={holder.id}"
						class="ui-btn-secondary shrink-0 px-3 py-2 text-sm"
					>
						<Icon name="pencil" class="size-4" /> Bearbeiten
					</a>
				{/if}
			</div>

			{#if data.editor}
				<div class="flex shrink-0 items-center justify-end gap-4">
					{#if data.missing.length}
						<a href={resolve('/(app)/sparen/sparplan')} class="ui-link-tap text-sm">
							Sparkonto anlegen
						</a>
					{/if}
					<a
						href="{resolve('/(app)/sparen/buchung')}?kind={holder.id}"
						class="ui-btn-primary py-2 text-sm"
					>
						<Icon name="plus" class="size-5" /> Buchung
					</a>
				</div>
			{/if}
		</div>

		{#if entryError}<p role="alert" class="ui-alert-error">{entryError}</p>{/if}

		<!-- Zweite Zeile 1fr: Die hohe rechte Spalte zieht Konto und Kontoauszug nicht auseinander. -->
		<div
			class="space-y-5 lg:grid lg:grid-cols-2 lg:grid-rows-[auto_1fr] lg:items-start lg:gap-5 lg:space-y-0 2xl:grid-cols-3"
		>
			<div class="space-y-5">
				<!-- Kontostand -->
				<section class="space-y-3 ui-card">
					<div class="flex items-center gap-3">
						<span
							class="flex size-12 shrink-0 items-center justify-center rounded-full bg-pink-100 text-pink-700 dark:bg-pink-950 dark:text-pink-300"
						>
							<Icon name="piggy" class="size-7" />
						</span>
						<div class="min-w-0">
							<h2 class="truncate text-sm font-normal text-slate-600 dark:text-slate-400">
								{account.self ? 'Dein Sparkonto' : `Sparkonto von ${holder.name}`}
							</h2>
							<p class="text-3xl font-bold tabular-nums">{euro(account.balance)}</p>
						</div>
					</div>
					{#if account.balance > 0}
						<div
							class="flex h-3 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"
							aria-hidden="true"
						>
							<span
								class="bg-teal-600"
								style:width="{Math.max(0, (account.paid / account.balance) * 100)}%"
							></span>
							<span class="bg-amber-400" style:width="{(account.interest / account.balance) * 100}%"
							></span>
						</div>
					{/if}
					<div class="flex flex-wrap justify-between gap-x-4 gap-y-1 text-sm">
						<span class="flex items-center gap-1.5">
							<span class="size-2.5 rounded-full bg-teal-600"></span>
							eingezahlt <b class="tabular-nums">{euro(account.paid)}</b>
						</span>
						<span class="flex items-center gap-1.5">
							<span class="size-2.5 rounded-full bg-amber-400"></span>
							Zinsen <b class="tabular-nums">{euro(account.interest)}</b>
						</span>
					</div>
				</section>

				<!-- Als Nächstes -->
				{#if account.nextInterest || account.nextRate || account.skips.length}
					<section class="space-y-2">
						<h3 class="ui-section-title">Als Nächstes</h3>
						<ul class="ui-list">
							{#if account.nextInterest}
								<li class="flex items-center gap-3 px-4 py-3">
									<span
										class="flex size-9 shrink-0 items-center justify-center rounded-full {BADGE.interest}"
									>
										<Icon name="plus" class="size-5" />
									</span>
									<span class="min-w-0 flex-1">
										<span class="block font-medium">
											{interestLabel(account.nextInterest.months)}
										</span>
										<span class="block text-sm text-slate-600 dark:text-slate-400">
											{dayMonthLong(account.nextInterest.date)} · {inDays(
												data.today,
												account.nextInterest.date
											)}
										</span>
									</span>
									<span class="font-semibold tabular-nums {AMOUNT.interest}">
										{projected ? '≈ ' : ''}{signed(account.nextInterest.cents)}
									</span>
								</li>
							{/if}
							{#if account.nextRate}
								<li class="flex items-center gap-3 px-4 py-3">
									<span
										class="flex size-9 shrink-0 items-center justify-center rounded-full {BADGE.rate}"
									>
										<Icon name="piggy" class="size-5" />
									</span>
									<span class="min-w-0 flex-1">
										<span class="block font-medium">Sparrate</span>
										<span class="block text-sm text-slate-600 dark:text-slate-400">
											{dayMonthLong(account.nextRate.date)} · vom Taschengeld
										</span>
									</span>
									<span class="font-semibold tabular-nums {AMOUNT.rate}">
										{signed(account.nextRate.cents)}
									</span>
								</li>
							{/if}
							{#each account.skips as s (s.entryId)}
								<li class="flex items-center gap-3 px-4 py-3">
									<span
										class="flex size-9 shrink-0 items-center justify-center rounded-full {BADGE.skip}"
									>
										<Icon name="x" class="size-5" />
									</span>
									<span class="min-w-0 flex-1">
										<span class="block font-medium">
											Keine Sparrate im {monthName(s.date.slice(0, 7))}
										</span>
										<span class="block text-sm text-slate-600 dark:text-slate-400">ausgesetzt</span>
									</span>
									{#if data.editor}
										{@render deleteButton(
											s.entryId!,
											`Aussetzen im ${monthName(s.date.slice(0, 7))}`
										)}
									{/if}
								</li>
							{/each}
						</ul>
					</section>
				{/if}
			</div>

			<div
				class="space-y-5 lg:col-start-2 lg:row-span-2 2xl:col-span-2 2xl:grid 2xl:grid-cols-2 2xl:items-start 2xl:gap-5 2xl:space-y-0"
			>
				<!-- Prognose -->
				{#if end}
					<section class="space-y-3 ui-card">
						<h3 class="text-lg font-semibold">So wächst das Geld</h3>
						<p class="text-sm">
							Mit <b>{euro(shownRate)}</b> im Monat sind im <b>{monthLabel(end.month)}</b> etwa
							<b class="text-teal-700 dark:text-teal-300">
								{formatEuro(end.paid + end.interest, { whole: true })}
							</b>
							auf dem Konto. Davon sind
							<b class="text-amber-700 dark:text-amber-300">{euro(end.interest)}</b> Zinsen – Geld, das
							niemand selbst eingezahlt hat.
						</p>
						<GrowthChart
							points={account.forecast.chart}
							label="Sparverlauf bis {monthLabel(end.month)}: etwa {formatEuro(
								end.paid + end.interest,
								{
									whole: true
								}
							)}, davon {euro(end.interest)} Zinsen"
						/>
						<div class="flex gap-4 text-sm">
							<span class="flex items-center gap-1.5">
								<span class="size-2.5 rounded-full bg-teal-600"></span>eingezahlt
							</span>
							<span class="flex items-center gap-1.5">
								<span class="size-2.5 rounded-full bg-amber-400"></span>Zinsen
							</span>
						</div>
						<div class="space-y-2 border-t border-slate-200 pt-3 dark:border-slate-800">
							<p class="text-sm font-medium">Was wäre, wenn im Monat … gespart wird?</p>
							<nav aria-label="Sparrate ausprobieren" class="flex flex-wrap gap-2">
								{#each TRIAL_RATES as r (r)}
									<a
										href={accountLink(base, holder.id, { rate: r === planRate ? null : r })}
										class={['ui-chip', r === shownRate ? 'ui-chip-on' : 'ui-chip-off']}
										aria-current={r === shownRate ? 'true' : undefined}
									>
										{formatEuro(r, { whole: true })}
									</a>
								{/each}
								{#if account.trialRate !== null}
									<a href={accountLink(base, holder.id)} class="ui-chip ui-chip-off">wie geplant</a>
								{/if}
							</nav>
						</div>
					</section>
				{/if}

				<!-- Zinsen erklärt -->
				{#if account.rule && account.rule.interestBp > 0}
					{@const bp = account.rule.interestBp}
					<section class="space-y-3 ui-card">
						<h3 class="text-lg font-semibold">Wie entstehen Zinsen?</h3>
						<p class="text-sm">
							Das Geld liegt bei den Eltern wie auf einer Bank. Dafür, dass es dort liegen bleibt,
							gibt es jedes Jahr <b>{formatPercent(bp)}</b> dazu: Für <b>100 €</b>, die ein ganzes
							Jahr liegen, sind das <b>{euro(bp)}</b>.
						</p>
						<div
							class="flex items-center justify-center gap-2 rounded-xl bg-slate-50 p-3 text-center dark:bg-slate-950"
						>
							<div>
								<div class="text-xl font-bold">100 €</div>
								<div class="text-xs text-slate-500 dark:text-slate-400">am Anfang</div>
							</div>
							<Icon name="chevronRight" class="size-5 shrink-0 text-slate-400" />
							<div>
								<div class="text-xl font-bold text-slate-500 dark:text-slate-400">1 Jahr</div>
								<div class="text-xs text-slate-500 dark:text-slate-400">liegen lassen</div>
							</div>
							<Icon name="chevronRight" class="size-5 shrink-0 text-slate-400" />
							<div>
								<div class="text-xl font-bold">{euro(10_000 + bp)}</div>
								<div class="text-xs text-amber-700 dark:text-amber-300">{signed(bp)} Zinsen</div>
							</div>
						</div>
						<p class="text-sm">
							Jeden Monat wird ein Zwölftel davon ausgerechnet. Aufs Konto kommen die Zinsen
							<b>{INTERVAL_PHRASES[account.rule.interval]}</b>.
						</p>
						{#if account.nextInterest}
							<p class="text-sm">So kommen die nächsten Zinsen zustande:</p>
							<table class="w-full text-sm tabular-nums">
								<thead class="text-left text-xs text-slate-500 dark:text-slate-400">
									<tr>
										<th class="py-1 font-medium">Monat</th>
										<th class="py-1 text-right font-medium">Kontostand</th>
										<th class="py-1 text-right font-medium">× {formatPercent(bp)} ÷ 12</th>
									</tr>
								</thead>
								<tbody class="divide-y divide-slate-200 dark:divide-slate-800">
									{#each nextMonths as m (m.month)}
										<tr>
											<td class="py-1.5">
												{monthName(m.month)}{m.month >= data.today.slice(0, 7) ? ' *' : ''}
											</td>
											<td class="py-1.5 text-right">{euro(m.balance)}</td>
											<td class="py-1.5 text-right {AMOUNT.interest}">{signed(m.cents)}</td>
										</tr>
									{/each}
									<tr class="font-semibold">
										<td class="py-1.5" colspan="2">
											Am {dayMonthLong(account.nextInterest.date)} aufs Konto
										</td>
										<td class="py-1.5 text-right {AMOUNT.interest}">
											{signed(account.nextInterest.cents)}
										</td>
									</tr>
								</tbody>
							</table>
							{#if projected}
								<p class="ui-hint">
									* Monat noch nicht vorbei: Stand am Monatsende, wenn nichts mehr dazukommt.
								</p>
							{/if}
							<p
								class="rounded-lg bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200"
							>
								<b>Zinseszins:</b> Danach gibt es auch auf diese {euro(account.nextInterest.cents)} Zinsen.
								Je länger gespart wird, desto schneller wächst das Geld.
							</p>
						{/if}
					</section>
				{/if}
			</div>

			<!-- Kontoauszug -->
			<section class="space-y-2 lg:col-start-1 lg:row-start-2">
				<h3 class="ui-section-title">Kontoauszug</h3>
				{#if account.statement.length === 0}
					<p class="ui-empty">Noch keine Buchung.</p>
				{:else}
					<ul class="ui-list">
						{#each account.statement as b, i (`${b.date}-${b.kind}-${b.entryId ?? i}`)}
							<li class="flex items-center gap-3 px-4 py-3">
								<span
									class="flex size-9 shrink-0 items-center justify-center rounded-full {BADGE[
										b.kind
									]}"
								>
									<Icon name={ICONS[b.kind]} class="size-5" />
								</span>
								<span class="min-w-0 flex-1">
									<span class="block truncate font-medium">{bookingLabel(b)}</span>
									<span class="block text-sm text-slate-600 dark:text-slate-400">
										{dateLong(b.date)}{b.kind === 'deposit' || b.kind === 'withdrawal'
											? ` · ${ENTRY_KIND_LABELS[b.kind]}`
											: ''}
									</span>
								</span>
								<span class="shrink-0 text-right tabular-nums">
									{#if b.kind !== 'skip'}
										<span class="block font-semibold {AMOUNT[b.kind]}">{signed(b.cents)}</span>
									{/if}
									<span class="block text-xs text-slate-500 dark:text-slate-400">
										{euro(b.balance)}
									</span>
								</span>
								{#if data.editor && b.entryId}
									{@render deleteButton(b.entryId, bookingLabel(b))}
								{/if}
							</li>
						{/each}
					</ul>
					{#if !account.all && account.statementCount > account.statement.length}
						<p class="text-center">
							<a href={accountLink(base, holder.id, { all: true })} class="ui-link-tap text-sm">
								Alle Buchungen ({account.statementCount})
							</a>
						</p>
					{/if}
				{/if}
			</section>
		</div>
	{/if}
</div>

{#snippet deleteButton(id: string, label: string)}
	<form method="POST" action="?/deleteEntry" use:enhance class="shrink-0">
		<input type="hidden" name="person" value={holder?.id} />
		<input type="hidden" name="id" value={id} />
		<button
			type="submit"
			class="flex size-11 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 hover:text-red-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-red-400"
			aria-label="„{label}“ löschen"
			title="Löschen"
		>
			<Icon name="trash" class="size-5" />
		</button>
	</form>
{/snippet}

<Toast
	message={deleted ? `${deleted.note || ENTRY_KIND_LABELS[deleted.kind]} gelöscht` : null}
	undo={{
		action: deleted ? `${accountLink(base, deleted.personId)}&/restoreEntry` : '?/restoreEntry',
		fields: {
			person: deleted?.personId,
			kind: deleted?.kind,
			date: deleted?.date,
			amount: deleted ? euroInput(deleted.cents) : '',
			note: deleted?.note,
			createdBy: deleted?.createdBy,
			createdAt: deleted?.createdAt
		}
	}}
/>
<!-- eslint-enable svelte/no-navigation-without-resolve -->

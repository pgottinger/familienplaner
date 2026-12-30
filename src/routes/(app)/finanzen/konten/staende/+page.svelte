<!-- Stände eintragen (Issue #114, US-9, Bild 7): alle Konten eines Monats, ein Speichern.
     Leere Felder zeigen den Vormonat als Platzhalter und speichern nichts (keine falsche 0). -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Toast from '#lib/components/Toast.svelte';
	import { GROUP_COLORS } from '#lib/components/finance/account-colors.ts';
	import { splitAccounts } from '#lib/finance/accounts.ts';
	import { live } from '#lib/live.svelte.ts';
	import { euroInput, formatEuro } from '#lib/finance/money.ts';
	import { dateLabel, dayLabel, monthLabel } from '#lib/finance/months.ts';
	import { targetOn } from '#lib/finance/savings.ts';
	import {
		applyBalanceEdit,
		balanceChangedMeanwhile,
		balanceCleared,
		balanceDate,
		savedBalancesMessage,
		shownBalance,
		type BalanceEdit,
		type BalanceField
	} from '#lib/finance/balance-edits.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	live('finance');

	type Row = (typeof data.rows)[number];
	type Values = Row['values'];
	const groups = $derived(splitAccounts(data.rows));

	const base = resolve('/(app)/finanzen/konten/staende');
	const monthHref = (id: string) =>
		resolve('/(app)/finanzen/konten/[id]/stand/[monat]', { id, monat: data.month });

	/**
	 * Eigene Eingaben je Konto samt dem Stand, auf dem sie aufbauen (`loaded`, Review S-M1).
	 * Sie gehen vor die Werte vom Server: Eine Live-Meldung ersetzt nichts, was schon getippt
	 * ist; die Zeile sagt dann, dass sich der Stand inzwischen geändert hat.
	 */
	let edits = $state<Record<string, BalanceEdit>>({});
	let editsMonth = $state('');
	/** Eigener Stichtag; null = vorbelegt. */
	let picked = $state<string | null>(null);
	/** Haken „auch für unveränderte Beträge“; null = wie im Formular nach einem Fehler. */
	let allPicked = $state<boolean | null>(null);
	$effect(() => {
		if (editsMonth !== data.month) {
			edits = {};
			picked = null;
			allPicked = null;
			editsMonth = data.month;
		}
	});

	/** Eingaben nach einem Fehler ohne JavaScript behalten (nur für denselben Monat). */
	const kept = $derived(
		form?.values && form.month === data.month
			? new Map(form.values.map((v) => [v.accountId, v]))
			: null
	);
	const errors = $derived<Record<string, string>>(
		(form?.month === data.month ? form?.errors : undefined) ?? {}
	);

	const date = $derived(
		picked ?? (form?.month === data.month ? form?.date : undefined) ?? data.date
	);
	/** Fürs Rechnen immer ein Tag im Monat, auch wenn das Feld gerade leer ist. */
	const entryDate = $derived(date.startsWith(data.month) ? date : data.date);
	const allDates = $derived(
		allPicked ??
			(form?.month === data.month && 'allDates' in form ? (form.allDates ?? false) : false)
	);
	const rowSoll = (r: Row, day: string) => r.target && targetOn([r.target], day);

	/** Angezeigte Werte und `loaded` aus derselben Quelle: Eingabe, sonst Formular, sonst Server. */
	const shown = (r: Row): Values => shownBalance(r.values, kept?.get(r.id), edits[r.id]);

	function edit(r: Row, field: BalanceField, value: string) {
		edits[r.id] = applyBalanceEdit(edits[r.id], shown(r), field, value);
	}

	const toast = $derived(form && 'saved' in form ? savedBalancesMessage(form.saved ?? 0) : null);
	const day = (d: Date) =>
		new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', dateStyle: 'short' }).format(d);
</script>

<svelte:head>
	<title>Stände eintragen · Finanzen · Familienplaner</title>
</svelte:head>

<!-- eslint-disable svelte/no-navigation-without-resolve -- Pfad aus resolve(), nur Query ergänzt -->
<div class="space-y-4">
	<div>
		<BackLink href={resolve('/(app)/finanzen/konten')}>Konten</BackLink>
		<h2 class="mt-1 text-2xl font-bold">Stände eintragen</h2>
	</div>

	<nav aria-label="Monat" class="flex max-w-xl items-center justify-between gap-2 ui-card py-2">
		<a
			href="{base}?monat={data.previousMonth}"
			class="flex size-11 items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
			aria-label="Vormonat"
		>
			<Icon name="chevronLeft" class="size-5" />
		</a>
		<span class="font-semibold">{monthLabel(data.month)}</span>
		{#if data.nextMonth}
			<a
				href="{base}?monat={data.nextMonth}"
				class="flex size-11 items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
				aria-label="Nächster Monat"
			>
				<Icon name="chevronRight" class="size-5" />
			</a>
		{:else}
			<span class="size-11"></span>
		{/if}
	</nav>

	{#if data.rows.length === 0}
		<div class="ui-empty">
			<p class="font-medium">Noch keine Konten</p>
			<p class="mt-1">
				Zuerst unter <a class="ui-link" href={resolve('/(app)/finanzen/konten')}>Konten</a> eins anlegen.
			</p>
		</div>
	{:else}
		{#key data.month}
			<form
				method="POST"
				class="space-y-4"
				use:enhance={() =>
					async ({ result, update }) => {
						if (result.type === 'success') {
							edits = {};
							allPicked = null;
						}
						if (result.type === 'failure' && result.status === 409) {
							const conflicts = (result.data?.conflicts as string[] | undefined) ?? [];
							for (const id of conflicts) delete edits[id];
						}
						await update({ reset: false });
						// Nach einem Konflikt die neuen Stände der anderen Person holen.
						if (result.type === 'failure' && result.status === 409) await invalidateAll();
					}}
			>
				{#if errors.form}<p role="alert" class="ui-alert-error">{errors.form}</p>{/if}
				{#if errors.month}<p role="alert" class="ui-alert-error">{errors.month}</p>{/if}
				<input type="hidden" name="month" value={data.month} />
				<div class="max-w-xl ui-card">
					<label for="stichtag" class="ui-label">Stichtag</label>
					<input
						id="stichtag"
						name="date"
						type="date"
						required
						min="{data.month}-01"
						max={data.date}
						value={date}
						oninput={(e) => (picked = e.currentTarget.value)}
						class="ui-input"
						aria-describedby={errors.date ? 'stichtag-error' : undefined}
					/>
					{#if errors.date}
						<p id="stichtag-error" class="mt-1 ui-field-error">{errors.date}</p>
					{/if}
					{#if data.rows.some((r) => r.date)}
						<label class="mt-2 flex min-h-11 items-center gap-3">
							<input
								type="checkbox"
								name="allDates"
								checked={allDates}
								onchange={(e) => (allPicked = e.currentTarget.checked)}
								class="ui-checkbox"
							/>
							Auch für unveränderte Beträge übernehmen
						</label>
					{/if}
				</div>
				<!-- Gruppen wie auf der Seite „Konten“, ab Desktop in Spalten von oben nach unten (auch die Tab-Taste). -->
				<div class="gap-4 space-y-4 lg:columns-2 2xl:columns-3">
					{#each groups as g (g.key)}
						<section class="break-inside-avoid ui-list" aria-labelledby="gruppe-{g.key}">
							<div class="flex items-center gap-2 bg-slate-50 px-4 py-3 dark:bg-slate-800/50">
								<span class={['size-3 shrink-0 rounded-sm', GROUP_COLORS[g.key]]} aria-hidden="true"
								></span>
								<h3 id="gruppe-{g.key}" class="font-semibold">{g.label}</h3>
							</div>
							<ul class="divide-y divide-slate-200 dark:divide-slate-800">
								{#each g.accounts as r (r.id)}
									{@const v = shown(r)}
									{@const changed = balanceChangedMeanwhile(
										v,
										r.values,
										!!(edits[r.id] || kept?.has(r.id))
									)}
									{@const cleared = balanceCleared(v)}
									{@const rowDate = balanceDate(v, r.values, r.date, entryDate, allDates)}
									{@const soll = rowSoll(r, rowDate)}
									<li class="space-y-2 px-4 py-3">
										<input type="hidden" name="account" value={r.id} />
										<input type="hidden" name="loaded" value={v.loaded} />
										<input type="hidden" name="suggested" value={r.values.suggested} />
										<div>
											<label for="bal-{r.id}" class="block font-medium">{r.name}</label>
											<p class="text-sm text-slate-600 tabular-nums dark:text-slate-400">
												{r.previous !== null
													? `Vormonat ${formatEuro(r.previous)}`
													: 'Vormonat –'}{soll !== null ? ` · Soll ${formatEuro(soll)}` : ''}
											</p>
										</div>
										<div class={['grid gap-2', r.hasPlan ? 'grid-cols-2' : 'grid-cols-1']}>
											<div>
												{#if r.hasPlan}
													<span
														aria-hidden="true"
														class="mb-1 block text-xs text-slate-600 dark:text-slate-400"
													>
														Stand
													</span>
												{/if}
												<input
													id="bal-{r.id}"
													name="balance"
													value={v.balance}
													oninput={(e) => edit(r, 'balance', e.currentTarget.value)}
													placeholder={r.previous !== null ? euroInput(r.previous) : ''}
													inputmode="decimal"
													autocomplete="off"
													class="ui-input text-right tabular-nums"
													aria-invalid={errors[`balance-${r.id}`] ? 'true' : undefined}
													aria-describedby={cleared
														? `bal-${r.id}-status`
														: errors[`balance-${r.id}`]
															? `bal-${r.id}-error`
															: undefined}
												/>
											</div>
											{#if r.hasPlan}
												<div>
													<label
														for="con-{r.id}"
														class="mb-1 block text-xs text-slate-600 dark:text-slate-400"
													>
														davon eingezahlt
													</label>
													<input
														id="con-{r.id}"
														name="contribution"
														value={v.contribution}
														oninput={(e) => edit(r, 'contribution', e.currentTarget.value)}
														inputmode="decimal"
														autocomplete="off"
														class="ui-input text-right tabular-nums"
														aria-describedby={errors[`contribution-${r.id}`]
															? `con-${r.id}-error`
															: undefined}
													/>
												</div>
											{:else}
												<input type="hidden" name="contribution" value={v.contribution} />
											{/if}
										</div>
										{#if errors[`balance-${r.id}`] && !cleared}
											<p id="bal-{r.id}-error" class="ui-field-error">
												{errors[`balance-${r.id}`]}
											</p>
										{/if}
										{#if errors[`contribution-${r.id}`]}
											<p id="con-{r.id}-error" class="ui-field-error">
												{errors[`contribution-${r.id}`]}
											</p>
										{/if}
										<label for="com-{r.id}" class="sr-only">{r.name}: Kommentar</label>
										<input
											id="com-{r.id}"
											name="comment"
											value={v.comment}
											oninput={(e) => edit(r, 'comment', e.currentTarget.value)}
											placeholder="Kommentar (optional)"
											maxlength="500"
											class="ui-input"
											aria-describedby={errors[`comment-${r.id}`] ? `com-${r.id}-error` : undefined}
										/>
										{#if errors[`comment-${r.id}`]}
											<p id="com-{r.id}-error" class="ui-field-error">
												{errors[`comment-${r.id}`]}
											</p>
										{/if}
										<!-- Feste, einzeilige Zeile: Beim Speichern und Tippen springt nichts (F-K9). -->
										<p id="bal-{r.id}-status" class="min-h-5 truncate text-sm">
											{#if changed}
												<span class="text-amber-800 dark:text-amber-300">
													Inzwischen {r.updated?.by ? `von ${r.updated.by} ` : ''}geändert:
													{r.values.balance ? `${r.values.balance} €` : 'gelöscht'}
												</span>
											{:else if cleared}
												<!-- Annahme 1: Ein geleertes Feld löscht nicht. -->
												<span
													class={errors[`balance-${r.id}`]
														? 'text-red-700 dark:text-red-400'
														: 'text-slate-600 dark:text-slate-400'}
												>
													Leeres Feld löscht nicht.
													<a class="ui-link" href={monthHref(r.id)}>Löschen im Monat</a>
												</span>
											{:else if r.date && r.date !== rowDate}
												<span class="text-slate-600 dark:text-slate-400">
													bisher Stand vom {dayLabel(r.date)}, neu vom {dateLabel(rowDate)}
												</span>
											{:else if r.updated}
												<span class="text-slate-600 dark:text-slate-400">
													{r.date ? `Stand ${dayLabel(r.date)} · ` : ''}{r.updated.by
														? `von ${r.updated.by} `
														: ''}am {day(r.updated.at)}
												</span>
											{/if}
										</p>
									</li>
								{/each}
							</ul>
						</section>
					{/each}
				</div>
				<button type="submit" class="ui-btn-primary w-full lg:w-auto lg:min-w-60">Speichern</button>
			</form>
		{/key}
	{/if}
</div>

<Toast message={toast} key={form} />

<!--
	Formular eines Plan-Postens (Issue #114, US-4, Bild 5): Art, Betrag je Monat oder Jahr
	(Monatsanteil ÷ 12 darunter), Kategorie, Konto bzw. Umbuchung auf ein oder mehrere
	Zielkonten, Buchungstag, Fälligkeit, Gültigkeit mit „Ende unsicher“, Anbieter und
	Vertragsnummer (Issue #185), Haken für die Einkommensteuer (Issue #219), Beschreibung. Drei Karten mit Überschrift; ab `lg` steht die
	erste links, die beiden anderen rechts.
	Funktioniert ohne JavaScript; die Felder der Umbuchung blendet CSS (`:has`) ein.
-->
<script lang="ts">
	import { BOOKING_DAY_OPTIONS } from '#lib/finance/booking-day.ts';
	import { enhance } from '$app/forms';
	import Icon from '#lib/components/Icon.svelte';
	import { formatEuro, parseEuro } from '#lib/finance/money.ts';
	import { roundDiv } from '#lib/finance/money.ts';
	import { MONTH_NAMES } from '#lib/finance/months.ts';
	import { STAGE_LABELS, type Stage } from '#lib/finance/plan.ts';
	import MonthInput from '#lib/components/MonthInput.svelte';

	interface Values {
		kind: string;
		name: string;
		categoryId: string;
		amount: string;
		basis: string;
		account: string;
		to: string[];
		toAmount: string[];
		bookingDay: string;
		dueMonths: string[];
		validFrom: string;
		validTo: string;
		endUncertain: boolean;
		provider: string;
		contractNumber: string;
		taxRelevant: boolean;
		description: string;
		loan: string;
		loanPart: string;
	}

	interface Props {
		values: Values;
		errors?: Record<string, string>;
		categories: { id: string; name: string; stage: Stage }[];
		accounts: { id: string; name: string }[];
		/** Kredite für den Verweis (E-20); ohne Kredite fehlt das Feld. */
		loans?: { id: string; name: string }[];
		disabled?: boolean;
		submitLabel: string;
		/** Action des Formulars (Standard: die Seite selbst). */
		action?: string;
		/** Zweiter Knopf „Anlegen und nächster“ mit eigener Action (nur beim Anlegen). */
		nextAction?: string;
		/**
		 * Bisherige Beträge (Nachfolger eines Postens): stehen grau im leeren Feld und gelten,
		 * wenn es leer bleibt.
		 */
		defaults?: { amount: string; toAmount: string[] };
	}

	let {
		values,
		errors = {},
		categories,
		accounts,
		loans = [],
		disabled = false,
		submitLabel,
		action,
		nextAction,
		defaults
	}: Props = $props();

	// Lokaler Zustand nur für Anzeigen (Monatsanteil, Zahl der Zielzeilen).
	// svelte-ignore state_referenced_locally
	let amount = $state(values.amount);
	// svelte-ignore state_referenced_locally
	let basis = $state(values.basis);
	// „als“ folgt dem Namen („…Sondertilgung…“ → Sondertilgung), bis man es selbst wählt; nur
	// solange der Posten noch keinen Kredit hat.
	// svelte-ignore state_referenced_locally
	let loanPart = $state(values.loanPart);
	// svelte-ignore state_referenced_locally
	let loanPartTouched = $state(values.loan !== '');
	function guessLoanPart(name: string) {
		if (!loanPartTouched) loanPart = /sondertilgung/i.test(name) ? 'special' : 'payment';
	}
	// svelte-ignore state_referenced_locally
	let targets = $state(
		values.to.length
			? values.to.map((id, i) => ({ id, amount: values.toAmount[i] ?? '' }))
			: [{ id: '', amount: '' }]
	);
	const share = $derived.by(() => {
		const parsed = parseEuro(amount || defaults?.amount || '');
		return parsed.ok && parsed.cents > 0 ? formatEuro(roundDiv(parsed.cents, 12)) : null;
	});

	const KINDS = [
		['income', 'Einnahme'],
		['expense', 'Ausgabe'],
		['transfer', 'Umbuchung']
	] as const;
	const err = (key: string) => (errors[key] ? `${key}-error` : undefined);
	const stages: Stage[] = ['income', 'running', 'saving', 'other'];
</script>

{#snippet fieldError(key: string)}
	{#if errors[key]}<p id="{key}-error" class="mt-1 ui-field-error">{errors[key]}</p>{/if}
{/snippet}

<form method="POST" {action} class="group/item space-y-4" use:enhance>
	{#if errors.form}
		<p role="alert" class="ui-alert-error">{errors.form}</p>
	{/if}
	<fieldset
		{disabled}
		class="space-y-4 lg:grid lg:grid-cols-2 lg:items-start lg:gap-4 lg:space-y-0"
	>
		<section class="space-y-4 ui-card" aria-labelledby="item-part-amount">
			<h3 id="item-part-amount" class="font-semibold">Betrag und Konto</h3>
			<fieldset>
				<legend class="ui-label">Art</legend>
				<div class="mt-1 flex rounded-xl bg-slate-200/70 p-1 dark:bg-slate-800">
					{#each KINDS as [key, label] (key)}
						<label
							class="flex min-h-11 flex-1 cursor-pointer items-center justify-center rounded-lg text-sm font-semibold text-slate-600 has-checked:bg-white has-checked:text-slate-900 has-checked:shadow-sm dark:text-slate-400 dark:has-checked:bg-slate-950 dark:has-checked:text-white"
						>
							<input
								type="radio"
								name="kind"
								value={key}
								id="kind-{key}"
								checked={values.kind === key}
								class="sr-only"
							/>
							{label}
						</label>
					{/each}
				</div>
				{@render fieldError('kind')}
			</fieldset>

			<div>
				<label for="item-name" class="ui-label">Name</label>
				<input
					id="item-name"
					name="name"
					value={values.name}
					oninput={(e) => guessLoanPart(e.currentTarget.value)}
					maxlength="60"
					required
					class="ui-input"
					aria-invalid={errors.name ? 'true' : undefined}
					aria-describedby={err('name')}
				/>
				{@render fieldError('name')}
			</div>

			<div>
				<div class="grid grid-cols-[1fr_auto] items-end gap-3">
					<div>
						<label for="item-amount" class="ui-label">Betrag</label>
						<div class="relative">
							<input
								id="item-amount"
								name="amount"
								bind:value={amount}
								inputmode="decimal"
								autocomplete="off"
								required={!defaults}
								placeholder={defaults?.amount}
								class="ui-input pr-8 text-right tabular-nums"
								aria-invalid={errors.amount ? 'true' : undefined}
								aria-describedby={err('amount')}
							/>
							<span
								class="pointer-events-none absolute top-1/2 right-3 mt-0.5 -translate-y-1/2 text-slate-500 dark:text-slate-400"
							>
								€
							</span>
						</div>
					</div>
					<fieldset>
						<legend class="sr-only">Betrag gilt</legend>
						<div class="flex rounded-xl bg-slate-200/70 p-1 dark:bg-slate-800">
							{#each [['month', 'je Monat'], ['year', 'Jahr']] as const as [key, label] (key)}
								<label
									class="flex min-h-11 cursor-pointer items-center rounded-lg px-3 text-sm font-semibold text-slate-600 has-checked:bg-white has-checked:text-slate-900 has-checked:shadow-sm dark:text-slate-400 dark:has-checked:bg-slate-950 dark:has-checked:text-white"
								>
									<input type="radio" name="basis" value={key} bind:group={basis} class="sr-only" />
									{label}
								</label>
							{/each}
						</div>
					</fieldset>
				</div>
				{@render fieldError('amount')}
				{#if basis === 'year' && share}
					<p class="mt-1 ui-hint">Monatsanteil {share}</p>
				{/if}
			</div>

			<div>
				<label for="item-category" class="ui-label">Kategorie</label>
				<select
					id="item-category"
					name="categoryId"
					class="ui-input"
					aria-invalid={errors.categoryId ? 'true' : undefined}
					aria-describedby={err('categoryId')}
				>
					{#each stages as stage (stage)}
						{@const list = categories.filter((c) => c.stage === stage)}
						{#if list.length}
							<optgroup label={STAGE_LABELS[stage]}>
								{#each list as c (c.id)}
									<option value={c.id} selected={c.id === values.categoryId}>{c.name}</option>
								{/each}
							</optgroup>
						{/if}
					{/each}
				</select>
				{@render fieldError('categoryId')}
			</div>

			<div>
				<label for="item-account" class="ui-label">
					<span class="group-has-[#kind-income:checked]/item:hidden">Von Konto</span>
					<span class="hidden group-has-[#kind-income:checked]/item:inline">Auf Konto</span>
				</label>
				<select
					id="item-account"
					name="account"
					class="ui-input"
					aria-invalid={errors.account ? 'true' : undefined}
					aria-describedby={err('account')}
				>
					<option value="">Bitte wählen</option>
					{#each accounts as a (a.id)}
						<option value={a.id} selected={a.id === values.account}>{a.name}</option>
					{/each}
				</select>
				{@render fieldError('account')}
			</div>

			<fieldset class="hidden space-y-2 group-has-[#kind-transfer:checked]/item:block">
				<legend class="ui-label">Auf Konto</legend>
				{#each targets as t, i (i)}
					<div class="grid grid-cols-[1fr_8rem] gap-2">
						<select
							name="to"
							aria-label="Zielkonto {i + 1}"
							class="ui-input mt-0"
							bind:value={t.id}
						>
							<option value="">–</option>
							{#each accounts as a (a.id)}
								<option value={a.id}>{a.name}</option>
							{/each}
						</select>
						<input
							name="toAmount"
							aria-label="Betrag für Zielkonto {i + 1}"
							bind:value={t.amount}
							inputmode="decimal"
							placeholder={defaults?.toAmount[i] || (targets.length === 1 ? 'ganzer' : '0,00')}
							class="ui-input mt-0 text-right tabular-nums"
						/>
					</div>
				{/each}
				<noscript>
					<div class="grid grid-cols-[1fr_8rem] gap-2">
						<select name="to" aria-label="Weiteres Zielkonto" class="ui-input mt-0">
							<option value="">–</option>
							{#each accounts as a (a.id)}<option value={a.id}>{a.name}</option>{/each}
						</select>
						<input
							name="toAmount"
							aria-label="Betrag für weiteres Zielkonto"
							inputmode="decimal"
							class="ui-input mt-0 text-right"
						/>
					</div>
				</noscript>
				<button
					type="button"
					class="inline-flex min-h-11 items-center gap-1 text-sm ui-link"
					onclick={() => targets.push({ id: '', amount: '' })}
				>
					<Icon name="plus" class="size-4" /> Weiteres Zielkonto
				</button>
				{@render fieldError('to')}
			</fieldset>
		</section>
		<div class="space-y-4">
			<section class="space-y-4 ui-card" aria-labelledby="item-part-time">
				<h3 id="item-part-time" class="font-semibold">Buchung und Laufzeit</h3>
				<div>
					<label for="item-day" class="ui-label">Buchungstag</label>
					<select
						id="item-day"
						name="bookingDay"
						class="ui-input"
						aria-describedby={err('bookingDay')}
					>
						<option value="">ohne Tag</option>
						{#each BOOKING_DAY_OPTIONS as d (d.value)}
							<option value={String(d.value)} selected={values.bookingDay === String(d.value)}>
								{d.label}
							</option>
						{/each}
					</select>
					{@render fieldError('bookingDay')}
				</div>
				{#if basis === 'year'}
					<!-- Mehrere Fälligkeitsmonate (z. B. vierteljährlich); gerechnet wird ÷ 12, nur der Abgleich mit einem Kredit nutzt den Monat. -->
					<fieldset>
						<legend class="ui-label">Fällig im</legend>
						<div class="mt-1 grid grid-cols-4 gap-1.5 sm:grid-cols-6">
							{#each MONTH_NAMES as m, i (m)}
								<label
									class="flex min-h-11 cursor-pointer items-center justify-center rounded-lg border border-slate-300 text-sm has-checked:border-teal-700 has-checked:bg-teal-700 has-checked:font-semibold has-checked:text-white dark:border-slate-700 dark:has-checked:border-teal-500"
								>
									<input
										type="checkbox"
										name="dueMonths"
										value={String(i + 1)}
										checked={values.dueMonths.includes(String(i + 1))}
										class="sr-only"
									/>
									{m.slice(0, 3)}
								</label>
							{/each}
						</div>
						{@render fieldError('dueMonths')}
					</fieldset>
				{/if}

				<div class="grid grid-cols-2 gap-3">
					<div>
						<label for="item-from" class="ui-label">Gültig ab</label>
						<MonthInput
							id="item-from"
							name="validFrom"
							value={values.validFrom}
							describedby={err('validFrom')}
						/>
						{@render fieldError('validFrom')}
					</div>
					<div>
						<label for="item-to" class="ui-label">Gültig bis</label>
						<MonthInput
							id="item-to"
							name="validTo"
							value={values.validTo}
							describedby={err('validTo')}
						/>
						{@render fieldError('validTo')}
					</div>
				</div>
				<label class="flex min-h-11 items-center gap-3">
					<input
						type="checkbox"
						name="endUncertain"
						checked={values.endUncertain}
						class="ui-checkbox"
					/>
					Ende unsicher
				</label>
			</section>
			<section class="space-y-4 ui-card" aria-labelledby="item-part-contract">
				<h3 id="item-part-contract" class="font-semibold">Vertrag und Notizen</h3>
				<div>
					<label for="item-provider" class="ui-label">Anbieter</label>
					<input
						id="item-provider"
						name="provider"
						value={values.provider}
						maxlength="60"
						autocomplete="off"
						placeholder="z. B. Versicherung, Stromanbieter"
						class="ui-input"
						aria-invalid={errors.provider ? 'true' : undefined}
						aria-describedby={err('provider')}
					/>
					{@render fieldError('provider')}
				</div>
				<div>
					<label for="item-contract" class="ui-label">Vertrags- oder Mitgliedsnummer</label>
					<input
						id="item-contract"
						name="contractNumber"
						value={values.contractNumber}
						maxlength="60"
						autocomplete="off"
						autocapitalize="off"
						spellcheck="false"
						class="ui-input"
						aria-invalid={errors.contractNumber ? 'true' : undefined}
						aria-describedby={err('contractNumber')}
					/>
					{@render fieldError('contractNumber')}
				</div>
				<label class="flex min-h-11 items-center gap-3">
					<input
						type="checkbox"
						name="taxRelevant"
						checked={values.taxRelevant}
						class="ui-checkbox"
					/>
					Relevant für die Einkommensteuer
				</label>

				{#if loans.length}
					<!-- Verweis auf einen Kredit (E-20): Die Kreditseite zeigt, wenn Plan und Kredit abweichen. -->
					<div class="grid grid-cols-2 gap-3">
						<div>
							<label for="item-loan" class="ui-label">Kredit</label>
							<select id="item-loan" name="loan" class="ui-input" aria-describedby={err('loan')}>
								<option value="">keiner</option>
								{#each loans as l (l.id)}
									<option value={l.id} selected={values.loan === l.id}>{l.name}</option>
								{/each}
							</select>
							{@render fieldError('loan')}
						</div>
						<div>
							<label for="item-loan-part" class="ui-label">als</label>
							<select
								id="item-loan-part"
								name="loanPart"
								class="ui-input"
								aria-describedby={err('loanPart')}
								bind:value={loanPart}
								onchange={() => (loanPartTouched = true)}
							>
								<option value="payment">Rate</option>
								<option value="special">Sondertilgung</option>
							</select>
							{@render fieldError('loanPart')}
						</div>
					</div>
				{/if}

				<div>
					<label for="item-description" class="ui-label">Beschreibung</label>
					<textarea
						id="item-description"
						name="description"
						rows="3"
						maxlength="1000"
						class="ui-input"
						aria-describedby={err('description')}>{values.description}</textarea
					>
					{@render fieldError('description')}
				</div>
			</section>
		</div>

		<button type="submit" class="ui-btn-primary w-full">{submitLabel}</button>
		{#if nextAction}
			<button type="submit" formaction={nextAction} class="ui-btn-secondary w-full">
				{submitLabel} und nächster
			</button>
		{/if}
	</fieldset>
</form>

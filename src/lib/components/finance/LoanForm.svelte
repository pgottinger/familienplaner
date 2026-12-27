<!-- Kredit anlegen und bearbeiten (Issue #114, US-12): Eckdaten der Bank, Rate oder anfängliche
     Tilgung in Prozent (die App rechnet daraus die Rate), Sollzins mit drei Nachkommastellen,
     Zinsbindung und Sondertilgungsrecht. Ohne JavaScript bedienbar: Welches Feld zählt,
     bestimmt die Auswahl; das andere blendet CSS (`:has`) aus. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { CONVENTION_LABELS, LOAN_CONVENTIONS } from '#lib/finance/loan.ts';
	import MonthInput from '#lib/components/MonthInput.svelte';

	interface Props {
		values: {
			name: string;
			bank: string;
			accountId: string;
			principal: string;
			disbursedOn: string;
			firstPaymentMonth: string;
			ratePct: string;
			paymentMode: string;
			payment: string;
			repaymentPct: string;
			fixedUntil: string;
			specialLimitPct: string;
			convention: string;
			description: string;
			loaded: string;
		};
		errors?: Record<string, string>;
		accounts: { id: string; name: string }[];
		submitLabel: string;
	}

	let { values, errors = {}, accounts, submitLabel }: Props = $props();
	const err = (key: string) => (errors[key] ? `loan-${key}-error` : undefined);
	const MODES = [
		['rate', 'Rate'],
		['repayment', 'Anfängliche Tilgung']
	] as const;
</script>

{#snippet fieldError(key: string)}
	{#if errors[key]}<p id="loan-{key}-error" class="mt-1 ui-field-error">{errors[key]}</p>{/if}
{/snippet}

<form method="POST" action="?/save" class="group/loan space-y-4" use:enhance>
	<input type="hidden" name="loaded" value={values.loaded} />
	<div
		class="space-y-4 ui-card lg:grid lg:grid-cols-2 lg:items-start lg:space-y-0 lg:gap-x-6 lg:gap-y-4"
	>
		<div>
			<label for="loan-name" class="ui-label">Name</label>
			<input
				id="loan-name"
				name="name"
				value={values.name}
				maxlength="40"
				required
				placeholder="Baudarlehen"
				class="ui-input"
				aria-describedby={err('name')}
			/>
			{@render fieldError('name')}
		</div>
		<div class="grid grid-cols-2 gap-3">
			<div>
				<label for="loan-bank" class="ui-label">Bank</label>
				<input
					id="loan-bank"
					name="bank"
					value={values.bank}
					maxlength="40"
					class="ui-input"
					aria-describedby={err('bank')}
				/>
				{@render fieldError('bank')}
			</div>
			<div>
				<label for="loan-account" class="ui-label">Rate von Konto</label>
				<select
					id="loan-account"
					name="accountId"
					class="ui-input"
					aria-describedby={err('accountId')}
				>
					<option value="">–</option>
					{#each accounts as a (a.id)}
						<option value={a.id} selected={values.accountId === a.id}>{a.name}</option>
					{/each}
				</select>
				{@render fieldError('accountId')}
			</div>
		</div>
		<div class="grid grid-cols-2 gap-3">
			<div>
				<label for="loan-principal" class="ui-label">Darlehensbetrag</label>
				<input
					id="loan-principal"
					name="principal"
					value={values.principal}
					inputmode="decimal"
					autocomplete="off"
					required
					class="ui-input text-right tabular-nums"
					aria-describedby={err('principal')}
				/>
				{@render fieldError('principal')}
			</div>
			<div>
				<label for="loan-disbursed" class="ui-label">Auszahlung am</label>
				<input
					id="loan-disbursed"
					name="disbursedOn"
					type="date"
					value={values.disbursedOn}
					class="ui-input"
					aria-describedby={err('disbursedOn')}
				/>
				{@render fieldError('disbursedOn')}
			</div>
		</div>
		<div class="grid grid-cols-2 gap-3">
			<div>
				<label for="loan-first" class="ui-label">Erste Rate</label>
				<MonthInput
					id="loan-first"
					name="firstPaymentMonth"
					value={values.firstPaymentMonth}
					required
					describedby={err('firstPaymentMonth')}
				/>
				{@render fieldError('firstPaymentMonth')}
			</div>
			<div>
				<label for="loan-rate" class="ui-label">Sollzins p. a. in %</label>
				<input
					id="loan-rate"
					name="ratePct"
					value={values.ratePct}
					inputmode="decimal"
					autocomplete="off"
					required
					placeholder="3,800"
					class="ui-input text-right tabular-nums"
					aria-describedby={err('ratePct')}
				/>
				{@render fieldError('ratePct')}
			</div>
		</div>
		<fieldset>
			<legend class="ui-label">Monatliche Rate als</legend>
			<div class="mt-1 flex rounded-xl bg-slate-200/70 p-1 dark:bg-slate-800">
				{#each MODES as [key, label] (key)}
					<label
						class="flex min-h-11 flex-1 cursor-pointer items-center justify-center rounded-lg text-sm font-semibold text-slate-600 has-checked:bg-white has-checked:text-slate-900 has-checked:shadow-sm dark:text-slate-400 dark:has-checked:bg-slate-950 dark:has-checked:text-white"
					>
						<input
							type="radio"
							name="paymentMode"
							value={key}
							id="loan-mode-{key}"
							checked={values.paymentMode === key}
							class="sr-only"
						/>
						{label}
					</label>
				{/each}
			</div>
			{@render fieldError('paymentMode')}
		</fieldset>
		<div class="group-has-[#loan-mode-repayment:checked]/loan:hidden">
			<label for="loan-payment" class="ui-label">Rate je Monat</label>
			<input
				id="loan-payment"
				name="payment"
				value={values.payment}
				inputmode="decimal"
				autocomplete="off"
				class="ui-input text-right tabular-nums"
				aria-describedby={err('payment')}
			/>
			{@render fieldError('payment')}
		</div>
		<div class="hidden group-has-[#loan-mode-repayment:checked]/loan:block">
			<label for="loan-repayment" class="ui-label">Anfängliche Tilgung p. a. in %</label>
			<input
				id="loan-repayment"
				name="repaymentPct"
				value={values.repaymentPct}
				inputmode="decimal"
				autocomplete="off"
				placeholder="2"
				class="ui-input text-right tabular-nums"
				aria-describedby={err('repaymentPct') ?? 'loan-repayment-hint'}
			/>
			<p id="loan-repayment-hint" class="mt-1 ui-hint">Rate = (Sollzins + Tilgung) × Betrag ÷ 12</p>
			{@render fieldError('repaymentPct')}
		</div>
		<div class="grid grid-cols-2 gap-3">
			<div>
				<label for="loan-fixed" class="ui-label">Zinsbindung bis</label>
				<MonthInput
					id="loan-fixed"
					name="fixedUntil"
					value={values.fixedUntil}
					describedby={err('fixedUntil')}
				/>
				{@render fieldError('fixedUntil')}
			</div>
			<div>
				<label for="loan-limit" class="ui-label">Sondertilgungsrecht %</label>
				<input
					id="loan-limit"
					name="specialLimitPct"
					value={values.specialLimitPct}
					inputmode="decimal"
					autocomplete="off"
					placeholder="5"
					class="ui-input text-right tabular-nums"
					aria-describedby={err('specialLimitPct') ?? 'loan-limit-hint'}
				/>
				<p id="loan-limit-hint" class="mt-1 ui-hint">des Darlehens je Jahr</p>
				{@render fieldError('specialLimitPct')}
			</div>
		</div>
		{#if LOAN_CONVENTIONS.length === 1}
			<!-- Nur eine Rechenweise: als Text statt Auswahl (Review F8). -->
			<input type="hidden" name="convention" value={LOAN_CONVENTIONS[0]} />
			<p class="text-sm text-slate-600 dark:text-slate-400">
				Zinsrechnung: {CONVENTION_LABELS[LOAN_CONVENTIONS[0]]}
			</p>
		{:else}
			<div>
				<label for="loan-convention" class="ui-label">Zinsrechnung</label>
				<select
					id="loan-convention"
					name="convention"
					class="ui-input"
					aria-describedby={err('convention')}
				>
					{#each LOAN_CONVENTIONS as c (c)}
						<option value={c} selected={values.convention === c}>{CONVENTION_LABELS[c]}</option>
					{/each}
				</select>
				{@render fieldError('convention')}
			</div>
		{/if}
		<div class="lg:col-span-2">
			<label for="loan-description" class="ui-label">Beschreibung</label>
			<textarea
				id="loan-description"
				name="description"
				rows="3"
				maxlength="1000"
				class="ui-input"
				aria-describedby={err('description')}>{values.description}</textarea
			>
			{@render fieldError('description')}
		</div>
	</div>
	{#if errors.form}<p role="alert" class="ui-alert-error">{errors.form}</p>{/if}
	<button type="submit" class="ui-btn-primary w-full lg:w-auto lg:min-w-60">{submitLabel}</button>
</form>

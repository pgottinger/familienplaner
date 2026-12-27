<!-- Einstellungen der Rente (Issue #153, R-1 bis R-4): Personen, Vermögen, Wohnen, Annahmen.
     Felder, die nur zu einer Auswahl gehören, blendet CSS (`:has`) ein – auch ohne JavaScript. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import { monthShort } from '#lib/finance/months.ts';
	import { INSURANCE_LABELS, INSURANCES, SCENARIO_LABELS } from '#lib/finance/retirement.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const values = $derived(form?.values ?? data.values);
	const personValues = $derived(form?.personValues ?? data.personValues);
	const errors = $derived<Record<string, string>>(form?.errors ?? {});
	const loan = $derived(data.loans.find((l) => l.end));
	const YEARS = Array.from({ length: 21 }, (_, i) => String(55 + i));
	const COLUMNS = [
		{ suffix: 'Cautious', name: SCENARIO_LABELS.cautious },
		{ suffix: '', name: SCENARIO_LABELS.middle },
		{ suffix: 'Optimistic', name: SCENARIO_LABELS.optimistic }
	] as const;
	const RATES = [
		{ key: 'inflation', label: 'Inflation' },
		{ key: 'pensionGrowth', label: 'Renten steigen um' },
		{ key: 'returnBefore', label: 'Rendite ohne Sparplan' },
		{ key: 'returnAfter', label: 'Rendite in der Rente' }
	] as const;
	const MONTHS = Array.from({ length: 12 }, (_, i) => String(i));
</script>

<svelte:head>
	<title>Einstellungen · Rente · Finanzen · Familienplaner</title>
</svelte:head>

{#snippet field(name: string, label: string, value: string, hint = '')}
	<div>
		<label for={name} class="ui-label">{label}</label>
		<input
			id={name}
			{name}
			{value}
			inputmode="decimal"
			autocomplete="off"
			class="ui-input text-right tabular-nums"
			aria-describedby={errors[name] ? `${name}-error` : hint ? `${name}-hint` : undefined}
		/>
		{#if hint}<p id="{name}-hint" class="mt-1 ui-hint">{hint}</p>{/if}
		{#if errors[name]}<p id="{name}-error" class="mt-1 ui-field-error">{errors[name]}</p>{/if}
	</div>
{/snippet}

{#snippet option(name: string, value: string, current: string, title: string, sub: string)}
	<label
		class="flex items-start gap-3 rounded-xl border border-slate-200 p-3 has-checked:border-teal-600 has-checked:bg-teal-50 dark:border-slate-700 dark:has-checked:border-teal-500 dark:has-checked:bg-teal-950/60"
	>
		<input
			type="radio"
			{name}
			{value}
			checked={current === value}
			class="mt-0.5 size-5 shrink-0 border-slate-300 text-teal-700 focus:ring-teal-600 dark:border-slate-600 dark:bg-slate-950"
		/>
		<span>
			<span class="block font-medium">{title}</span>
			<span class="block text-sm text-slate-600 dark:text-slate-400">{sub}</span>
		</span>
	</label>
{/snippet}

<div class="max-w-xl space-y-4 lg:max-w-5xl">
	<div>
		<BackLink href={resolve('/(app)/finanzen/rente')}>Rente</BackLink>
		<h2 class="mt-1 text-2xl font-bold">Einstellungen</h2>
	</div>

	<form
		method="POST"
		class="space-y-4 lg:grid lg:grid-cols-2 lg:items-start lg:gap-4 lg:space-y-0"
		use:enhance={() =>
			async ({ update }) =>
				update({ reset: false })}
	>
		<input type="hidden" name="loaded" value={form?.loaded ?? data.loaded} />
		{#if Object.keys(errors).length}
			<p role="alert" class="ui-alert-error lg:col-span-2">
				{errors.form ?? 'Bitte die markierten Felder prüfen.'}
			</p>
		{/if}

		{#each data.persons as p (p.id)}
			{@const v = personValues[p.id]}
			<fieldset class="group space-y-3 ui-card">
				<legend class="float-left mb-1 w-full text-lg font-semibold">{p.name}</legend>
				<div class="clear-both grid gap-3 sm:grid-cols-2">
					<div>
						<label for="birthDate-{p.id}" class="ui-label">Geburtsdatum</label>
						<input
							id="birthDate-{p.id}"
							name="birthDate-{p.id}"
							type="date"
							value={v.birthDate}
							class="ui-input"
							aria-describedby={errors[`birthDate-${p.id}`] ? `birthDate-${p.id}-error` : undefined}
						/>
						{#if errors[`birthDate-${p.id}`]}
							<p id="birthDate-{p.id}-error" class="mt-1 ui-field-error">
								{errors[`birthDate-${p.id}`]}
							</p>
						{/if}
					</div>
					<div>
						<span class="ui-label" id="retire-{p.id}">Rente mit</span>
						<div class="grid grid-cols-2 gap-2" role="group" aria-labelledby="retire-{p.id}">
							<select name="retireYears-{p.id}" class="ui-input" aria-label="Jahre">
								{#each YEARS as y (y)}
									<option value={y} selected={v.retireYears === y}>{y} Jahre</option>
								{/each}
							</select>
							<select name="retireMonths-{p.id}" class="ui-input" aria-label="Monate">
								{#each MONTHS as m (m)}
									<option value={m} selected={v.retireMonths === m}>
										{m}
										{m === '1' ? 'Monat' : 'Monate'}
									</option>
								{/each}
							</select>
						</div>
					</div>
				</div>
				{#if p.start && p.standardMonth}
					<p class="ui-hint">
						Rente ab {monthShort(p.start)}{p.start === p.standardMonth
							? ', ohne Abschlag'
							: `. Ohne Abschlag ab ${monthShort(p.standardMonth)}`}.
					</p>
				{/if}
				<div>
					<label for="insurance-{p.id}" class="ui-label">Krankenversicherung in der Rente</label>
					<select id="insurance-{p.id}" name="insurance-{p.id}" class="ui-input">
						{#each INSURANCES as k (k)}
							<option value={k} selected={v.insurance === k}>{INSURANCE_LABELS[k]}</option>
						{/each}
					</select>
				</div>
				<div
					class="hidden grid-cols-2 items-end gap-3 group-has-[option[value=private]:checked]:grid"
				>
					{@render field(`insuranceAmount-${p.id}`, 'Beitrag heute (€)', v.insuranceAmount)}
					{@render field(`insuranceGrowth-${p.id}`, 'Steigt im Jahr (%)', v.insuranceGrowth)}
					<div class="col-span-2">
						{@render field(
							`insuranceSubsidy-${p.id}`,
							'Zuschuss der Rentenversicherung (€)',
							v.insuranceSubsidy,
							'wird vom Beitrag abgezogen'
						)}
					</div>
				</div>
				{#if data.persons.length > 1}
					{@render field(
						`salary-${p.id}`,
						'Nettogehalt bis zur Rente (€ im Monat)',
						v.salary,
						'nur für die Zeit, in der erst eine Person in Rente ist'
					)}
				{/if}
			</fieldset>
		{/each}

		<fieldset class="group space-y-3 ui-card">
			<legend class="float-left mb-1 w-full text-lg font-semibold">Depots und Sparkonten</legend>
			<div class="clear-both space-y-3">
				{@render option(
					'consume',
					'yes',
					values.consume,
					'Verzehr',
					'Das Geld wird nach und nach aufgebraucht.'
				)}
				{@render option(
					'consume',
					'no',
					values.consume,
					'Kein Verzehr',
					'Ihr nehmt nur die Erträge über der Inflation. Die Kaufkraft bleibt erhalten.'
				)}
				{#if errors.consume}<p class="ui-field-error">{errors.consume}</p>{/if}
			</div>
			<div class="hidden group-has-[[value=yes]:checked]:block">
				{@render field(
					'consumeUntilAge',
					'Reicht bis Alter (jüngste Person)',
					values.consumeUntilAge,
					data.consumeUntil ? `Bis ${monthShort(data.consumeUntil)}.` : ''
				)}
			</div>
			{@render field('reserve', 'Notgroschen, bleibt immer übrig (€)', values.reserve)}
		</fieldset>

		<fieldset class="group space-y-3 ui-card">
			<legend class="float-left mb-1 w-full text-lg font-semibold">Altersvorsorgekonten</legend>
			<div class="clear-both space-y-3">
				{@render option(
					'pensionConsume',
					'yes',
					values.pensionConsume,
					'Verzehr',
					'Das Geld wird nach und nach aufgebraucht.'
				)}
				{@render option(
					'pensionConsume',
					'no',
					values.pensionConsume,
					'Kein Verzehr',
					'Ihr nehmt nur die Erträge über der Inflation. Die Kaufkraft bleibt erhalten.'
				)}
				{#if errors.pensionConsume}<p class="ui-field-error">{errors.pensionConsume}</p>{/if}
			</div>
			<div class="hidden group-has-[[value=yes]:checked]:block">
				{@render field(
					'pensionUntilAge',
					'Reicht bis Alter (jüngste Person)',
					values.pensionUntilAge,
					data.pensionUntil ? `Bis ${monthShort(data.pensionUntil)}.` : ''
				)}
			</div>
		</fieldset>

		<fieldset class="group space-y-3 ui-card">
			<legend class="float-left mb-1 w-full text-lg font-semibold">Wohnen</legend>
			<div class="clear-both space-y-3">
				{@render option(
					'housing',
					'owned',
					values.housing,
					'Eigenheim, abbezahlt',
					loan?.end
						? `${loan.name} endet laut Tilgungsplan ${monthShort(loan.end)}.`
						: 'Kreditraten zählen nicht zum Bedarf.'
				)}
				{@render option(
					'housing',
					'loan',
					values.housing,
					'Eigenheim mit laufendem Kredit',
					'Die Rate zählt bis zum Ende des Kredits zum Bedarf.'
				)}
				{@render option(
					'housing',
					'rent',
					values.housing,
					'Miete',
					'Die Miete steigt mit einem eigenen Satz.'
				)}
				{#if errors.housing}<p class="ui-field-error">{errors.housing}</p>{/if}
			</div>
			<div class="hidden grid-cols-2 items-end gap-3 group-has-[[value=rent]:checked]:grid">
				{@render field('rent', 'Miete heute (€)', values.rent)}
				{@render field('rentGrowth', 'Steigt im Jahr (%)', values.rentGrowth)}
			</div>
			<div class="group-has-[[value=rent]:checked]:hidden">
				{@render field('maintenance', 'Instandhaltung im Monat (€)', values.maintenance)}
			</div>
		</fieldset>

		{#if data.persons.length > 1}
			<fieldset class="space-y-3 ui-card">
				<legend class="float-left mb-1 w-full text-lg font-semibold">Steuererklärung</legend>
				<div class="clear-both space-y-3">
					{@render option(
						'jointTax',
						'yes',
						values.jointTax,
						'Gemeinsam',
						'Verheiratet oder in Lebenspartnerschaft, mit Splittingtarif.'
					)}
					{@render option('jointTax', 'no', values.jointTax, 'Getrennt', 'Jede Person für sich.')}
					{#if errors.jointTax}<p class="ui-field-error">{errors.jointTax}</p>{/if}
				</div>
			</fieldset>
		{/if}

		<fieldset class="space-y-3 ui-card">
			<legend class="float-left mb-1 w-full text-lg font-semibold">Annahmen im Jahr</legend>
			<div
				class="clear-both grid grid-cols-[minmax(0,1fr)_repeat(3,4.25rem)] items-center gap-2 text-sm"
			>
				<span></span>
				{#each COLUMNS as c (c.suffix)}
					<span class="text-center text-xs text-slate-600 dark:text-slate-400">{c.name}</span>
				{/each}
				{#each RATES as rate (rate.key)}
					<span>{rate.label}</span>
					{#each COLUMNS as c (c.suffix)}
						{@const name = `${rate.key}${c.suffix}` as const}
						<input
							id={name}
							{name}
							value={values[name]}
							inputmode="decimal"
							autocomplete="off"
							class="ui-input px-2 text-right tabular-nums"
							aria-label="{rate.label}, {c.name}, in Prozent"
							aria-invalid={errors[name] ? 'true' : undefined}
							aria-describedby={errors[name] ? `${name}-error` : undefined}
						/>
					{/each}
					{#each COLUMNS as c (c.suffix)}
						{@const name = `${rate.key}${c.suffix}`}
						{#if errors[name]}
							<p id="{name}-error" class="col-span-4 ui-field-error">
								{c.name}: {errors[name]}
							</p>
						{/if}
					{/each}
				{/each}
			</div>
			<p class="ui-hint">Alle Werte in Prozent. Das große Ergebnis rechnet mit „mittel“.</p>
		</fieldset>

		<button
			type="submit"
			class="ui-btn-primary w-full lg:col-span-2 lg:w-auto lg:min-w-60 lg:justify-self-start"
		>
			Speichern
		</button>
	</form>
</div>

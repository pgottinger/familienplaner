<!-- Einnahme in der Rente anlegen oder bearbeiten (Issue #153). Die gesetzliche Rente fragt nur
     die zwei Beträge und das Datum aus der Renteninformation ab. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import MonthInput from '#lib/components/MonthInput.svelte';

	interface Props {
		values: Record<string, string>;
		errors: Record<string, string>;
		persons: { id: string; name: string }[];
		loaded?: string;
		action?: string;
		submitLabel?: string;
	}

	let {
		values,
		errors,
		persons,
		loaded = '',
		action = '?/save',
		submitLabel = 'Speichern'
	}: Props = $props();
	const statutory = $derived(values.kind === 'statutory');
	const err = (key: string) => (errors[key] ? `income-${key}-error` : undefined);
</script>

{#snippet nr(n: number)}
	<span
		class="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-teal-700 text-sm font-bold text-white"
	>
		{n}
	</span>
{/snippet}

{#snippet fieldError(key: string)}
	{#if errors[key]}<p id="income-{key}-error" class="mt-1 ui-field-error">{errors[key]}</p>{/if}
{/snippet}

{#snippet euroField(key: string, label: string, n = 0)}
	<div>
		<label for="income-{key}" class="ui-label">
			<span class="flex items-center gap-2">
				{#if n}{@render nr(n)}{/if}{label}
			</span>
		</label>
		<input
			id="income-{key}"
			name={key}
			value={values[key]}
			inputmode="decimal"
			autocomplete="off"
			required
			class="ui-input text-right tabular-nums"
			aria-describedby={err(key)}
		/>
		{@render fieldError(key)}
	</div>
{/snippet}

{#snippet select(key: string, label: string, options: [string, string][])}
	<div>
		<label for="income-{key}" class="ui-label">{label}</label>
		<select id="income-{key}" name={key} class="ui-input" aria-describedby={err(key)}>
			{#each options as [value, text] (value)}
				<option {value} selected={values[key] === value}>{text}</option>
			{/each}
		</select>
		{@render fieldError(key)}
	</div>
{/snippet}

{#if statutory}
	<section class="space-y-3 ui-card">
		<h3 class="font-semibold">Hier stehen die Zahlen im Brief</h3>
		<div
			class="space-y-2 rounded-lg border border-slate-300 bg-slate-50 p-3 text-sm dark:border-slate-700 dark:bg-slate-950"
		>
			<p class="font-semibold">Ihre Renteninformation</p>
			<div class="space-y-2 border border-slate-400 p-2 dark:border-slate-600">
				<p class="flex justify-between gap-3 text-slate-600 dark:text-slate-400">
					<span>Rente wegen voller Erwerbsminderung</span><span>…</span>
				</p>
				<p class="flex items-center justify-between gap-2">
					<span>Bislang erreichte Rentenanwartschaft</span>{@render nr(1)}
				</p>
				<p class="flex items-center justify-between gap-2">
					<span>Rente bei Beiträgen wie in den letzten fünf Jahren</span>{@render nr(2)}
				</p>
			</div>
			<p class="text-slate-600 line-through dark:text-slate-400">
				Mit Rentenanpassung von 1 % … von 2 % …
			</p>
		</div>
		<p class="ui-hint">
			Nicht die höheren Beträge mit Rentenanpassung nehmen. Die Anpassung rechnet die App selbst.
		</p>
	</section>
{/if}

<form
	method="POST"
	{action}
	class="space-y-4"
	use:enhance={() =>
		async ({ update }) =>
			update({ reset: false })}
>
	<input type="hidden" name="loaded" value={loaded} />
	<input type="hidden" name="kind" value={values.kind} />
	{#if errors.form ?? errors.kind}
		<p role="alert" class="ui-alert-error">{errors.form ?? errors.kind}</p>
	{/if}
	<div class="space-y-4 ui-card">
		{@render select(
			'personId',
			'Person',
			persons.map((p) => [p.id, p.name])
		)}
		{#if statutory}
			{@render euroField('reached', 'Bisher erreicht (€ im Monat)', 1)}
			{@render euroField('amount', 'Bei weiteren Beiträgen (€ im Monat)', 2)}
		{:else}
			<div>
				<label for="income-name" class="ui-label">Name</label>
				<input
					id="income-name"
					name="name"
					value={values.name}
					maxlength="60"
					class="ui-input"
					aria-describedby={err('name')}
				/>
				{@render fieldError('name')}
			</div>
			{@render select('payout', 'Auszahlung', [
				['monthly', 'jeden Monat'],
				['once', 'einmalig']
			])}
			{@render euroField('amount', 'Betrag (€)')}
			{@render select('valueBasis', 'Der Betrag gilt', [
				['start', 'in Euro bei Beginn der Zahlung'],
				['today', 'in heutiger Kaufkraft']
			])}
			{@render select('tax', 'Besteuerung', [
				['full', 'voll steuerpflichtig (Betriebsrente, Riester)'],
				['yield', 'nur Ertragsanteil (private Rente)'],
				['cohort', 'wie gesetzliche Rente (Basisrente)'],
				['free', 'steuerfrei']
			])}
			<div class="grid grid-cols-2 items-end gap-3">
				<div>
					<label for="income-fromMonth" class="ui-label">Ab Monat (leer = Rentenbeginn)</label>
					<MonthInput
						id="income-fromMonth"
						name="fromMonth"
						value={values.fromMonth}
						describedby={err('fromMonth')}
					/>
					{@render fieldError('fromMonth')}
				</div>
				<div>
					<label for="income-growth" class="ui-label">Steigt danach im Jahr (%)</label>
					<input
						id="income-growth"
						name="growth"
						value={values.growth}
						inputmode="decimal"
						autocomplete="off"
						class="ui-input text-right tabular-nums"
						aria-describedby={err('growth')}
					/>
					{@render fieldError('growth')}
				</div>
			</div>
		{/if}
		<div>
			<label for="income-statedOn" class="ui-label">
				{statutory ? 'Datum des Briefs' : 'Stand (optional)'}
			</label>
			<input
				id="income-statedOn"
				name="statedOn"
				type="date"
				value={values.statedOn}
				required={statutory}
				class="ui-input"
				aria-describedby={err('statedOn')}
			/>
			{@render fieldError('statedOn')}
		</div>
		<div>
			<label for="income-note" class="ui-label">Notiz (optional)</label>
			<input
				id="income-note"
				name="note"
				value={values.note}
				maxlength="500"
				placeholder="z. B. Ordner Rente"
				class="ui-input"
				aria-describedby={err('note')}
			/>
			{@render fieldError('note')}
		</div>
	</div>
	<button type="submit" class="ui-btn-primary w-full">{submitLabel}</button>
</form>

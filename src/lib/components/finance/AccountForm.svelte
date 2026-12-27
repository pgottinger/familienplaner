<!-- Formular eines Kontos (Issue #114, US-3): ohne IBAN und Kontonummer (E-8). -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import {
		ACCOUNT_KIND_LABELS,
		ACCOUNT_KINDS,
		hasAttorney,
		toggleAttorney
	} from '#lib/finance/accounts.ts';
	import { CHURCH_TAX_RATES, PARTIAL_EXEMPTIONS } from '#lib/finance/savings.ts';
	import MonthInput from '#lib/components/MonthInput.svelte';

	interface Props {
		values: {
			name: string;
			kind: string;
			bank: string;
			ownerPersonId: string;
			powerOfAttorney: string;
			description: string;
			isMain: boolean;
			liquidity: boolean;
			cycleStartDay: string;
			startBalance: string;
			startFromBalance: boolean;
			buffer: string;
			taxAllowance: string;
			partialExemption: string;
			churchTax: string;
			vlStart: string;
			vlAvailable: string;
		};
		errors?: Record<string, string>;
		persons: { id: string; name: string; isParent: boolean }[];
		submitLabel: string;
	}

	let { values, errors = {}, persons, submitLabel }: Props = $props();
	const err = (key: string) => (errors[key] ? `acc-${key}-error` : undefined);
	// Steuerfelder nur bei der Art Depot, Laufzeit nur bei VL (ohne JavaScript nach der gespeicherten Art).
	// svelte-ignore state_referenced_locally
	let kind = $state(values.kind);
	// Vollmacht: Die Chips der Eltern füllen das Textfeld, frei tippen geht weiter.
	// svelte-ignore state_referenced_locally
	let powerOfAttorney = $state(values.powerOfAttorney);
	const parents = $derived(persons.filter((p) => p.isParent));

	// Markieren als Hauptkonto schaltet den Verlauf ein (E-21) – außer, man hat den Haken
	// „Liquiditätsverlauf“ selbst gesetzt oder entfernt (dann gilt er, `liquidityChosen`).
	let liquidityChosen = $state(false);
	/** Stand von „Liquiditätsverlauf“ vor dem automatischen Setzen, sonst null. */
	let liquidityBefore: boolean | null = null;
	function onMainChange(e: Event & { currentTarget: HTMLInputElement }) {
		const liquidity = e.currentTarget.form?.elements.namedItem('liquidity');
		if (!(liquidity instanceof HTMLInputElement) || liquidityChosen) return;
		if (e.currentTarget.checked) {
			liquidityBefore = liquidity.checked;
			liquidity.checked = true;
		} else if (liquidityBefore !== null) {
			// Gleich wieder abgehakt: automatisch gesetzten Haken zurücknehmen.
			liquidity.checked = liquidityBefore;
			liquidityBefore = null;
		}
	}
</script>

{#snippet fieldError(key: string)}
	{#if errors[key]}<p id="acc-{key}-error" class="mt-1 ui-field-error">{errors[key]}</p>{/if}
{/snippet}

<form
	method="POST"
	action="?/save"
	class="space-y-4 lg:grid lg:grid-cols-2 lg:items-start lg:gap-4 lg:space-y-0"
	use:enhance
>
	{#if errors.form}<p role="alert" class="ui-alert-error lg:col-span-2">{errors.form}</p>{/if}
	<div class="space-y-4 ui-card">
		<div>
			<label for="acc-name" class="ui-label">Name</label>
			<input
				id="acc-name"
				name="name"
				value={values.name}
				maxlength="40"
				required
				class="ui-input"
				aria-describedby={err('name')}
			/>
			{@render fieldError('name')}
		</div>
		<div class="grid grid-cols-2 gap-3">
			<div>
				<label for="acc-kind" class="ui-label">Art</label>
				<select
					id="acc-kind"
					name="kind"
					class="ui-input"
					aria-describedby={err('kind')}
					bind:value={kind}
				>
					{#each ACCOUNT_KINDS as k (k)}
						<option value={k} selected={values.kind === k}>{ACCOUNT_KIND_LABELS[k]}</option>
					{/each}
				</select>
				{@render fieldError('kind')}
			</div>
			<div>
				<label for="acc-owner" class="ui-label">Inhaber</label>
				<select
					id="acc-owner"
					name="ownerPersonId"
					class="ui-input"
					aria-describedby={err('ownerPersonId')}
				>
					<option value="">gemeinsam</option>
					{#each persons as p (p.id)}
						<option value={p.id} selected={values.ownerPersonId === p.id}>{p.name}</option>
					{/each}
				</select>
				{@render fieldError('ownerPersonId')}
			</div>
		</div>
		<div>
			<label for="acc-bank" class="ui-label">Bank</label>
			<input
				id="acc-bank"
				name="bank"
				value={values.bank}
				maxlength="40"
				class="ui-input"
				aria-describedby={err('bank')}
			/>
			{@render fieldError('bank')}
		</div>
		<div>
			<label for="acc-attorney" class="ui-label">Vollmacht</label>
			<input
				id="acc-attorney"
				name="powerOfAttorney"
				bind:value={powerOfAttorney}
				maxlength="100"
				autocomplete="off"
				placeholder="Wer hat eine Vollmacht?"
				class="ui-input"
				aria-describedby={err('powerOfAttorney')}
			/>
			{#if parents.length}
				<div class="mt-2 flex flex-wrap gap-2" role="group" aria-label="Vollmacht für Eltern">
					{#each parents as p (p.id)}
						{@const on = hasAttorney(powerOfAttorney, p.name)}
						<button
							type="button"
							class={['ui-chip', on ? 'ui-chip-on' : 'ui-chip-off']}
							aria-pressed={on}
							onclick={() => (powerOfAttorney = toggleAttorney(powerOfAttorney, p.name))}
						>
							{p.name}
						</button>
					{/each}
				</div>
			{/if}
			{@render fieldError('powerOfAttorney')}
		</div>
		<div>
			<label for="acc-description" class="ui-label">Beschreibung</label>
			<textarea
				id="acc-description"
				name="description"
				rows="3"
				maxlength="1000"
				class="ui-input"
				aria-describedby={err('description')}>{values.description}</textarea
			>
			<p class="mt-1 ui-hint">Keine IBAN, Kontonummer oder Zugangsdaten.</p>
			{@render fieldError('description')}
		</div>
	</div>

	<div class="space-y-4 ui-card">
		<label class="flex min-h-11 items-center gap-3">
			<input
				type="checkbox"
				name="isMain"
				checked={values.isMain}
				class="ui-checkbox"
				onchange={onMainChange}
			/>
			<span>
				Hauptkonto <span class="block text-sm text-slate-600 dark:text-slate-400">
					Gehaltskonto; die Kaskade fasst alle Hauptkonten zusammen
				</span>
			</span>
		</label>
		<label class="flex min-h-11 items-center gap-3">
			<input
				type="checkbox"
				name="liquidity"
				checked={values.liquidity}
				class="ui-checkbox"
				onchange={() => (liquidityChosen = true)}
			/>
			Liquiditätsverlauf zeigen
		</label>
		<input type="hidden" name="liquidityChosen" value={liquidityChosen ? '1' : ''} />
		<label class="flex min-h-11 items-center gap-3">
			<input
				type="checkbox"
				name="startFromBalance"
				checked={values.startFromBalance}
				class="ui-checkbox"
			/>
			<span>
				Startstand aus dem letzten Monatsstand
				<span class="block text-sm text-slate-600 dark:text-slate-400">
					sonst und ohne Monatsstand gilt der Startstand unten
				</span>
			</span>
		</label>
		<div class="grid grid-cols-3 gap-3">
			<div>
				<label for="acc-day" class="ui-label">Gehaltstag</label>
				<select
					id="acc-day"
					name="cycleStartDay"
					class="ui-input"
					aria-describedby={err('cycleStartDay')}
				>
					{#each Array.from({ length: 31 }, (_, i) => i + 1) as d (d)}
						<option value={String(d)} selected={values.cycleStartDay === String(d)}>{d}.</option>
					{/each}
				</select>
				{@render fieldError('cycleStartDay')}
			</div>
			<div>
				<label for="acc-start" class="ui-label">Startstand</label>
				<input
					id="acc-start"
					name="startBalance"
					value={values.startBalance}
					inputmode="decimal"
					class="ui-input text-right tabular-nums"
					aria-describedby={err('startBalance')}
				/>
				{@render fieldError('startBalance')}
			</div>
			<div>
				<label for="acc-buffer" class="ui-label">Puffer</label>
				<input
					id="acc-buffer"
					name="buffer"
					value={values.buffer}
					inputmode="decimal"
					class="ui-input text-right tabular-nums"
					aria-describedby={err('buffer')}
				/>
				{@render fieldError('buffer')}
			</div>
		</div>
	</div>
	{#if kind === 'depot'}
		<div class="space-y-4 ui-card">
			<h3 class="font-medium">Steuern</h3>
			<div>
				<label for="acc-allowance" class="ui-label">Freistellungsauftrag je Jahr</label>
				<input
					id="acc-allowance"
					name="taxAllowance"
					value={values.taxAllowance}
					inputmode="decimal"
					autocomplete="off"
					placeholder="0"
					class="ui-input text-right tabular-nums"
					aria-describedby={err('taxAllowance')}
				/>
				{@render fieldError('taxAllowance')}
			</div>
			<div class="space-y-4">
				<div>
					<label for="acc-exemption" class="ui-label">Teilfreistellung</label>
					<select
						id="acc-exemption"
						name="partialExemption"
						class="ui-input"
						aria-describedby={err('partialExemption')}
					>
						{#each PARTIAL_EXEMPTIONS as o (o.bp)}
							<option value={String(o.bp)} selected={values.partialExemption === String(o.bp)}>
								{o.label}
							</option>
						{/each}
					</select>
					{@render fieldError('partialExemption')}
				</div>
				<div>
					<label for="acc-church" class="ui-label">Kirchensteuer</label>
					<select
						id="acc-church"
						name="churchTax"
						class="ui-input"
						aria-describedby={err('churchTax')}
					>
						{#each CHURCH_TAX_RATES as o (o.bp)}
							<option value={String(o.bp)} selected={values.churchTax === String(o.bp)}>
								{o.label}
							</option>
						{/each}
					</select>
					{@render fieldError('churchTax')}
				</div>
			</div>
		</div>
	{/if}
	{#if kind === 'vl'}
		<div class="space-y-4 ui-card">
			<h3 class="font-medium">Laufzeit</h3>
			<p class="ui-hint">Sechs Jahre sparen, ein Jahr Ruhezeit, dann auszahlbar.</p>
			<div>
				<label for="acc-vl-start" class="ui-label">Erste Rate (Vertragsbeginn)</label>
				<MonthInput
					id="acc-vl-start"
					name="vlStart"
					value={values.vlStart}
					describedby={err('vlStart') ?? 'acc-vl-start-hint'}
				/>
				<p id="acc-vl-start-hint" class="mt-1 ui-hint">leer = Beginn des Sparplans</p>
				{@render fieldError('vlStart')}
			</div>
			<div>
				<label for="acc-vl-available" class="ui-label">Auszahlbar ab (optional)</label>
				<MonthInput
					id="acc-vl-available"
					name="vlAvailable"
					value={values.vlAvailable}
					describedby={err('vlAvailable') ?? 'acc-vl-available-hint'}
				/>
				<p id="acc-vl-available-hint" class="mt-1 ui-hint">
					leer = sieben Jahre nach der ersten Rate; sonst laut Vertrag
				</p>
				{@render fieldError('vlAvailable')}
			</div>
		</div>
	{/if}
	<button
		type="submit"
		class="ui-btn-primary w-full lg:col-span-2 lg:w-auto lg:min-w-60 lg:justify-self-start"
	>
		{submitLabel}
	</button>
</form>

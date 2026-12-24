<!-- Fassung eines Fördermodells (Issue #114, US-16, Bild 9): Grundzulage als Stufen
     „Anteil bis Betrag“, Kinderzulage, Bedingungen, staatliche Einzahlung und Pflichtfeld
     Quelle. Ohne JavaScript bedienbar: Es steht immer eine leere Stufe zum Ausfüllen da,
     „＋ Stufe“ fügt mit JavaScript weitere hinzu. Leere Felder = Regel gibt es nicht. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import Icon from '#lib/components/Icon.svelte';
	import type { RuleValues } from '#lib/server/finance/pension-parse.ts';

	interface Props {
		values: RuleValues;
		errors?: Record<string, string>;
		submitLabel: string;
	}

	let { values, errors = {}, submitLabel }: Props = $props();

	// Stufen als bearbeitbare Zeilen, plus eine leere zum Ergänzen. Die Seite setzt die Form
	// per {#key} neu auf, wenn sich die gespeicherten Werte ändern.
	// svelte-ignore state_referenced_locally
	let tiers = $state(
		[...values.tierUpto.map((upto, i) => ({ upto, share: values.tierShare[i] ?? '' }))].concat({
			upto: '',
			share: ''
		})
	);
	// svelte-ignore state_referenced_locally
	let childMode = $state(values.childMode);
	// svelte-ignore state_referenced_locally
	let minMode = $state(values.minMode);
	const err = (key: string) => (errors[key] ? `rule-${key}-error` : undefined);
	const max = 20;
</script>

{#snippet fieldError(key: string)}
	{#if errors[key]}<p id="rule-{key}-error" class="mt-1 ui-field-error">{errors[key]}</p>{/if}
{/snippet}

{#snippet euroField(id: string, name: keyof RuleValues, label: string, hint = '')}
	<div>
		<label for="rule-{id}" class="ui-label">{label}</label>
		<input
			id="rule-{id}"
			{name}
			value={values[name]}
			inputmode="decimal"
			autocomplete="off"
			class="ui-input text-right tabular-nums"
			aria-describedby={err(name) ?? (hint ? `rule-${id}-hint` : undefined)}
		/>
		{#if hint}<p id="rule-{id}-hint" class="mt-1 ui-hint">{hint}</p>{/if}
		{@render fieldError(name)}
	</div>
{/snippet}

{#snippet numberField(id: string, name: keyof RuleValues, label: string)}
	<div>
		<label for="rule-{id}" class="ui-label">{label}</label>
		<input
			id="rule-{id}"
			{name}
			value={values[name]}
			inputmode="numeric"
			autocomplete="off"
			class="ui-input text-right tabular-nums"
			aria-describedby={err(name)}
		/>
		{@render fieldError(name)}
	</div>
{/snippet}

<form
	method="POST"
	action="?/save"
	class="space-y-4"
	use:enhance={() =>
		async ({ update }) =>
			update({ reset: false })}
>
	<input type="hidden" name="loaded" value={values.loaded} />
	<div class="grid grid-cols-2 gap-3 ui-card">
		{@render numberField('from', 'fromYear', 'Gilt ab Beitragsjahr')}
		<div>
			<label for="rule-checked" class="ui-label">Geprüft am</label>
			<input
				id="rule-checked"
				name="checkedOn"
				type="date"
				value={values.checkedOn}
				class="ui-input"
				aria-describedby={err('checkedOn')}
			/>
			{@render fieldError('checkedOn')}
		</div>
		<div class="col-span-2">
			<label for="rule-source" class="ui-label">Quelle</label>
			<textarea
				id="rule-source"
				name="source"
				rows="2"
				maxlength="500"
				required
				class="ui-input"
				aria-describedby={err('source') ?? 'rule-source-hint'}>{values.source}</textarea
			>
			<p id="rule-source-hint" class="mt-1 ui-hint">Gesetz, Fundstelle oder Link</p>
			{@render fieldError('source')}
		</div>
	</div>

	<fieldset class="space-y-3 ui-card">
		<legend class="float-left mb-1 w-full font-semibold">Grundzulage</legend>
		<p class="ui-hint">
			Stufen gelten nacheinander: „50 % bis 360 €“ und „25 % bis 1.800 €“ heißt 25 % für den Teil
			von 360,01 bis 1.800 €.
		</p>
		<ol class="space-y-2" aria-describedby={err('tiers')}>
			{#each tiers as t, i (i)}
				<li class="grid grid-cols-[1fr_1fr_auto] items-end gap-2">
					<div>
						<label for="rule-tier-share-{i}" class="ui-label">Anteil in %</label>
						<input
							id="rule-tier-share-{i}"
							name="tierShare"
							bind:value={t.share}
							inputmode="decimal"
							autocomplete="off"
							class="ui-input text-right tabular-nums"
						/>
					</div>
					<div>
						<label for="rule-tier-upto-{i}" class="ui-label">bis Eigenbeitrag</label>
						<input
							id="rule-tier-upto-{i}"
							name="tierUpto"
							bind:value={t.upto}
							inputmode="decimal"
							autocomplete="off"
							class="ui-input text-right tabular-nums"
						/>
					</div>
					<button
						type="button"
						class="flex size-11 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
						aria-label="Stufe {i + 1} entfernen"
						onclick={() => (tiers = tiers.filter((_, j) => j !== i))}
					>
						<Icon name="x" class="size-5" />
					</button>
				</li>
			{/each}
		</ol>
		{#if tiers.length < max}
			<button
				type="button"
				class="inline-flex min-h-11 items-center gap-1 ui-link"
				onclick={() => (tiers = [...tiers, { upto: '', share: '' }])}
			>
				<Icon name="plus" class="size-4" /> Stufe
			</button>
		{/if}
		{@render fieldError('tiers')}
		<div class="grid grid-cols-2 gap-3">
			{@render euroField('base-fixed', 'baseFixed', 'Fester Betrag')}
			{@render euroField('base-max', 'baseMax', 'Höchstens')}
		</div>
	</fieldset>

	<fieldset class="space-y-3 ui-card">
		<legend class="float-left mb-1 w-full font-semibold">Kinderzulage je Kind</legend>
		<div>
			<label for="rule-child-mode" class="ui-label">Art</label>
			<select
				id="rule-child-mode"
				name="childMode"
				bind:value={childMode}
				class="ui-input"
				aria-describedby={err('childMode')}
			>
				<option value="none">keine</option>
				<option value="share">Anteil am Eigenbeitrag</option>
				<option value="fixed">fester Betrag</option>
			</select>
			{@render fieldError('childMode')}
		</div>
		{#if childMode !== 'fixed'}
			<div>
				<label for="rule-child-share" class="ui-label">Anteil in %</label>
				<input
					id="rule-child-share"
					name="childShare"
					value={values.childShare}
					inputmode="decimal"
					autocomplete="off"
					class="ui-input text-right tabular-nums"
					aria-describedby={err('childShare')}
				/>
				{@render fieldError('childShare')}
			</div>
		{/if}
		{#if childMode !== 'share'}
			{@render euroField('child-fixed', 'childFixed', 'Fester Betrag')}
			<div class="grid grid-cols-2 gap-3">
				{@render numberField('child-before-year', 'childBeforeYear', 'Kinder geboren vor')}
				{@render euroField('child-before', 'childBeforeCents', 'bekommen')}
			</div>
		{/if}
		{@render euroField('child-max', 'childMax', 'Höchstens je Kind')}
	</fieldset>

	<fieldset class="space-y-3 ui-card">
		<legend class="float-left mb-1 w-full font-semibold">Bedingungen</legend>
		<div>
			<label for="rule-min-mode" class="ui-label">Mindesteigenbeitrag</label>
			<select
				id="rule-min-mode"
				name="minMode"
				bind:value={minMode}
				class="ui-input"
				aria-describedby={err('minMode')}
			>
				<option value="none">keiner</option>
				<option value="fixed">fester Betrag</option>
				<option value="income">Anteil am Vorjahreseinkommen</option>
			</select>
			{@render fieldError('minMode')}
		</div>
		{#if minMode !== 'income'}
			{@render euroField('min-fixed', 'minFixed', 'Mindesteigenbeitrag im Jahr')}
		{/if}
		{#if minMode !== 'fixed'}
			<div class="grid grid-cols-2 gap-3">
				<div>
					<label for="rule-min-share" class="ui-label">Anteil in %</label>
					<input
						id="rule-min-share"
						name="minIncomeShare"
						value={values.minIncomeShare}
						inputmode="decimal"
						autocomplete="off"
						class="ui-input text-right tabular-nums"
						aria-describedby={err('minIncomeShare')}
					/>
					{@render fieldError('minIncomeShare')}
				</div>
				{@render euroField('min-cap', 'minCap', 'höchstens inkl. Zulagen')}
			</div>
			{@render euroField('min-floor', 'minFloor', 'mindestens (Sockel)')}
		{/if}
		<label class="flex min-h-11 items-center gap-3">
			<input
				type="checkbox"
				name="minProportional"
				checked={values.minProportional}
				class="size-5 accent-teal-700"
			/>
			<span>Darunter Zulage anteilig kürzen (sonst keine Zulage)</span>
		</label>
		<div class="grid grid-cols-2 gap-3">
			{@render euroField('starter', 'starterCents', 'Einmalbonus')}
			{@render numberField('starter-age', 'starterAge', 'unter Alter')}
		</div>
		{@render euroField(
			'eligible-max',
			'eligibleMax',
			'Förderfähiger Eigenbeitrag höchstens',
			'im Jahr; darüber zählt der Betrag nicht'
		)}
	</fieldset>

	<fieldset class="space-y-3 ui-card">
		<legend class="float-left mb-1 w-full font-semibold">Staatliche Einzahlung je Monat</legend>
		<p class="ui-hint">Für die Frühstart-Rente; sonst leer lassen.</p>
		<div class="grid grid-cols-2 gap-3">
			{@render euroField('state', 'stateCents', 'Betrag je Monat')}
			{@render numberField('state-year', 'stateFromBirthYear', 'ab Jahrgang')}
			{@render numberField('state-from', 'stateFromAge', 'ab Geburtstag Nr.')}
			{@render numberField('state-below', 'stateBelowAge', 'bis vor Geburtstag Nr.')}
		</div>
	</fieldset>

	<div class="ui-card">
		<label for="rule-note" class="ui-label">Notiz</label>
		<textarea
			id="rule-note"
			name="note"
			rows="3"
			maxlength="1000"
			class="ui-input"
			aria-describedby={err('note')}>{values.note}</textarea
		>
		{@render fieldError('note')}
	</div>

	{#if errors.form}<p role="alert" class="ui-alert-error">{errors.form}</p>{/if}
	<button type="submit" class="ui-btn-primary w-full">{submitLabel}</button>
</form>

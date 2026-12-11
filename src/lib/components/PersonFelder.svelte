<!--
	Formularfelder Name, Kürzel und Farbe (auch von /einrichtung genutzt),
	optional die Google-E-Mail für die Kalender-Zuordnung (`withGoogleEmail`).
	Die Farbauswahl sind Radio-Buttons, damit sie ohne JavaScript funktioniert.
-->
<script lang="ts">
	type Farbe = { name: string; hex: string };
	type Errors = Partial<Record<'name' | 'kuerzel' | 'farbe' | 'googleEmail', string>>;

	let {
		farben,
		values = {},
		errors = {},
		idPrefix = 'person',
		withGoogleEmail = false
	}: {
		farben: readonly Farbe[];
		values?: { name?: string; kuerzel?: string; farbe?: string; googleEmail?: string | null };
		errors?: Errors;
		idPrefix?: string;
		/** Feld „Google-E-Mail“ anzeigen (Personenverwaltung, nicht bei der Ersteinrichtung). */
		withGoogleEmail?: boolean;
	} = $props();

	// svelte-ignore state_referenced_locally
	let selected = $state(values.farbe ?? farben[0]?.hex);
</script>

<div class="space-y-4">
	<div>
		<label for="{idPrefix}-name" class="ui-label">Name</label>
		<input
			id="{idPrefix}-name"
			name="name"
			type="text"
			required
			maxlength="40"
			autocomplete="off"
			value={values.name ?? ''}
			aria-invalid={errors.name ? 'true' : undefined}
			class="ui-input"
		/>
		{#if errors.name}<p class="mt-1 ui-field-error">{errors.name}</p>{/if}
	</div>

	<div>
		<label for="{idPrefix}-kuerzel" class="ui-label">
			Kürzel <span class="font-normal text-slate-500 dark:text-slate-400">
				(1–3 Zeichen, z. B. „A“)
			</span>
		</label>
		<input
			id="{idPrefix}-kuerzel"
			name="kuerzel"
			type="text"
			required
			maxlength="3"
			autocomplete="off"
			value={values.kuerzel ?? ''}
			aria-invalid={errors.kuerzel ? 'true' : undefined}
			class="ui-input max-w-24"
		/>
		{#if errors.kuerzel}<p class="mt-1 ui-field-error">{errors.kuerzel}</p>{/if}
	</div>

	<fieldset>
		<legend class="ui-label">Farbe</legend>
		<div class="mt-2 grid grid-cols-4 gap-2">
			{#each farben as farbe (farbe.hex)}
				<label class="cursor-pointer">
					<input
						type="radio"
						name="farbe"
						value={farbe.hex}
						bind:group={selected}
						class="peer sr-only"
					/>
					<span
						class="flex h-12 items-center justify-center rounded-lg text-xs font-medium text-white ring-offset-2 ring-offset-white peer-checked:ring-2 peer-checked:ring-slate-900 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4 peer-focus-visible:outline-teal-600 dark:ring-offset-slate-900 dark:peer-checked:ring-white"
						style:background-color={farbe.hex}
					>
						{farbe.name}
					</span>
				</label>
			{/each}
		</div>
		{#if errors.farbe}<p class="mt-1 ui-field-error">{errors.farbe}</p>{/if}
	</fieldset>

	{#if withGoogleEmail}
		<div>
			<label for="{idPrefix}-googleEmail" class="ui-label">
				Google-E-Mail <span class="font-normal text-slate-500 dark:text-slate-400">(optional)</span>
			</label>
			<input
				id="{idPrefix}-googleEmail"
				name="googleEmail"
				type="email"
				maxlength="254"
				autocomplete="off"
				autocapitalize="none"
				spellcheck="false"
				value={values.googleEmail ?? ''}
				aria-invalid={errors.googleEmail ? 'true' : undefined}
				aria-describedby="{idPrefix}-googleEmail-hint"
				class="ui-input"
			/>
			<p id="{idPrefix}-googleEmail-hint" class="mt-1 ui-hint">
				Wird für Termine genutzt, zu denen die Person in Google Kalender eingeladen ist.
			</p>
			{#if errors.googleEmail}<p class="mt-1 ui-field-error">{errors.googleEmail}</p>{/if}
		</div>
	{/if}
</div>

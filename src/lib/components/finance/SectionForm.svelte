<!-- Abschnitt eines Sparplans (Issue #114, US-11): ab Monat, Startstand, Rate mit Rhythmus,
     angenommene Rendite und Ziel. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { maskLabel, RHYTHMS, RHYTHM_LABELS } from '#lib/finance/savings.ts';

	interface Props {
		values: {
			fromMonth: string;
			start: string;
			rate: string;
			rhythm: string;
			/** Bisherige Ratenmonate; gesetzt = Auswahl „wie bisher“. */
			mask: string;
			returnPct: string;
			target: string;
			targetMonth: string;
			loaded: string;
		};
		errors?: Record<string, string>;
		/** Erster Abschnitt: ohne Startstand beginnt das Soll bei 0. */
		first: boolean;
		submitLabel: string;
	}

	let { values, errors = {}, first, submitLabel }: Props = $props();
	const err = (key: string) => (errors[key] ? `sec-${key}-error` : undefined);
</script>

{#snippet fieldError(key: string)}
	{#if errors[key]}<p id="sec-{key}-error" class="mt-1 ui-field-error">{errors[key]}</p>{/if}
{/snippet}

<form method="POST" action="?/save" class="space-y-4" use:enhance>
	<input type="hidden" name="loaded" value={values.loaded} />
	<div class="space-y-4 ui-card">
		<div class="grid grid-cols-2 gap-3">
			<div>
				<label for="sec-from" class="ui-label">Ab Monat</label>
				<input
					id="sec-from"
					name="fromMonth"
					type="month"
					value={values.fromMonth}
					required
					class="ui-input"
					aria-describedby={err('fromMonth')}
				/>
				{@render fieldError('fromMonth')}
			</div>
			<div>
				<label for="sec-start" class="ui-label">Startstand</label>
				<input
					id="sec-start"
					name="start"
					value={values.start}
					inputmode="decimal"
					autocomplete="off"
					placeholder={first ? '0,00' : 'läuft weiter'}
					class="ui-input text-right tabular-nums"
					aria-describedby={err('start') ?? 'sec-start-hint'}
				/>
				<p id="sec-start-hint" class="mt-1 ui-hint">vor der ersten Rate</p>
				{@render fieldError('start')}
			</div>
		</div>
		<div class="grid grid-cols-2 gap-3">
			<div>
				<label for="sec-rate" class="ui-label">Rate</label>
				<input
					id="sec-rate"
					name="rate"
					value={values.rate}
					inputmode="decimal"
					autocomplete="off"
					class="ui-input text-right tabular-nums"
					aria-describedby={err('rate')}
				/>
				{@render fieldError('rate')}
			</div>
			<div>
				<label for="sec-rhythm" class="ui-label">Rhythmus</label>
				<input type="hidden" name="mask" value={values.mask} />
				<select id="sec-rhythm" name="rhythm" class="ui-input" aria-describedby={err('rhythm')}>
					{#if values.mask}
						<option value="keep" selected={values.rhythm === 'keep'}>
							wie bisher ({maskLabel(Number(values.mask))})
						</option>
					{/if}
					{#each RHYTHMS as r (r)}
						<option value={r} selected={values.rhythm === r}>{RHYTHM_LABELS[r]}</option>
					{/each}
				</select>
				{@render fieldError('rhythm')}
			</div>
		</div>
		<div>
			<label for="sec-return" class="ui-label">Angenommene Rendite p. a. in %</label>
			<input
				id="sec-return"
				name="returnPct"
				value={values.returnPct}
				inputmode="decimal"
				autocomplete="off"
				placeholder="0"
				class="ui-input text-right tabular-nums"
				aria-describedby={err('returnPct')}
			/>
			{@render fieldError('returnPct')}
		</div>
		<div class="grid grid-cols-2 gap-3">
			<div>
				<label for="sec-target-month" class="ui-label">Zielmonat (optional)</label>
				<input
					id="sec-target-month"
					name="targetMonth"
					type="month"
					value={values.targetMonth}
					class="ui-input"
					aria-describedby={err('targetMonth')}
				/>
				{@render fieldError('targetMonth')}
			</div>
			<div>
				<label for="sec-target" class="ui-label">Zielbetrag (optional)</label>
				<input
					id="sec-target"
					name="target"
					value={values.target}
					inputmode="decimal"
					autocomplete="off"
					class="ui-input text-right tabular-nums"
					aria-describedby={err('target')}
				/>
				{@render fieldError('target')}
			</div>
		</div>
	</div>
	{#if errors.form}<p role="alert" class="ui-alert-error">{errors.form}</p>{/if}
	<button type="submit" class="ui-btn-primary w-full">{submitLabel}</button>
</form>

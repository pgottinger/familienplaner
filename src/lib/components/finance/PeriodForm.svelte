<!-- Abschnitt eines Kredits (Issue #114, US-15): ab einem Monat neuer Sollzins und neue Rate,
     z. B. die Anschlussfinanzierung nach der Zinsbindung. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import MonthInput from '#lib/components/MonthInput.svelte';

	interface Props {
		values: { fromMonth: string; ratePct: string; payment: string; loaded: string };
		errors?: Record<string, string>;
		submitLabel: string;
	}

	let { values, errors = {}, submitLabel }: Props = $props();
	const err = (key: string) => (errors[key] ? `per-${key}-error` : undefined);
</script>

{#snippet fieldError(key: string)}
	{#if errors[key]}<p id="per-{key}-error" class="mt-1 ui-field-error">{errors[key]}</p>{/if}
{/snippet}

<form method="POST" action="?/save" class="space-y-4" use:enhance>
	<input type="hidden" name="loaded" value={values.loaded} />
	<div class="space-y-4 ui-card">
		<div>
			<label for="per-from" class="ui-label">Ab Monat</label>
			<MonthInput
				id="per-from"
				name="fromMonth"
				value={values.fromMonth}
				required
				describedby={err('fromMonth')}
			/>
			{@render fieldError('fromMonth')}
		</div>
		<div class="grid grid-cols-2 gap-3">
			<div>
				<label for="per-rate" class="ui-label">Sollzins p. a. in %</label>
				<input
					id="per-rate"
					name="ratePct"
					value={values.ratePct}
					inputmode="decimal"
					autocomplete="off"
					required
					class="ui-input text-right tabular-nums"
					aria-describedby={err('ratePct')}
				/>
				{@render fieldError('ratePct')}
			</div>
			<div>
				<label for="per-payment" class="ui-label">Rate je Monat</label>
				<input
					id="per-payment"
					name="payment"
					value={values.payment}
					inputmode="decimal"
					autocomplete="off"
					required
					class="ui-input text-right tabular-nums"
					aria-describedby={err('payment')}
				/>
				{@render fieldError('payment')}
			</div>
		</div>
	</div>
	{#if errors.form}<p role="alert" class="ui-alert-error">{errors.form}</p>{/if}
	<button type="submit" class="ui-btn-primary w-full">{submitLabel}</button>
</form>

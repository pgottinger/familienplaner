<!-- Einmalzahlung in ein Depot: Monat, Betrag und Kommentar. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import MonthInput from '#lib/components/MonthInput.svelte';

	interface Props {
		values: { month: string; amount: string; comment: string; loaded: string };
		errors?: Record<string, string>;
		submitLabel: string;
	}

	let { values, errors = {}, submitLabel }: Props = $props();
	const err = (key: string) => (errors[key] ? `dep-${key}-error` : undefined);
</script>

{#snippet fieldError(key: string)}
	{#if errors[key]}<p id="dep-{key}-error" class="mt-1 ui-field-error">{errors[key]}</p>{/if}
{/snippet}

<form method="POST" action="?/save" class="space-y-4" use:enhance>
	<input type="hidden" name="loaded" value={values.loaded} />
	<div class="space-y-4 ui-card">
		<div class="grid grid-cols-2 gap-3">
			<div>
				<label for="dep-month" class="ui-label">Im Monat</label>
				<MonthInput
					id="dep-month"
					name="month"
					value={values.month}
					required
					describedby={err('month')}
				/>
				{@render fieldError('month')}
			</div>
			<div>
				<label for="dep-amount" class="ui-label">Betrag</label>
				<input
					id="dep-amount"
					name="amount"
					value={values.amount}
					inputmode="decimal"
					autocomplete="off"
					required
					class="ui-input text-right tabular-nums"
					aria-describedby={err('amount')}
				/>
				{@render fieldError('amount')}
			</div>
		</div>
		<div>
			<label for="dep-comment" class="ui-label">Kommentar</label>
			<input
				id="dep-comment"
				name="comment"
				value={values.comment}
				maxlength="500"
				class="ui-input"
				aria-describedby={err('comment')}
			/>
			{@render fieldError('comment')}
		</div>
	</div>
	{#if errors.form}<p role="alert" class="ui-alert-error">{errors.form}</p>{/if}
	<button type="submit" class="ui-btn-primary w-full">{submitLabel}</button>
</form>

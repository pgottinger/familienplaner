<!-- Einmalzahlung in ein Depot: Monat, Betrag und Kommentar, auf Wunsch wiederkehrend mit Ende.
     „Bis“ blendet CSS (`:has`) bei einmaligen Zahlungen aus, damit es ohne JavaScript geht. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { DEPOSIT_INTERVALS, DEPOSIT_INTERVAL_LABELS } from '#lib/finance/deposits.ts';
	import MonthInput from '#lib/components/MonthInput.svelte';

	interface Props {
		values: {
			month: string;
			every: string;
			toMonth: string;
			amount: string;
			comment: string;
			loaded: string;
		};
		errors?: Record<string, string>;
		submitLabel: string;
	}

	let { values, errors = {}, submitLabel }: Props = $props();
	const err = (key: string) => (errors[key] ? `dep-${key}-error` : undefined);
</script>

{#snippet fieldError(key: string)}
	{#if errors[key]}<p id="dep-{key}-error" class="mt-1 ui-field-error">{errors[key]}</p>{/if}
{/snippet}

<form method="POST" action="?/save" class="group/dep space-y-4" use:enhance>
	<input type="hidden" name="loaded" value={values.loaded} />
	<div class="space-y-4 ui-card">
		<div class="grid grid-cols-2 gap-3">
			<div>
				<label for="dep-month" class="ui-label">
					<span class="group-has-[#dep-once:checked]/dep:hidden">Erstmals im</span>
					<span class="hidden group-has-[#dep-once:checked]/dep:inline">Im Monat</span>
				</label>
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
		<div class="grid grid-cols-2 gap-3">
			<div>
				<label for="dep-every" class="ui-label">Wie oft</label>
				<select id="dep-every" name="every" class="ui-input" aria-describedby={err('every')}>
					{#each DEPOSIT_INTERVALS as n (n)}
						<option
							value={String(n)}
							id={n === 0 ? 'dep-once' : undefined}
							selected={values.every === String(n)}
						>
							{DEPOSIT_INTERVAL_LABELS[n]}
						</option>
					{/each}
				</select>
				{@render fieldError('every')}
			</div>
			<div class="group-has-[#dep-once:checked]/dep:hidden">
				<label for="dep-to" class="ui-label">Bis (optional)</label>
				<MonthInput
					id="dep-to"
					name="toMonth"
					value={values.toMonth}
					describedby={err('toMonth')}
				/>
				{@render fieldError('toMonth')}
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

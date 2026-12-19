<!-- Restschuld laut Bank (Issue #114, US-15): Tag, Betrag vom Kontoauszug, Kommentar. -->
<script lang="ts">
	import { enhance } from '$app/forms';

	interface Props {
		values: { date: string; residual: string; comment: string; loaded: string };
		errors?: Record<string, string>;
		submitLabel: string;
	}

	let { values, errors = {}, submitLabel }: Props = $props();
	const err = (key: string) => (errors[key] ? `act-${key}-error` : undefined);
</script>

{#snippet fieldError(key: string)}
	{#if errors[key]}<p id="act-{key}-error" class="mt-1 ui-field-error">{errors[key]}</p>{/if}
{/snippet}

<form method="POST" action="?/save" class="space-y-4" use:enhance>
	<input type="hidden" name="loaded" value={values.loaded} />
	<div class="space-y-4 ui-card">
		<div class="grid grid-cols-2 gap-3">
			<div>
				<label for="act-date" class="ui-label">Stand am</label>
				<input
					id="act-date"
					name="date"
					type="date"
					value={values.date}
					required
					class="ui-input"
					aria-describedby={err('date')}
				/>
				{@render fieldError('date')}
			</div>
			<div>
				<label for="act-residual" class="ui-label">Restschuld</label>
				<input
					id="act-residual"
					name="residual"
					value={values.residual}
					inputmode="decimal"
					autocomplete="off"
					required
					class="ui-input text-right tabular-nums"
					aria-describedby={err('residual')}
				/>
				{@render fieldError('residual')}
			</div>
		</div>
		<div>
			<label for="act-comment" class="ui-label">Kommentar</label>
			<input
				id="act-comment"
				name="comment"
				value={values.comment}
				maxlength="500"
				placeholder="Jahreskontoauszug"
				class="ui-input"
				aria-describedby={err('comment')}
			/>
			{@render fieldError('comment')}
		</div>
	</div>
	{#if errors.form}<p role="alert" class="ui-alert-error">{errors.form}</p>{/if}
	<button type="submit" class="ui-btn-primary w-full">{submitLabel}</button>
</form>

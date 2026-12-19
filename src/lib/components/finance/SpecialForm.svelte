<!-- Sondertilgung eines Kredits (Issue #114, US-14, AN-7): jeden Monat oder jährlich ab/bis,
     oder einmalig in einem Monat. Ohne JavaScript bedienbar; Felder, die für die gewählte Art
     nicht zählen, blendet CSS (`:has`) aus. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { MONTH_NAMES } from '#lib/finance/months.ts';
	import { SPECIAL_KINDS, SPECIAL_KIND_LABELS } from '#lib/finance/loan.ts';

	interface Props {
		values: {
			kind: string;
			amount: string;
			fromMonth: string;
			toMonth: string;
			month: string;
			comment: string;
			loaded: string;
		};
		errors?: Record<string, string>;
		submitLabel: string;
	}

	let { values, errors = {}, submitLabel }: Props = $props();
	const err = (key: string) => (errors[key] ? `sp-${key}-error` : undefined);
</script>

{#snippet fieldError(key: string)}
	{#if errors[key]}<p id="sp-{key}-error" class="mt-1 ui-field-error">{errors[key]}</p>{/if}
{/snippet}

<form method="POST" action="?/save" class="group/sp space-y-4" use:enhance>
	<input type="hidden" name="loaded" value={values.loaded} />
	<div class="space-y-4 ui-card">
		<fieldset>
			<legend class="ui-label">Wie oft</legend>
			<div class="mt-1 flex rounded-xl bg-slate-200/70 p-1 dark:bg-slate-800">
				{#each SPECIAL_KINDS as k (k)}
					<label
						class="flex min-h-11 flex-1 cursor-pointer items-center justify-center rounded-lg text-sm font-semibold text-slate-600 has-checked:bg-white has-checked:text-slate-900 has-checked:shadow-sm dark:text-slate-400 dark:has-checked:bg-slate-950 dark:has-checked:text-white"
					>
						<input
							type="radio"
							name="kind"
							value={k}
							id="sp-kind-{k}"
							checked={values.kind === k}
							class="sr-only"
						/>
						{SPECIAL_KIND_LABELS[k]}
					</label>
				{/each}
			</div>
			{@render fieldError('kind')}
		</fieldset>
		<div>
			<label for="sp-amount" class="ui-label">Betrag</label>
			<input
				id="sp-amount"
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
		<div class="grid grid-cols-2 gap-3">
			<div>
				<label for="sp-from" class="ui-label">
					<span class="group-has-[#sp-kind-once:checked]/sp:hidden">Ab Monat</span>
					<span class="hidden group-has-[#sp-kind-once:checked]/sp:inline">Im Monat</span>
				</label>
				<input
					id="sp-from"
					name="fromMonth"
					type="month"
					value={values.fromMonth}
					required
					class="ui-input"
					aria-describedby={err('fromMonth')}
				/>
				{@render fieldError('fromMonth')}
			</div>
			<div class="group-has-[#sp-kind-once:checked]/sp:hidden">
				<label for="sp-to" class="ui-label">Bis (optional)</label>
				<input
					id="sp-to"
					name="toMonth"
					type="month"
					value={values.toMonth}
					class="ui-input"
					aria-describedby={err('toMonth')}
				/>
				{@render fieldError('toMonth')}
			</div>
		</div>
		<div class="hidden group-has-[#sp-kind-yearly:checked]/sp:block">
			<label for="sp-month" class="ui-label">Jedes Jahr im</label>
			<select id="sp-month" name="month" class="ui-input" aria-describedby={err('month')}>
				<option value="">wie „Ab Monat“</option>
				{#each MONTH_NAMES as m, i (m)}
					<option value={String(i + 1)} selected={values.month === String(i + 1)}>{m}</option>
				{/each}
			</select>
			{@render fieldError('month')}
		</div>
		<div>
			<label for="sp-comment" class="ui-label">Kommentar</label>
			<input
				id="sp-comment"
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

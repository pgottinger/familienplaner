<!-- Monatsauswahl: Monat als Liste, Jahr als Zahl zum Tippen. Ersatz für das langsame
     `<input type="month">`; das Formular liest `monthField()` aus `#lib/month-input.ts`.
     `id` gehört zum Monat, damit `<label for>` passt. -->
<script lang="ts">
	import { MAX_YEAR, MIN_YEAR } from '#lib/finance/months.ts';
	import {
		joinMonthValue,
		MONTH_OPTIONS,
		monthPartNames,
		pickMonth,
		splitMonthValue
	} from '#lib/month-input.ts';

	interface Props {
		id: string;
		name: string;
		/** `YYYY-MM` oder leer. */
		value?: string;
		required?: boolean;
		describedby?: string;
	}

	let { id, name, value = $bindable(''), required = false, describedby }: Props = $props();

	const names = $derived(monthPartNames(name));
	const parts = $derived(splitMonthValue(value));
</script>

<div class="flex gap-1.5">
	<select
		{id}
		name={names.month}
		{required}
		class="ui-input min-w-0 flex-1 bg-position-[right_0.25rem_center] pr-6 pl-2"
		aria-describedby={describedby}
		bind:value={
			() => parts.month, (month) => (value = pickMonth(value, month, new Date().getFullYear()))
		}
	>
		<option value="">–</option>
		{#each MONTH_OPTIONS as m (m.value)}
			<option value={m.value}>{m.label}</option>
		{/each}
	</select>
	<input
		type="text"
		name={names.year}
		{required}
		inputmode="numeric"
		autocomplete="off"
		maxlength="4"
		pattern={'\\d{4}'}
		title="Jahr mit vier Ziffern, {MIN_YEAR} bis {MAX_YEAR}"
		placeholder="Jahr"
		aria-label="Jahr"
		aria-describedby={describedby}
		class="ui-input w-16 shrink-0 px-2 text-center tabular-nums"
		bind:value={() => parts.year, (year) => (value = joinMonthValue(year.trim(), parts.month))}
	/>
</div>

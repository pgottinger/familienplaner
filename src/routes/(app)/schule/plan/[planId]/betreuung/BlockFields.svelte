<!-- Felder eines Eintrags „Betreuung/AG“: Wochentag, Beginn, Ende, Titel, Art. -->
<script lang="ts">
	import { BLOCK_KINDS, BLOCK_KIND_LABELS, WEEKDAY_LABELS, WEEKDAYS } from '#lib/school/day.ts';
	import { BLOCK_TITLE_MAX } from '#lib/school/limits.ts';

	interface Props {
		values: { weekday: string; start: string; end: string; title: string; kind: string };
		errors?: Partial<Record<'weekday' | 'start' | 'end' | 'title' | 'kind', string>>;
		/** Präfix für Feld-IDs, falls zwei Formulare auf einer Seite stehen. */
		id?: string;
	}

	let { values, errors = {}, id = 'block' }: Props = $props();
</script>

<div>
	<label for="{id}-title" class="ui-label">Titel</label>
	<input
		id="{id}-title"
		name="title"
		required
		maxlength={BLOCK_TITLE_MAX}
		placeholder="z. B. Kernzeit, Theater-AG"
		class="ui-input"
		value={values.title}
		aria-invalid={errors.title ? true : undefined}
	/>
	{#if errors.title}<p class="mt-1 ui-field-error">{errors.title}</p>{/if}
</div>
<div class="grid grid-cols-3 gap-2">
	<div class="col-span-3 sm:col-span-1">
		<label for="{id}-weekday" class="ui-label">Wochentag</label>
		<select id="{id}-weekday" name="weekday" class="ui-input" value={values.weekday}>
			{#each WEEKDAYS as n (n)}
				<option value={String(n)}>{WEEKDAY_LABELS[n - 1]}</option>
			{/each}
		</select>
		{#if errors.weekday}<p class="mt-1 ui-field-error">{errors.weekday}</p>{/if}
	</div>
	<div class="col-span-3 grid grid-cols-2 gap-2 sm:col-span-2">
		<div>
			<label for="{id}-start" class="ui-label">Beginn</label>
			<input
				id="{id}-start"
				name="start"
				type="time"
				required
				class="ui-input"
				value={values.start}
				aria-invalid={errors.start ? true : undefined}
			/>
			{#if errors.start}<p class="mt-1 ui-field-error">{errors.start}</p>{/if}
		</div>
		<div>
			<label for="{id}-end" class="ui-label">Ende</label>
			<input
				id="{id}-end"
				name="end"
				type="time"
				required
				class="ui-input"
				value={values.end}
				aria-invalid={errors.end ? true : undefined}
			/>
			{#if errors.end}<p class="mt-1 ui-field-error">{errors.end}</p>{/if}
		</div>
	</div>
</div>
<fieldset>
	<legend class="ui-label">Art</legend>
	<div class="mt-2 flex gap-4">
		{#each BLOCK_KINDS as kind (kind)}
			<label class="flex min-h-11 items-center gap-2">
				<input
					type="radio"
					name="kind"
					value={kind}
					checked={values.kind === kind}
					class="size-5"
				/>
				{BLOCK_KIND_LABELS[kind]}
			</label>
		{/each}
	</div>
	{#if errors.kind}<p class="mt-1 ui-field-error">{errors.kind}</p>{/if}
</fieldset>

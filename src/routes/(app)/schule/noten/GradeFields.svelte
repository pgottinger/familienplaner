<!-- Felder einer Note: Datum, Fach (mit Vorschlägen), Note und Notiz. -->
<script lang="ts">
	import { GRADE_SUBJECT_MAX, NOTE_MAX } from '#lib/school/limits.ts';

	interface Props {
		values: { date: string; subject: string; grade: string; note: string };
		errors?: Partial<Record<'person' | 'date' | 'subject' | 'grade' | 'note', string>>;
		/** Bekannte Fächer des Kindes für die Vorschlagsliste. */
		subjects: string[];
	}

	let { values, errors = {}, subjects }: Props = $props();
</script>

<div class="flex gap-2">
	<div class="min-w-0 flex-1">
		<label for="grade-subject" class="ui-label">Fach</label>
		<input
			id="grade-subject"
			name="subject"
			required
			maxlength={GRADE_SUBJECT_MAX}
			list="grade-subjects"
			autocomplete="off"
			class="ui-input"
			value={values.subject}
			aria-invalid={errors.subject ? true : undefined}
		/>
		<datalist id="grade-subjects">
			{#each subjects as s (s)}<option value={s}></option>{/each}
		</datalist>
	</div>
	<div class="w-24 shrink-0">
		<label for="grade-grade" class="ui-label">Note</label>
		<input
			id="grade-grade"
			name="grade"
			required
			maxlength="4"
			inputmode="decimal"
			autocomplete="off"
			placeholder="2-"
			class="ui-input"
			value={values.grade}
			aria-invalid={errors.grade ? true : undefined}
		/>
	</div>
</div>
{#if errors.subject}<p class="ui-field-error">{errors.subject}</p>{/if}
{#if errors.grade}<p class="ui-field-error">{errors.grade}</p>{/if}
<div>
	<label for="grade-date" class="ui-label">Datum</label>
	<input
		id="grade-date"
		name="date"
		type="date"
		required
		class="ui-input"
		value={values.date}
		aria-invalid={errors.date ? true : undefined}
	/>
	{#if errors.date}<p class="mt-1 ui-field-error">{errors.date}</p>{/if}
</div>
<div>
	<label for="grade-note" class="ui-label">Notiz</label>
	<input
		id="grade-note"
		name="note"
		maxlength={NOTE_MAX}
		placeholder="z. B. Vokabeltest Unit 3"
		class="ui-input"
		value={values.note}
		aria-invalid={errors.note ? true : undefined}
	/>
	{#if errors.note}<p class="mt-1 ui-field-error">{errors.note}</p>{/if}
</div>

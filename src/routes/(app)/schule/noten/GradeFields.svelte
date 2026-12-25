<!--
	Felder einer Note: Fach, Note, Datum und Notiz. Das Fach wählt man durch Antippen aus den
	Fächern des Plans (Kürzel in der Fachfarbe); nur ohne Plan mit Fächern bleibt ein Textfeld.
-->
<script lang="ts">
	import SubjectBadge from '#lib/components/school/SubjectBadge.svelte';
	import { GRADE_SUBJECT_MAX, NOTE_MAX } from '#lib/school/limits.ts';

	interface Props {
		values: { date: string; subject: string; grade: string; note: string };
		errors?: Partial<Record<'person' | 'date' | 'subject' | 'grade' | 'note', string>>;
		/** Fächer zur Auswahl (Plan des Kindes, ggf. das Fach der Note grau dazu). */
		subjects: { name: string; kuerzel: string; farbe: string }[];
	}

	let { values, errors = {}, subjects }: Props = $props();

	const same = (a: string, b: string) => a.toLocaleLowerCase('de') === b.toLocaleLowerCase('de');
</script>

{#if subjects.length > 0}
	<fieldset>
		<legend class="ui-label">Fach</legend>
		<div class="mt-1 flex flex-wrap gap-2">
			{#each subjects as s (s.name)}
				<label class="cursor-pointer">
					<input
						type="radio"
						name="subject"
						value={s.name}
						required
						checked={same(s.name, values.subject)}
						class="peer sr-only"
					/>
					<span
						class="flex min-h-11 items-center gap-2 rounded-xl border border-slate-300 bg-white py-1 pr-3 pl-1 text-sm font-medium text-slate-700 peer-checked:border-teal-600 peer-checked:bg-teal-50 peer-checked:text-teal-900 peer-checked:ring-2 peer-checked:ring-teal-600 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-teal-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:peer-checked:border-teal-400 dark:peer-checked:bg-teal-950 dark:peer-checked:text-teal-100 dark:peer-checked:ring-teal-400"
					>
						<SubjectBadge subject={s} size="sm" />
						{s.name}
					</span>
				</label>
			{/each}
		</div>
		{#if errors.subject}<p class="mt-1 ui-field-error">{errors.subject}</p>{/if}
	</fieldset>
{:else}
	<div>
		<label for="grade-subject" class="ui-label">Fach</label>
		<input
			id="grade-subject"
			name="subject"
			required
			maxlength={GRADE_SUBJECT_MAX}
			autocomplete="off"
			class="ui-input"
			value={values.subject}
			aria-invalid={errors.subject ? true : undefined}
		/>
		{#if errors.subject}<p class="mt-1 ui-field-error">{errors.subject}</p>{/if}
		<p class="mt-1 ui-hint">Mit einem Stundenplan stehen hier die Fächer zur Auswahl.</p>
	</div>
{/if}
<div class="flex gap-2">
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
	<div class="min-w-0 flex-1">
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
	</div>
</div>
{#if errors.grade}<p class="ui-field-error">{errors.grade}</p>{/if}
{#if errors.date}<p class="ui-field-error">{errors.date}</p>{/if}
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

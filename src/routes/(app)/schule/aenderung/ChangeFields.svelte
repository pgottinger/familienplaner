<!--
	Felder einer Änderung für einen Tag (Issue #66, US-7): Kind, Tag, Art und je nach Art die
	Stunden, die Uhrzeit oder der Grund, dazu „Zusätzlich mitnehmen“ und eine Notiz.
	Ohne JavaScript stehen alle Felder da; der Server nimmt nur die zur Art passenden.
-->
<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { CHANGE_KIND_LABELS, CHANGE_KINDS, planOn, type PlanData } from '#lib/school/day.ts';
	import { BRING_MAX, NOTE_MAX, REASON_MAX } from '#lib/school/limits.ts';
	import { periodOptions, timeRange } from '#lib/school/view.ts';

	type Field = 'person' | 'date' | 'kind' | 'periods' | 'endTime' | 'reason' | 'bring' | 'note';

	interface Props {
		values: {
			personId: string;
			date: string;
			kind: string;
			periods: string[];
			endTime: string;
			reason: string;
			bring: string;
			note: string;
		};
		errors?: Partial<Record<Field, string>>;
		/** Auswahl des Kindes; leer = Kind steht fest (Bearbeiten), dann als verstecktes Feld. */
		children: { id: string; name: string }[];
		/** Pläne der Kinder, für die Stunden zur Auswahl. */
		plans: PlanData[];
	}

	let { values, errors = {}, children, plans }: Props = $props();

	// Nur einmal gelesen – mit JavaScript bleiben die Eingaben nach einem Fehler ohnehin stehen.
	const initial = untrack(() => values);
	let personId = $state(initial.personId);
	let date = $state(initial.date);
	let kind = $state(initial.kind || 'cancel');

	// Erst nach dem Laden im Browser Felder ausblenden (ohne JS bleibt alles sichtbar).
	let mounted = $state(false);
	onMount(() => (mounted = true));
	const show = (k: string) => !mounted || kind === k;

	const options = $derived(
		periodOptions(
			planOn(
				plans.filter((p) => p.personId === personId),
				date
			),
			date
		)
	);

	const DESCRIPTIONS: Record<string, string> = {
		cancel: 'Einzelne Stunden finden nicht statt.',
		end_early: 'Nach einer Uhrzeit ist Schluss, Betreuung bleibt.',
		off: 'Kein Unterricht und keine Betreuung.',
		info: 'Nur etwas zum Mitnehmen oder eine Notiz.'
	};
</script>

{#if children.length > 0}
	<div>
		<label for="change-person" class="ui-label">Kind</label>
		<select id="change-person" name="person" class="ui-input" bind:value={personId}>
			{#each children as child (child.id)}
				<option value={child.id}>{child.name}</option>
			{/each}
		</select>
		{#if errors.person}<p class="mt-1 ui-field-error">{errors.person}</p>{/if}
	</div>
{:else}
	<input type="hidden" name="person" value={personId} />
{/if}

<div>
	<label for="change-date" class="ui-label">Tag</label>
	<input
		id="change-date"
		name="date"
		type="date"
		required
		class="ui-input"
		bind:value={date}
		aria-invalid={errors.date ? true : undefined}
	/>
	{#if errors.date}<p class="mt-1 ui-field-error">{errors.date}</p>{/if}
</div>

<fieldset>
	<legend class="ui-label">Art</legend>
	<div class="mt-1 space-y-2">
		{#each CHANGE_KINDS as k (k)}
			<label
				class="flex min-h-12 cursor-pointer items-start gap-3 rounded-lg border border-slate-200 px-3 py-2 has-checked:border-teal-600 has-checked:bg-teal-50 dark:border-slate-700 dark:has-checked:border-teal-400 dark:has-checked:bg-teal-950"
			>
				<input
					type="radio"
					name="kind"
					value={k}
					bind:group={kind}
					class="mt-1 size-5 accent-teal-700"
				/>
				<span>
					<span class="block font-medium">{CHANGE_KIND_LABELS[k]}</span>
					<span class="text-sm text-slate-600 dark:text-slate-400">{DESCRIPTIONS[k]}</span>
				</span>
			</label>
		{/each}
	</div>
	{#if errors.kind}<p class="mt-1 ui-field-error">{errors.kind}</p>{/if}
</fieldset>

{#if show('cancel')}
	<fieldset>
		<legend class="ui-label">Welche Stunden fallen aus?</legend>
		{#if options.length === 0}
			<p class="mt-1 ui-hint">An diesem Tag gilt für das Kind kein Plan.</p>
		{:else}
			<div class="mt-2 flex flex-wrap gap-2">
				{#each options as o (o.number)}
					<label class="cursor-pointer">
						<input
							type="checkbox"
							name="periods"
							value={String(o.number)}
							checked={initial.periods.includes(String(o.number))}
							class="peer sr-only"
						/>
						<span
							class="ui-chip flex min-h-11 flex-col justify-center ui-chip-off text-left leading-tight peer-checked:border-teal-700 peer-checked:bg-teal-700 peer-checked:text-white peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-teal-600 dark:peer-checked:border-teal-500 dark:peer-checked:bg-teal-600"
						>
							<span class="font-semibold">{o.number}. {o.subject ?? 'frei'}</span>
							<span class="text-xs opacity-80">{timeRange(o.start, o.end)}</span>
						</span>
					</label>
				{/each}
			</div>
		{/if}
		{#if errors.periods}<p class="mt-1 ui-field-error">{errors.periods}</p>{/if}
	</fieldset>
{/if}

{#if show('end_early')}
	<div>
		<label for="change-end" class="ui-label">Schluss um</label>
		<input
			id="change-end"
			name="endTime"
			type="time"
			class="ui-input"
			value={initial.endTime}
			aria-invalid={errors.endTime ? true : undefined}
		/>
		{#if errors.endTime}<p class="mt-1 ui-field-error">{errors.endTime}</p>{/if}
	</div>
{/if}

{#if show('off')}
	<div>
		<label for="change-reason" class="ui-label">Grund</label>
		<input
			id="change-reason"
			name="reason"
			maxlength={REASON_MAX}
			placeholder="z. B. Pädagogischer Tag"
			class="ui-input"
			value={initial.reason}
			aria-invalid={errors.reason ? true : undefined}
		/>
		{#if errors.reason}<p class="mt-1 ui-field-error">{errors.reason}</p>{/if}
	</div>
{/if}

<div>
	<label for="change-bring" class="ui-label">Zusätzlich mitnehmen</label>
	<input
		id="change-bring"
		name="bring"
		maxlength={BRING_MAX}
		placeholder="z. B. Schere, Kleber"
		class="ui-input"
		value={initial.bring}
		aria-invalid={errors.bring ? true : undefined}
	/>
	{#if errors.bring}<p class="mt-1 ui-field-error">{errors.bring}</p>{/if}
</div>

<div>
	<label for="change-note" class="ui-label">Notiz</label>
	<input
		id="change-note"
		name="note"
		maxlength={NOTE_MAX}
		class="ui-input"
		value={initial.note}
		aria-invalid={errors.note ? true : undefined}
	/>
	{#if errors.note}<p class="mt-1 ui-field-error">{errors.note}</p>{/if}
</div>

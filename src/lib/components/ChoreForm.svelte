<!--
	Formular für eine Wochenaufgabe: Name, Häufigkeit, Punkte und Zuständigkeit
	(reihum mit Reihenfolge und Wechsel, fest oder offen).
	Ohne JavaScript nutzbar: welche Zusatzfelder sichtbar sind, steuert CSS über die
	gewählte Zuständigkeit; nur das Umsortieren der Reihenfolge (Ziehen am Griff)
	braucht JavaScript.
-->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { onMount } from 'svelte';
	import { flip } from 'svelte/animate';
	import Avatar from './Avatar.svelte';
	import DragHandle from './DragHandle.svelte';
	import TodoPersonPicker from './TodoPersonPicker.svelte';
	import { PERIOD_OPTIONS, approxDays, parsePeriod } from '#lib/chores/periods.ts';
	import { CHORE_POINTS_MAX, CHORE_POINTS_MIN, POINTS } from '#lib/score/points.ts';
	import { DRAGGING_CLASS, Sortable } from '#lib/sortable.svelte.ts';

	type PersonRef = { id: string; name: string; kuerzel: string; farbe: string };

	interface Values {
		name: string;
		note: string;
		frequency: string;
		points: string;
		mode: 'rotation' | 'fixed' | 'open';
		rotation: string;
		rotationPersonIds: string[];
		currentId: string;
		fixedPersonIds: string[];
	}

	interface Props {
		values: Values;
		errors?: Partial<Record<string, string>>;
		persons: PersonRef[];
		submitLabel: string;
		/** Action-URL, z. B. "?/save" (Standard: Default-Action). */
		action?: string;
	}

	let { values, errors = {}, persons, submitLabel, action }: Props = $props();

	// Formularzustand; startet mit den übergebenen Werten (auch nach Fehlern vom Server).
	// svelte-ignore state_referenced_locally
	let frequency = $state(values.frequency);
	// svelte-ignore state_referenced_locally
	let rotation = $state(values.rotation);
	// Reihenfolge: gewählte Personen in ihrer Reihenfolge, dann die übrigen.
	// svelte-ignore state_referenced_locally
	let order = $state([
		...values.rotationPersonIds
			.map((id) => persons.find((p) => p.id === id))
			.filter((p) => p !== undefined),
		...persons.filter((p) => !values.rotationPersonIds.includes(p.id))
	]);

	let hydrated = $state(false);
	onMount(() => (hydrated = true));

	const freqDays = $derived(approxDays(parsePeriod(frequency) ?? { unit: 'day', count: 1 }));

	function onFrequencyChange() {
		// Wechsel darf nicht öfter sein als die Aufgabe; dann gleich setzen.
		const r = parsePeriod(rotation);
		if (!r || approxDays(r) < freqDays) rotation = frequency;
	}

	// Reihenfolge per Ziehen; gespeichert wird erst mit dem Formular.
	const sorter = new Sortable({
		onSave: (_id, ids) => {
			order = ids.map((id) => order.find((p) => p.id === id)).filter((p) => p !== undefined);
			sorter.settled();
		}
	});
	const orderIds = $derived(order.map((p) => p.id));

	const modes = [
		{ value: 'rotation', label: 'Reihum', hint: 'Personen wechseln sich ab' },
		{ value: 'fixed', label: 'Fest', hint: 'Immer dieselbe(n) Person(en)' },
		{ value: 'open', label: 'Offen', hint: 'Wer Zeit hat, übernimmt' }
	] as const;
</script>

<form
	method="POST"
	{action}
	class="group/form space-y-6"
	use:enhance={() =>
		({ update }) =>
			update({ reset: false })}
>
	<div class="space-y-4 ui-card">
		<div>
			<label for="chore-name" class="ui-label">Aufgabe</label>
			<input
				id="chore-name"
				name="name"
				type="text"
				required
				maxlength="100"
				autocomplete="off"
				placeholder="z. B. Müll rausbringen"
				value={values.name}
				aria-invalid={errors.name ? 'true' : undefined}
				class="ui-input"
			/>
			{#if errors.name}<p class="mt-1 ui-field-error">{errors.name}</p>{/if}
		</div>
		<div class="grid grid-cols-[1fr_6rem] gap-3">
			<div>
				<label for="chore-frequency" class="ui-label">Wie oft?</label>
				<select
					id="chore-frequency"
					name="frequency"
					bind:value={frequency}
					onchange={onFrequencyChange}
					class="ui-input"
				>
					{#each PERIOD_OPTIONS as o (o.value)}
						<option value={o.value}>{o.frequency}</option>
					{/each}
				</select>
			</div>
			<div>
				<label for="chore-points" class="ui-label">Punkte</label>
				<input
					id="chore-points"
					name="points"
					type="number"
					inputmode="numeric"
					required
					min={CHORE_POINTS_MIN}
					max={CHORE_POINTS_MAX}
					step="1"
					value={values.points}
					aria-describedby="chore-points-hint"
					aria-invalid={errors.points ? 'true' : undefined}
					class="ui-input tabular-nums"
				/>
			</div>
			<p id="chore-points-hint" class="col-span-2 -mt-2 ui-hint">
				Punkte je Erledigung – Standard {POINTS.chore}, große Aufgaben mehr.
			</p>
			{#if errors.frequency}<p class="col-span-2 ui-field-error">{errors.frequency}</p>{/if}
			{#if errors.points}<p class="col-span-2 ui-field-error">{errors.points}</p>{/if}
		</div>
		<div>
			<label for="chore-note" class="ui-label">Notiz <span class="ui-hint">(optional)</span></label>
			<textarea
				id="chore-note"
				name="note"
				rows="4"
				maxlength="500"
				aria-describedby="chore-note-hint"
				placeholder="z. B.&#10;Gelbe Tonne nur jede zweite Woche&#10;Tonnen abends rausstellen"
				class="ui-input">{values.note}</textarea
			>
			<p id="chore-note-hint" class="mt-1 ui-hint">Jede Zeile wird in der Übersicht ein Punkt.</p>
			{#if errors.note}<p class="mt-1 ui-field-error">{errors.note}</p>{/if}
		</div>
	</div>

	<fieldset class="space-y-3">
		<legend class="mb-2 text-lg font-bold">Wer macht es?</legend>
		<div class="grid grid-cols-3 gap-2">
			{#each modes as m (m.value)}
				<label class="cursor-pointer">
					<input
						id="mode-{m.value}"
						type="radio"
						name="mode"
						value={m.value}
						checked={values.mode === m.value}
						class="peer sr-only"
					/>
					<span
						class="flex h-full flex-col rounded-xl border border-slate-300 bg-white p-3 transition-colors peer-checked:border-teal-600 peer-checked:bg-teal-50 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-teal-600 dark:border-slate-700 dark:bg-slate-900 dark:peer-checked:border-teal-400 dark:peer-checked:bg-teal-950"
					>
						<span class="font-semibold">{m.label}</span>
						<span class="text-xs text-slate-600 dark:text-slate-400">{m.hint}</span>
					</span>
				</label>
			{/each}
		</div>
		{#if errors.mode}<p class="ui-field-error">{errors.mode}</p>{/if}

		<!-- Reihum -->
		<div class="hidden space-y-4 ui-card group-has-[#mode-rotation:checked]/form:block">
			<div>
				<p class="ui-label">Reihenfolge</p>
				<ul class="mt-2 divide-y divide-slate-200 dark:divide-slate-800">
					{#each sorter.order(order, (p) => p.id) as p (p.id)}
						<li
							{...sorter.item(p.id)}
							animate:flip={{ duration: sorter.flipDuration }}
							class={[
								'flex items-center gap-3 py-2',
								sorter.isDragging(p.id) && `${DRAGGING_CLASS} rounded-lg`
							]}
						>
							{#if hydrated}
								<DragHandle {sorter} id={p.id} ids={orderIds} label={p.name} class="self-stretch" />
							{/if}
							<label class="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
								<input
									type="checkbox"
									name="rotationPerson"
									value={p.id}
									checked={values.rotationPersonIds.includes(p.id)}
									class="ui-checkbox"
								/>
								<Avatar person={p} size="sm" />
								<span class="truncate">{p.name}</span>
							</label>
							<label
								class="flex shrink-0 cursor-pointer items-center gap-1.5 text-sm text-slate-600 dark:text-slate-400"
							>
								<input
									type="radio"
									name="current"
									value={p.id}
									checked={p.id === (values.currentId || order[0]?.id)}
									class="size-4 border-slate-300 text-teal-700 focus:ring-teal-600 dark:border-slate-600 dark:bg-slate-950"
								/>
								jetzt
							</label>
						</li>
					{/each}
				</ul>
				{#if errors.rotationPersons}
					<p class="mt-1 ui-field-error">{errors.rotationPersons}</p>
				{/if}
			</div>
			<div>
				<label for="chore-rotation" class="ui-label">Wechsel</label>
				<select id="chore-rotation" name="rotation" bind:value={rotation} class="ui-input">
					{#each PERIOD_OPTIONS as o (o.value)}
						<option
							value={o.value}
							disabled={approxDays(parsePeriod(o.value) ?? { unit: 'day', count: 1 }) < freqDays}
						>
							{o.rotation}
						</option>
					{/each}
				</select>
				{#if errors.rotation}<p class="mt-1 ui-field-error">{errors.rotation}</p>{/if}
			</div>
		</div>

		<!-- Fest -->
		<div class="hidden ui-card group-has-[#mode-fixed:checked]/form:block">
			<TodoPersonPicker
				{persons}
				name="fixedPerson"
				legend="Zuständig"
				selected={values.fixedPersonIds}
				error={errors.fixedPersons}
			/>
		</div>

		<!-- Offen -->
	</fieldset>

	<button type="submit" class="ui-btn-primary w-full">{submitLabel}</button>
</form>

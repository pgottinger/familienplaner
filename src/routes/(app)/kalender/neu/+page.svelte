<!--
	Neuer Termin im Google-Familienkalender. Form Action, funktioniert ohne JavaScript:
	Uhrzeiten und Wiederholungsende sind dann immer sichtbar und werden vom Server
	ignoriert, wenn sie nicht gebraucht werden.
-->
<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import TodoPersonPicker from '#lib/components/TodoPersonPicker.svelte';
	import { shiftEndDate, shiftEndTime } from '#lib/calendar/event-defaults.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	// Ausgangswerte: nach einem Fehler die Eingaben, sonst die Vorbelegung. Nur einmal
	// gelesen – mit JavaScript bleiben die Eingaben nach einem Fehler ohnehin stehen.
	const initial = untrack(() => form?.values ?? data.defaults);
	const str = (key: string) => {
		const v = initial[key];
		return typeof v === 'string' ? v : '';
	};
	const errors = $derived<Record<string, string>>(form?.errors ?? {});

	let allDay = $state(str('allDay') === 'on');
	let startDate = $state(str('startDate'));
	let endDate = $state(str('endDate'));
	let startTime = $state(str('startTime'));
	let endTime = $state(str('endTime'));
	let frequency = $state(str('frequency') || 'none');
	let endType = $state(str('endType') || 'never');

	// Erst nach dem Laden im Browser Felder ausblenden (ohne JS bleibt alles sichtbar).
	let mounted = $state(false);
	onMount(() => {
		mounted = true;
	});

	// Ende wandert mit, wenn der Beginn geändert wird (Dauer bleibt erhalten).
	let prevStartDate = str('startDate');
	let prevStartTime = str('startTime');
	function onStartDate() {
		endDate = shiftEndDate(prevStartDate, endDate, startDate);
		prevStartDate = startDate;
	}
	function onStartTime() {
		endTime = shiftEndTime(prevStartTime, endTime, startTime);
		prevStartTime = startTime;
	}

	const backHref = $derived(
		resolve('/(app)/kalender') + (data.view ? `?ansicht=${data.view}` : '')
	);

	let saving = $state(false);

	const FREQUENCIES = [
		['none', 'Keine'],
		['daily', 'Täglich'],
		['weekly', 'Wöchentlich'],
		['biweekly', 'Alle 2 Wochen'],
		['monthly', 'Monatlich'],
		['yearly', 'Jährlich']
	] as const;

	const selectedPersons = Array.isArray(initial.personIds)
		? initial.personIds
		: initial.personIds
			? [initial.personIds]
			: [];
</script>

<svelte:head>
	<title>Neuer Termin · Familienplaner</title>
</svelte:head>

<div class="mx-auto max-w-xl space-y-4">
	<div>
		<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- backHref ist mit resolve() gebaut -->
		<BackLink href={backHref}>Kalender</BackLink>
		<h2 class="mt-1 text-2xl font-bold">Neuer Termin</h2>
	</div>

	{#if form?.error}
		<p role="alert" class="ui-alert-error">
			Der Termin konnte nicht angelegt werden: {form.error}
		</p>
	{:else if Object.keys(errors).length > 0}
		<p role="alert" class="ui-alert-error">Bitte die markierten Felder prüfen.</p>
	{/if}

	<form
		method="POST"
		class="space-y-5 ui-card"
		use:enhance={() => {
			saving = true;
			return async ({ update }) => {
				await update({ reset: false });
				saving = false;
			};
		}}
	>
		<div>
			<label for="ev-title" class="ui-label">Titel</label>
			<input
				id="ev-title"
				name="title"
				type="text"
				required
				maxlength="200"
				autocomplete="off"
				value={str('title')}
				aria-invalid={errors.title ? 'true' : undefined}
				class="ui-input"
				placeholder="z. B. Zahnarzt"
			/>
			{#if errors.title}<p class="mt-1 ui-field-error">{errors.title}</p>{/if}
		</div>

		<div>
			<TodoPersonPicker
				persons={data.persons}
				selected={selectedPersons}
				name="personIds"
				legend="Für wen?"
				error={errors.personIds}
			/>
			<p class="mt-2 ui-hint">Ohne Auswahl gilt der Termin für die ganze Familie.</p>
		</div>

		<label class="flex min-h-11 cursor-pointer items-center justify-between gap-3">
			<span class="font-medium text-slate-700 dark:text-slate-300">Ganztägig</span>
			<input type="checkbox" name="allDay" bind:checked={allDay} class="peer sr-only" />
			<span
				class="relative h-7 w-12 shrink-0 rounded-full bg-slate-300 transition-colors peer-checked:bg-teal-700 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-teal-600 after:absolute after:top-0.5 after:left-0.5 after:size-6 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:after:translate-x-5 dark:bg-slate-600 dark:peer-checked:bg-teal-500"
				aria-hidden="true"
			></span>
		</label>

		<div class={['grid grid-cols-[1fr_auto] gap-y-3', mounted && allDay ? 'gap-x-0' : 'gap-x-3']}>
			<div class="col-start-1 row-start-1">
				<label for="ev-start-date" class="ui-label">Beginn</label>
				<input
					id="ev-start-date"
					name="startDate"
					type="date"
					required
					bind:value={startDate}
					onchange={onStartDate}
					aria-invalid={errors.startDate ? 'true' : undefined}
					class="ui-input min-h-11"
				/>
			</div>
			<div class={['col-start-2 row-start-1', mounted && allDay && 'hidden']}>
				<label for="ev-start-time" class="ui-label">Uhrzeit</label>
				<input
					id="ev-start-time"
					name="startTime"
					type="time"
					bind:value={startTime}
					onchange={onStartTime}
					aria-invalid={errors.startTime ? 'true' : undefined}
					class="ui-input min-h-11 w-32"
				/>
			</div>
			<div class="col-start-1 row-start-2">
				<label for="ev-end-date" class="ui-label">Ende</label>
				<input
					id="ev-end-date"
					name="endDate"
					type="date"
					required
					bind:value={endDate}
					aria-invalid={errors.endDate ? 'true' : undefined}
					class="ui-input min-h-11"
				/>
			</div>
			<div class={['col-start-2 row-start-2', mounted && allDay && 'hidden']}>
				<label for="ev-end-time" class="ui-label">Uhrzeit</label>
				<input
					id="ev-end-time"
					name="endTime"
					type="time"
					bind:value={endTime}
					aria-invalid={errors.endTime ? 'true' : undefined}
					class="ui-input min-h-11 w-32"
				/>
			</div>
			{#each ['startDate', 'startTime', 'endDate', 'endTime'] as key (key)}
				{#if errors[key]}<p class="col-span-2 ui-field-error">{errors[key]}</p>{/if}
			{/each}
			{#if !mounted}
				<p class="col-span-2 ui-hint">Bei ganztägigen Terminen werden die Uhrzeiten ignoriert.</p>
			{/if}
		</div>

		<div>
			<label for="ev-location" class="ui-label">
				Ort <span class="font-normal text-slate-500 dark:text-slate-400">(optional)</span>
			</label>
			<input
				id="ev-location"
				name="location"
				type="text"
				maxlength="200"
				value={str('location')}
				aria-invalid={errors.location ? 'true' : undefined}
				class="ui-input"
			/>
			{#if errors.location}<p class="mt-1 ui-field-error">{errors.location}</p>{/if}
		</div>

		<div class="space-y-3">
			<div>
				<label for="ev-frequency" class="ui-label">Wiederholung</label>
				<select id="ev-frequency" name="frequency" bind:value={frequency} class="ui-input min-h-11">
					{#each FREQUENCIES as [value, label] (value)}
						<option {value}>{label}</option>
					{/each}
				</select>
				{#if errors.frequency}<p class="mt-1 ui-field-error">{errors.frequency}</p>{/if}
			</div>

			<fieldset class={['space-y-2', mounted && frequency === 'none' && 'hidden']}>
				<legend class="ui-label">
					Endet
					{#if !mounted}<span class="font-normal text-slate-500 dark:text-slate-400">
							(nur bei Wiederholung)
						</span>{/if}
				</legend>
				<label class="flex min-h-11 items-center gap-3">
					<input
						type="radio"
						name="endType"
						value="never"
						bind:group={endType}
						class="size-5 text-teal-700 focus:ring-teal-600 dark:bg-slate-950"
					/>
					Nie
				</label>
				<label class="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1">
					<input
						type="radio"
						name="endType"
						value="until"
						bind:group={endType}
						class="size-5 text-teal-700 focus:ring-teal-600 dark:bg-slate-950"
					/>
					Am
					<input
						name="untilDate"
						type="date"
						value={str('untilDate')}
						aria-label="Letzter Termin am"
						aria-invalid={errors.untilDate ? 'true' : undefined}
						onfocus={() => (endType = 'until')}
						class="ui-input mt-0 min-h-11 w-auto"
					/>
				</label>
				<label class="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1">
					<input
						type="radio"
						name="endType"
						value="count"
						bind:group={endType}
						class="size-5 text-teal-700 focus:ring-teal-600 dark:bg-slate-950"
					/>
					Nach
					<input
						name="count"
						type="number"
						min="1"
						max="999"
						inputmode="numeric"
						value={str('count') || '10'}
						aria-label="Anzahl Termine"
						aria-invalid={errors.count ? 'true' : undefined}
						onfocus={() => (endType = 'count')}
						class="ui-input mt-0 min-h-11 w-24"
					/>
					Terminen
				</label>
				{#each ['endType', 'untilDate', 'count'] as key (key)}
					{#if errors[key]}<p class="ui-field-error">{errors[key]}</p>{/if}
				{/each}
			</fieldset>
		</div>

		<div>
			<label for="ev-description" class="ui-label">
				Notiz <span class="font-normal text-slate-500 dark:text-slate-400">(optional)</span>
			</label>
			<textarea
				id="ev-description"
				name="description"
				rows="3"
				maxlength="4000"
				aria-invalid={errors.description ? 'true' : undefined}
				class="ui-input">{str('description')}</textarea
			>
			{#if errors.description}<p class="mt-1 ui-field-error">{errors.description}</p>{/if}
		</div>

		<div class="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
			<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- backHref ist mit resolve() gebaut -->
			<a href={backHref} class="ui-btn-secondary">Abbrechen</a>
			<button type="submit" class="ui-btn-primary" disabled={saving}>
				{saving ? 'Wird angelegt …' : 'Termin anlegen'}
			</button>
		</div>
		<p class="ui-hint">
			Der Termin wird im Google-Familienkalender angelegt. Ändern oder löschen geht danach in Google
			Kalender.
		</p>
	</form>
</div>

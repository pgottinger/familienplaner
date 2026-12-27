<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Toast from '#lib/components/Toast.svelte';
	import { formatTimestamp } from '#lib/calendar/format.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const errors = $derived<{ calendarId?: string; key?: string }>(
		(form && 'errors' in form ? form.errors : undefined) ?? {}
	);
	const calendarId = $derived(
		form && 'calendarId' in form ? form.calendarId : data.settings.calendarId
	);
	const hasKey = $derived(data.settings.serviceAccountEmail !== null);
	const lastSync = $derived(
		data.status.lastSyncAt
			? ` – zuletzt abgeglichen am ${formatTimestamp(data.status.lastSyncAt)} Uhr`
			: ''
	);

	let keyInput: HTMLInputElement | undefined = $state();
</script>

<div class="mx-auto max-w-xl space-y-6">
	<div>
		<BackLink href={resolve('/(app)/einstellungen')}>Einstellungen</BackLink>
		<h2 class="mt-1 text-2xl font-bold">Google Kalender</h2>
	</div>

	{#if data.status.configured && data.status.lastError}
		<p role="alert" class="ui-alert-error">
			Abgleich fehlgeschlagen: {data.status.lastError}
		</p>
	{:else if data.status.configured}
		<p class="ui-hint">Eingerichtet{lastSync}.</p>
	{:else}
		<p class="ui-hint">Nicht eingerichtet – ohne Anbindung bleibt der Kalender leer.</p>
	{/if}

	<form
		method="POST"
		action="?/save"
		enctype="multipart/form-data"
		class="space-y-4 ui-card"
		use:enhance={() =>
			async ({ update }) => {
				// Nicht zurücksetzen: sonst springt die Kalender-ID auf den Stand beim Laden
				// der Seite. Nur die ausgewählte Schlüsseldatei leeren.
				await update({ reset: false });
				if (keyInput) keyInput.value = '';
			}}
	>
		<div>
			<label for="calendar-id" class="ui-label">Kalender-ID</label>
			<input
				id="calendar-id"
				name="calendarId"
				type="text"
				required
				maxlength="254"
				autocomplete="off"
				autocapitalize="off"
				spellcheck="false"
				placeholder="…@group.calendar.google.com"
				value={calendarId}
				aria-invalid={errors.calendarId ? 'true' : undefined}
				class="ui-input"
			/>
			{#if errors.calendarId}<p class="mt-1 ui-field-error">{errors.calendarId}</p>{/if}
		</div>

		<div>
			<label for="key-file" class="ui-label">Schlüsseldatei des Dienstkontos (JSON)</label>
			{#if hasKey}
				<p class="mb-2 text-sm break-all text-slate-700 dark:text-slate-300">
					Gespeichert für <strong>{data.settings.serviceAccountEmail}</strong>
				</p>
			{/if}
			<input
				bind:this={keyInput}
				id="key-file"
				name="key"
				type="file"
				accept=".json,application/json"
				required={!hasKey}
				aria-invalid={errors.key ? 'true' : undefined}
				class="block w-full text-sm text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:font-medium file:text-slate-800 hover:file:bg-slate-200 dark:text-slate-300 dark:file:bg-slate-800 dark:file:text-slate-100 dark:hover:file:bg-slate-700"
			/>
			{#if hasKey}<p class="mt-1 ui-hint">
					Leer lassen, um den gespeicherten Schlüssel zu behalten.
				</p>{/if}
			{#if errors.key}<p class="mt-1 ui-field-error">{errors.key}</p>{/if}
		</div>

		<button type="submit" class="ui-btn-primary w-full">Speichern</button>
	</form>

	{#if data.status.configured || hasKey}
		<form
			method="POST"
			action="?/remove"
			class="space-y-3 ui-card"
			use:enhance={({ cancel }) => {
				if (!confirm('Anbindung an Google Kalender entfernen?')) cancel();
			}}
		>
			<h3 class="text-lg font-semibold">Anbindung entfernen</h3>
			<p class="text-sm text-slate-600 dark:text-slate-400">
				Löscht Kalender-ID und Schlüssel aus der App; die Termine verschwinden aus dem
				Familienplaner. Im Google Kalender selbst bleibt alles erhalten.
			</p>
			<button type="submit" class="ui-btn-danger w-full">
				<Icon name="trash" class="size-5" /> Anbindung entfernen
			</button>
		</form>
	{/if}
</div>

<Toast
	message={form && 'saved' in form
		? 'Gespeichert.'
		: form && 'removed' in form
			? 'Anbindung entfernt.'
			: null}
/>

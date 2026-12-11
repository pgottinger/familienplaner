<!--
	Termin bearbeiten oder löschen. `?serie=1` = ganze Serie, sonst nur dieser Termin;
	`?loeschen=1` = Bestätigungsschritt fürs Löschen (funktioniert ohne JavaScript).
-->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import BackLink from '#lib/components/BackLink.svelte';
	import EventForm from '#lib/components/EventForm.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { whenLabel } from '#lib/calendar/format.ts';
	import type { CalendarEvent } from '#lib/calendar/types.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const editable = $derived(data.editable);
	const month = $derived(editable?.event.startDate.slice(0, 7) ?? null);
	const isSeries = $derived(data.scope === 'series');

	/** Link auf diese Seite mit anderen Parametern (Ansicht bleibt erhalten). */
	function selfHref(opts: { serie?: boolean; loeschen?: boolean }): string {
		const params: string[] = [];
		if (opts.serie ?? isSeries) params.push('serie=1');
		if (data.view) params.push(`ansicht=${data.view}`);
		if (opts.loeschen) params.push('loeschen=1');
		return page.url.pathname + (params.length ? `?${params.join('&')}` : '');
	}

	const backHref = $derived(
		resolve('/(app)/kalender') +
			'?' +
			[month && `monat=${month}`, data.view && `ansicht=${data.view}`].filter(Boolean).join('&')
	);
	// Form-Actions behalten die Parameter (Scope, Ansicht).
	const actionQuery = $derived(
		[isSeries && 'serie=1', data.view && `ansicht=${data.view}`]
			.filter(Boolean)
			.map((p) => `&${p}`)
			.join('')
	);

	const errors = $derived<Record<string, string>>(
		form && 'errors' in form ? (form.errors as Record<string, string>) : {}
	);
	const saveError = $derived(form && 'error' in form ? (form.error as string) : null);
	const deleteError = $derived(form && 'deleteError' in form ? (form.deleteError as string) : null);
	const formValues = $derived(form && 'values' in form ? form.values : null);

	// Für die Zeitangabe in der Löschbestätigung.
	const summary = $derived<CalendarEvent | null>(
		editable
			? {
					...editable.event,
					id: editable.id,
					rawTitle: editable.event.title,
					htmlLink: editable.htmlLink,
					recurringEventId: null
				}
			: null
	);

	let deleting = $state(false);
</script>

<svelte:head>
	<title>{data.confirmDelete ? 'Termin löschen' : 'Termin bearbeiten'} · Familienplaner</title>
</svelte:head>

<!-- eslint-disable svelte/no-navigation-without-resolve -- Links aus resolve() bzw. page.url.pathname -->
<div class="mx-auto max-w-xl space-y-4">
	<div>
		<BackLink href={backHref}>Kalender</BackLink>
		<h2 class="mt-1 text-2xl font-bold">
			{#if data.confirmDelete}
				Termin löschen
			{:else if isSeries}
				Serie bearbeiten
			{:else}
				Termin bearbeiten
			{/if}
		</h2>
	</div>

	{#if data.loadError || !editable || !summary}
		<p role="alert" class="ui-alert-error">
			Der Termin konnte nicht geladen werden: {data.loadError ?? 'Unbekannter Fehler.'}
		</p>
		<div class="flex flex-col gap-3">
			{#if isSeries}
				<a href={selfHref({ serie: false })} class="ui-btn-primary w-full">
					<Icon name="pencil" class="size-5" />
					Nur diesen Termin bearbeiten
				</a>
			{/if}
			{#if data.googleLink}
				<a
					href={data.googleLink}
					target="_blank"
					rel="noopener noreferrer"
					class="ui-btn-secondary w-full"
				>
					<Icon name="externalLink" class="size-5" />
					In Google Kalender öffnen
				</a>
			{/if}
			<a href={backHref} class="ui-btn-secondary w-full">Zurück zum Kalender</a>
		</div>
	{:else if data.confirmDelete}
		<form
			method="POST"
			action="?/delete{actionQuery}"
			class="space-y-4 ui-card"
			use:enhance={() => {
				deleting = true;
				return async ({ update }) => {
					await update();
					deleting = false;
				};
			}}
		>
			<div>
				<p class="text-lg font-semibold break-words">{summary.title}</p>
				<p class="text-sm text-slate-600 dark:text-slate-400">{whenLabel(summary)}</p>
			</div>
			<input type="hidden" name="monat" value={month} />

			{#if editable.isRecurring}
				<fieldset class="space-y-1">
					<legend class="ui-label">
						Dieser Termin gehört zu einer Serie. Was soll gelöscht werden?
					</legend>
					<label class="flex min-h-11 items-center gap-3">
						<input
							type="radio"
							name="scope"
							value="instance"
							checked={!isSeries}
							class="size-5 text-red-600 focus:ring-red-600 dark:bg-slate-950"
						/>
						Nur diesen Termin
					</label>
					<label class="flex min-h-11 items-center gap-3">
						<input
							type="radio"
							name="scope"
							value="series"
							checked={isSeries}
							class="size-5 text-red-600 focus:ring-red-600 dark:bg-slate-950"
						/>
						Alle Termine der Serie
					</label>
				</fieldset>
			{:else}
				<input type="hidden" name="scope" value="instance" />
			{/if}

			<p class="text-sm text-slate-700 dark:text-slate-300">
				Der Termin wird auch aus dem Google-Familienkalender entfernt. Das lässt sich in der App
				nicht rückgängig machen.
			</p>
			{#if deleteError}
				<p role="alert" class="ui-alert-error">Löschen fehlgeschlagen: {deleteError}</p>
			{/if}
			<div class="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
				<a href={selfHref({ loeschen: false })} class="ui-btn-secondary">Abbrechen</a>
				<button
					type="submit"
					class="ui-btn bg-red-600 text-white hover:bg-red-700 dark:bg-red-700 dark:hover:bg-red-600"
					disabled={deleting}
				>
					<Icon name="trash" class="size-5" />
					{deleting ? 'Wird gelöscht …' : 'Wirklich löschen'}
				</button>
			</div>
		</form>
	{:else}
		{#if editable.isRecurring}
			<div
				class="flex rounded-lg bg-slate-200/70 p-1 text-sm font-medium dark:bg-slate-800"
				role="group"
				aria-label="Was bearbeiten?"
			>
				<a
					href={selfHref({ serie: false })}
					aria-current={!isSeries ? 'page' : undefined}
					class={[
						'flex min-h-11 flex-1 items-center justify-center rounded-md px-3 text-center',
						!isSeries
							? 'bg-white text-teal-800 shadow-sm dark:bg-slate-700 dark:text-teal-200'
							: 'text-slate-600 dark:text-slate-400'
					]}
				>
					Nur dieser Termin
				</a>
				{#if editable.seriesEditable}
					<a
						href={selfHref({ serie: true })}
						aria-current={isSeries ? 'page' : undefined}
						class={[
							'flex min-h-11 flex-1 items-center justify-center rounded-md px-3 text-center',
							isSeries
								? 'bg-white text-teal-800 shadow-sm dark:bg-slate-700 dark:text-teal-200'
								: 'text-slate-600 dark:text-slate-400'
						]}
					>
						Alle Termine der Serie
					</a>
				{:else if editable.htmlLink}
					<!-- Wiederholung passt nicht in die App-Formen: Serie nur in Google ändern -->
					<a
						href={editable.htmlLink}
						target="_blank"
						rel="noopener noreferrer"
						class="flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-md px-3 text-center text-slate-600 dark:text-slate-400"
					>
						Serie in Google ändern
						<Icon name="externalLink" class="size-4" />
					</a>
				{/if}
			</div>
		{/if}

		{#if saveError}
			<p role="alert" class="ui-alert-error">
				Der Termin konnte nicht gespeichert werden: {saveError}
			</p>
		{:else if Object.keys(errors).length > 0}
			<p role="alert" class="ui-alert-error">Bitte die markierten Felder prüfen.</p>
		{/if}

		{#key data.scope}
			<EventForm
				persons={data.persons}
				values={formValues ?? editable.values}
				{errors}
				action="?/save{actionQuery}"
				submitLabel="Speichern"
				savingLabel="Wird gespeichert …"
				cancelHref={backHref}
				showRecurrence={isSeries || !editable.isRecurring}
				recurrenceNote={editable.isRecurring
					? 'Nur dieser Termin wird geändert – die anderen Termine der Serie bleiben, wie sie sind.'
					: undefined}
			>
				{#snippet hint()}
					Änderungen werden direkt im Google-Familienkalender gespeichert.
					{#if isSeries}
						Einzeln geänderte oder gelöschte Termine dieser Serie werden zurückgesetzt, wenn sich
						Datum oder Uhrzeit der Serie ändern.
					{/if}
				{/snippet}
			</EventForm>
		{/key}

		<div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
			<a href={selfHref({ loeschen: true })} class="ui-btn-danger">
				<Icon name="trash" class="size-5" />
				{isSeries ? 'Serie löschen …' : 'Termin löschen …'}
			</a>
			{#if editable.htmlLink}
				<a
					href={editable.htmlLink}
					target="_blank"
					rel="noopener noreferrer"
					class="inline-flex min-h-11 items-center justify-center gap-1.5 text-sm ui-link"
				>
					<Icon name="externalLink" class="size-4" />
					In Google Kalender öffnen
				</a>
			{/if}
		</div>
	{/if}
</div>
<!-- eslint-enable svelte/no-navigation-without-resolve -->

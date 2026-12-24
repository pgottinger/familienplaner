<!--
	Neuer Termin im Google-Familienkalender (Felder: EventForm), optional gleich mit Fotos
	(PhotoPicker). Mit JavaScript leitet der Server mit dem geöffneten Termin weiter
	(`termin=…`); vorher lädt die Seite die Fotos dorthin hoch. Fehler dabei zeigt das
	Termin-Fenster (`page.state.attachmentErrors`).
-->
<script lang="ts">
	import type { ActionResult } from '$app/forms';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import EventForm from '#lib/components/EventForm.svelte';
	import PhotoPicker from '#lib/components/PhotoPicker.svelte';
	import type { PhotoPickerHandle } from '#lib/attachments/upload.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	let picker: PhotoPickerHandle | undefined = $state();

	async function onsaved(result: ActionResult): Promise<boolean> {
		if (result.type !== 'redirect' || !picker || picker.count() === 0) return false;
		const target = new URL(result.location, location.href);
		const termin = target.searchParams.get('termin');
		let errors: string[];
		if (termin) {
			errors = await picker.upload(resolve('/(app)/kalender') + '?/attachUpload', {
				eventId: termin
			});
		} else {
			picker.clear();
			errors = [
				'Die Fotos konnten nicht angehängt werden, weil der Termin noch nicht abgeglichen ist. Bitte am Termin erneut hinzufügen.'
			];
		}
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- Weiterleitung des Servers
		await goto(target.pathname + target.search, {
			state: errors.length > 0 ? { attachmentErrors: errors } : {}
		});
		return true;
	}

	const errors = $derived<Record<string, string>>(
		(form && 'errors' in form ? form.errors : undefined) ?? {}
	);
	const backHref = $derived(
		resolve('/(app)/kalender') + (data.view ? `?ansicht=${data.view}` : '')
	);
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

	{#if form && 'created' in form && form.created}
		<!-- Ohne JavaScript: Termin angelegt, aber nicht alle Fotos gespeichert. -->
		<div role="alert" class="space-y-2 ui-alert-error">
			<p>Der Termin ist angelegt, aber nicht alle Fotos wurden gespeichert:</p>
			<ul class="list-disc pl-5">
				{#each form.created.errors as message (message)}<li>{message}</li>{/each}
			</ul>
		</div>
		<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- Adresse vom Server -->
		<a href={form.created.href} class="ui-btn-primary w-full">Zum Termin</a>
	{:else}
		{#if form && 'error' in form && form.error}
			<p role="alert" class="ui-alert-error">
				Der Termin konnte nicht angelegt werden: {form.error}
			</p>
		{:else if Object.keys(errors).length > 0}
			<p role="alert" class="ui-alert-error">Bitte die markierten Felder prüfen.</p>
		{/if}

		<EventForm
			persons={data.persons}
			values={(form && 'values' in form ? form.values : undefined) ?? data.defaults}
			{errors}
			submitLabel="Termin anlegen"
			savingLabel="Wird angelegt …"
			{onsaved}
		>
			{#snippet extra()}
				<PhotoPicker bind:this={picker} id="ev-photos" />
			{/snippet}
			{#snippet hint()}
				Der Termin wird im Google-Familienkalender angelegt. Ändern und löschen geht danach hier in
				der App (Termin antippen) oder in Google Kalender. Fotos bleiben nur in der App.
			{/snippet}
		</EventForm>
	{/if}
</div>

<!--
	Neuer Termin im Google-Familienkalender (Felder: EventForm).
-->
<script lang="ts">
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import EventForm from '#lib/components/EventForm.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const errors = $derived<Record<string, string>>(form?.errors ?? {});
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

	{#if form?.error}
		<p role="alert" class="ui-alert-error">
			Der Termin konnte nicht angelegt werden: {form.error}
		</p>
	{:else if Object.keys(errors).length > 0}
		<p role="alert" class="ui-alert-error">Bitte die markierten Felder prüfen.</p>
	{/if}

	<EventForm
		persons={data.persons}
		values={form?.values ?? data.defaults}
		{errors}
		submitLabel="Termin anlegen"
		savingLabel="Wird angelegt …"
		cancelHref={backHref}
	>
		{#snippet hint()}
			Der Termin wird im Google-Familienkalender angelegt. Ändern und löschen geht danach hier in
			der App (Termin antippen) oder in Google Kalender.
		{/snippet}
	</EventForm>
</div>

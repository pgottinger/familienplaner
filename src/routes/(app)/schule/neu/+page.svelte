<!-- Neuer Stundenplan (Issue #66, US-1/US-9): Kind, „gilt ab“ und leer oder als Kopie. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import { fullDate } from '#lib/school/view.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const values = $derived(form?.values ?? data.values);
	const errors: Partial<Record<'person' | 'validFrom' | 'copyFrom', string>> = $derived(
		form?.errors ?? {}
	);
	const back = $derived(
		`${resolve('/(app)/schule/plaene')}${values.personId ? `?kind=${values.personId}` : ''}`
	);
</script>

<svelte:head>
	<title>Neuer Plan · Schule · Familienplaner</title>
</svelte:head>

<div class="mx-auto max-w-xl space-y-4">
	<div>
		<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- Pfad aus resolve(), nur Query ergänzt -->
		<BackLink href={back}>Stundenpläne</BackLink>
		<h2 class="mt-1 text-2xl font-bold">Neuer Plan</h2>
	</div>

	{#if data.children.length === 0}
		<div class="space-y-2 ui-empty">
			<p class="font-medium">Noch keine Kinder.</p>
			<p class="ui-hint">Stundenpläne gibt es für Personen mit der Rolle „Kind“.</p>
		</div>
	{:else}
		{#if form?.error}
			<p role="alert" class="ui-alert-error">{form.error}</p>
		{/if}
		<form method="POST" use:enhance class="space-y-4 ui-card">
			<div>
				<label for="person" class="ui-label">Kind</label>
				<select id="person" name="person" class="ui-input" value={values.personId}>
					{#each data.children as child (child.id)}
						<option value={child.id}>{child.name}</option>
					{/each}
				</select>
				{#if errors.person}<p class="mt-1 ui-field-error">{errors.person}</p>{/if}
			</div>
			<div>
				<label for="validFrom" class="ui-label">Gilt ab</label>
				<input
					id="validFrom"
					name="validFrom"
					type="date"
					required
					class="ui-input"
					value={values.validFrom}
					aria-invalid={errors.validFrom ? true : undefined}
				/>
				{#if errors.validFrom}<p class="mt-1 ui-field-error">{errors.validFrom}</p>{/if}
				<p class="mt-1 ui-hint">Ein älterer Plan des Kindes gilt dann bis zum Vortag.</p>
			</div>
			<div>
				<label for="copyFrom" class="ui-label">Vorlage</label>
				<select id="copyFrom" name="copyFrom" class="ui-input" value={values.copyFromId}>
					<option value="">Leer, nur Zeitraster (45 Minuten)</option>
					{#each data.plans as plan (plan.id)}
						<option value={plan.id}>Kopie: {plan.childName}, ab {fullDate(plan.validFrom)}</option>
					{/each}
				</select>
				{#if errors.copyFrom}<p class="mt-1 ui-field-error">{errors.copyFrom}</p>{/if}
			</div>
			<button type="submit" class="ui-btn-primary w-full">Anlegen</button>
		</form>
	{/if}
</div>

<!-- Fach bearbeiten (Issue #66): Name, Kürzel, Farbe aus der festen Palette, Mitnehmen. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import SubjectBadge from '#lib/components/school/SubjectBadge.svelte';
	import { SUBJECT_COLORS } from '#lib/school/colors.ts';
	import { BRING_MAX, SUBJECT_NAME_MAX } from '#lib/school/limits.ts';
	import { KUERZEL_MAX } from '#lib/school/subjects.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const values = $derived(
		form?.values ?? {
			name: data.subject.name,
			kuerzel: data.subject.kuerzel,
			farbe: data.subject.farbe,
			bring: data.subject.bring ?? ''
		}
	);
	const errors: Partial<Record<'name' | 'kuerzel' | 'farbe' | 'bring', string>> = $derived(
		form?.errors ?? {}
	);
	const back = $derived(resolve('/(app)/schule/plan/[planId]/faecher', { planId: data.planId }));
</script>

<svelte:head>
	<title>{data.subject.name} · Fächer · Familienplaner</title>
</svelte:head>

<div class="mx-auto max-w-xl space-y-4">
	<div>
		<BackLink href={back}>Fächer</BackLink>
		<h2 class="mt-1 text-2xl font-bold">Fach bearbeiten</h2>
	</div>

	<form method="POST" action="?/save" use:enhance class="space-y-4 ui-card">
		<div>
			<label for="name" class="ui-label">Name</label>
			<input
				id="name"
				name="name"
				required
				maxlength={SUBJECT_NAME_MAX}
				class="ui-input"
				value={values.name}
				aria-invalid={errors.name ? true : undefined}
			/>
			{#if errors.name}<p class="mt-1 ui-field-error">{errors.name}</p>{/if}
		</div>
		<div>
			<label for="kuerzel" class="ui-label">Kürzel</label>
			<input
				id="kuerzel"
				name="kuerzel"
				maxlength={KUERZEL_MAX}
				class="ui-input w-28"
				value={values.kuerzel}
				aria-invalid={errors.kuerzel ? true : undefined}
			/>
			{#if errors.kuerzel}<p class="mt-1 ui-field-error">{errors.kuerzel}</p>{/if}
			<p class="mt-1 ui-hint">Leer lassen für einen Vorschlag.</p>
		</div>
		<fieldset>
			<legend class="ui-label">Farbe</legend>
			<div class="mt-2 grid grid-cols-6 gap-2">
				{#each SUBJECT_COLORS as color (color.key)}
					<label class="relative flex cursor-pointer justify-center">
						<input
							type="radio"
							name="farbe"
							value={color.key}
							checked={values.farbe === color.key}
							class="peer sr-only"
						/>
						<SubjectBadge
							subject={{ kuerzel: values.kuerzel || data.subject.kuerzel, farbe: color.key }}
							class="size-11 peer-checked:ring-2 peer-checked:ring-teal-700 peer-checked:ring-offset-2 peer-focus-visible:outline-2 peer-focus-visible:outline-teal-600 dark:ring-offset-slate-900 dark:peer-checked:ring-teal-400"
						/>
						<span class="sr-only">{color.label}</span>
					</label>
				{/each}
			</div>
			{#if errors.farbe}<p class="mt-1 ui-field-error">{errors.farbe}</p>{/if}
		</fieldset>
		<div>
			<label for="bring" class="ui-label">Mitnehmen</label>
			<input
				id="bring"
				name="bring"
				maxlength={BRING_MAX}
				placeholder="z. B. Sportbeutel, Turnschuhe"
				class="ui-input"
				value={values.bring}
				aria-invalid={errors.bring ? true : undefined}
			/>
			{#if errors.bring}<p class="mt-1 ui-field-error">{errors.bring}</p>{/if}
			<p class="mt-1 ui-hint">Mehrere Dinge mit Komma trennen.</p>
		</div>
		<button type="submit" class="ui-btn-primary w-full">Speichern</button>
	</form>

	<form
		method="POST"
		action="?/delete"
		class="space-y-3 border-t border-slate-200 pt-6 dark:border-slate-800"
		use:enhance={({ cancel }) => {
			if (!confirm(`Fach „${data.subject.name}“ löschen?`)) cancel();
		}}
	>
		<p class="text-sm text-slate-600 dark:text-slate-400">
			{#if data.lessons > 0}
				Löscht das Fach und seine {data.lessons} Stunden im Wochenraster. Noten bleiben erhalten.
			{:else}
				Das Fach steht in keiner Stunde. Noten bleiben erhalten.
			{/if}
		</p>
		<button type="submit" class="ui-btn-danger w-full">
			<Icon name="trash" class="size-5" /> Fach löschen
		</button>
	</form>
</div>

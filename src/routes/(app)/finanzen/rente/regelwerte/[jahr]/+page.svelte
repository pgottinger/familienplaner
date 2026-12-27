<!-- Fassung der Regelwerte bearbeiten oder anlegen (Issue #153, Stufe 3). -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const values = $derived<Record<string, string>>(form?.values ?? data.values);
	const errors = $derived<Record<string, string>>(form?.errors ?? {});
	const err = (key: string) => (errors[key] ? `${key}-error` : undefined);
</script>

<svelte:head>
	<title>Regelwerte {data.year} · Rente · Finanzen · Familienplaner</title>
</svelte:head>

{#snippet fieldError(key: string)}
	{#if errors[key]}<p id="{key}-error" class="mt-1 ui-field-error">{errors[key]}</p>{/if}
{/snippet}

<div class="max-w-xl space-y-4">
	<div>
		<BackLink href={resolve('/(app)/finanzen/rente/regelwerte')}>Regelwerte</BackLink>
		<h2 class="mt-1 text-2xl font-bold">
			{data.isNew ? `Neue Fassung ab ${data.year}` : `Fassung ${data.year} bearbeiten`}
		</h2>
		{#if data.isNew}
			<p class="text-sm text-slate-600 dark:text-slate-400">
				Vorbelegt mit den Werten von {data.year - 1}. Nur ändern, was neu ist.
			</p>
		{/if}
	</div>

	<form
		method="POST"
		class="space-y-4"
		use:enhance={() =>
			async ({ update }) =>
				update({ reset: false })}
	>
		<input type="hidden" name="loaded" value={form?.loaded ?? data.loaded} />
		{#if Object.keys(errors).length}
			<p role="alert" class="ui-alert-error">
				{errors.form ?? 'Bitte die markierten Felder prüfen.'}
			</p>
		{/if}
		{#each data.groups as g (g.key)}
			<fieldset class="space-y-3 ui-card">
				<legend class="float-left mb-1 w-full text-lg font-semibold">{g.label}</legend>
				<div class="clear-both space-y-3">
					{#each g.fields as f (f.key)}
						<div>
							<div class="grid grid-cols-[minmax(0,1fr)_7rem] items-center gap-3">
								<label for={f.key} class="text-sm font-medium break-words hyphens-auto">
									{f.label}{f.unit ? ` (${f.unit})` : ''}
								</label>
								<input
									id={f.key}
									name={f.key}
									value={values[f.key]}
									inputmode="decimal"
									autocomplete="off"
									required
									class="ui-input text-right tabular-nums"
									aria-describedby={err(f.key)}
								/>
							</div>
							{@render fieldError(f.key)}
						</div>
					{/each}
					<div>
						<label for={g.sourceKey} class="ui-label">Quelle (Adresse)</label>
						<input
							id={g.sourceKey}
							name={g.sourceKey}
							type="url"
							value={values[g.sourceKey]}
							maxlength="500"
							required
							class="ui-input"
							aria-describedby={err(g.sourceKey)}
						/>
						{@render fieldError(g.sourceKey)}
					</div>
				</div>
			</fieldset>
		{/each}
		<div class="space-y-3 ui-card">
			<div>
				<label for="checkedOn" class="ui-label">Geprüft am (optional)</label>
				<input
					id="checkedOn"
					name="checkedOn"
					type="date"
					value={values.checkedOn}
					class="ui-input"
					aria-describedby={err('checkedOn')}
				/>
				{@render fieldError('checkedOn')}
			</div>
			<div>
				<label for="note" class="ui-label">Notiz (optional)</label>
				<textarea
					id="note"
					name="note"
					rows="3"
					maxlength="1000"
					class="ui-input"
					aria-describedby={err('note')}>{values.note}</textarea
				>
				{@render fieldError('note')}
			</div>
		</div>
		<button type="submit" class="ui-btn-primary w-full">
			{data.isNew ? 'Anlegen' : 'Speichern'}
		</button>
	</form>
</div>

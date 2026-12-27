<!-- Vertrag mit Förderung (Issue #114, US-17, US-18): Fördermodell, berechtigte Person mit
     Geburtsdatum, erstes Beitragsjahr, Kinder mit Kinderzulage. Ohne JavaScript bedienbar:
     Es steht immer eine leere Zeile für ein weiteres Kind da. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const values = $derived(form && 'values' in form && form.values ? form.values : data.values);
	const errors = $derived<Record<string, string>>(
		form && 'errors' in form && form.errors ? form.errors : {}
	);
	const err = (key: string) => (errors[key] ? `pension-${key}-error` : undefined);
	// svelte-ignore state_referenced_locally
	let children = $state(
		values.childPerson
			.map((person, i) => ({
				person,
				birthYear: values.childBirthYear[i] ?? '',
				until: values.childUntil[i] ?? ''
			}))
			.concat({ person: '', birthYear: '', until: '' })
	);
	const backHref = $derived(
		data.exists
			? resolve('/(app)/finanzen/konten/[id]/vorsorge', { id: data.account.id })
			: resolve('/(app)/finanzen/konten/[id]', { id: data.account.id })
	);
</script>

<svelte:head>
	<title>Vertrag · {data.account.name} · Finanzen · Familienplaner</title>
</svelte:head>

{#snippet fieldError(key: string)}
	{#if errors[key]}<p id="pension-{key}-error" class="mt-1 ui-field-error">{errors[key]}</p>{/if}
{/snippet}

<div class="max-w-xl space-y-4 lg:max-w-5xl">
	<div>
		<BackLink href={backHref}>{data.exists ? 'Altersvorsorge' : data.account.name}</BackLink>
		<h2 class="mt-1 text-2xl font-bold">
			{data.exists ? 'Vertrag bearbeiten' : 'Vertrag einrichten'}
		</h2>
	</div>

	{#if data.models.length === 0}
		<div class="ui-empty">
			<p class="font-medium">Noch kein Fördermodell</p>
			<p class="text-sm">Zuerst ein Fördermodell anlegen oder eine Vorlage übernehmen.</p>
			<a
				href={resolve('/(app)/finanzen/foerdermodelle')}
				class="inline-flex min-h-11 items-center ui-link"
			>
				Zu den Fördermodellen
			</a>
		</div>
	{:else}
		<form
			method="POST"
			action="?/save"
			class="space-y-4 lg:grid lg:grid-cols-2 lg:items-start lg:gap-4 lg:space-y-0"
			use:enhance={() =>
				async ({ update }) =>
					update({ reset: false })}
		>
			<input type="hidden" name="loaded" value={values.loaded} />
			{#if errors.form}<p role="alert" class="ui-alert-error lg:col-span-2">{errors.form}</p>{/if}
			<div class="space-y-4 ui-card">
				<div>
					<label for="pension-model" class="ui-label">Fördermodell</label>
					<select
						id="pension-model"
						name="modelId"
						class="ui-input"
						aria-describedby={err('modelId')}
					>
						{#each data.models as m (m.id)}
							<option value={m.id} selected={values.modelId === m.id}>{m.name}</option>
						{/each}
					</select>
					{@render fieldError('modelId')}
					<a
						href={resolve('/(app)/finanzen/foerdermodelle')}
						class="inline-flex min-h-11 items-center text-sm ui-link"
					>
						Fördermodelle ansehen und ändern
					</a>
				</div>
				<div>
					<label for="pension-person" class="ui-label">Zulageberechtigte Person</label>
					<select
						id="pension-person"
						name="beneficiaryPersonId"
						class="ui-input"
						aria-describedby={err('beneficiaryPersonId')}
					>
						<option value="" selected={!values.beneficiaryPersonId}>–</option>
						{#each data.persons as p (p.id)}
							<option value={p.id} selected={values.beneficiaryPersonId === p.id}>{p.name}</option>
						{/each}
					</select>
					{@render fieldError('beneficiaryPersonId')}
				</div>
				<div class="grid grid-cols-2 gap-3">
					<div>
						<label for="pension-birth" class="ui-label">Geburtsdatum</label>
						<input
							id="pension-birth"
							name="birthDate"
							type="date"
							value={values.birthDate}
							class="ui-input"
							aria-describedby={err('birthDate') ?? 'pension-birth-hint'}
						/>
						<p id="pension-birth-hint" class="mt-1 ui-hint">für Einmalbonus und Frühstart-Rente</p>
						{@render fieldError('birthDate')}
					</div>
					<div>
						<label for="pension-from" class="ui-label">Erstes Beitragsjahr</label>
						<input
							id="pension-from"
							name="fromYear"
							value={values.fromYear}
							inputmode="numeric"
							autocomplete="off"
							required
							class="ui-input text-right tabular-nums"
							aria-describedby={err('fromYear')}
						/>
						{@render fieldError('fromYear')}
					</div>
				</div>
			</div>

			<fieldset class="space-y-4 ui-card" aria-describedby={err('children') ?? 'pension-kids-hint'}>
				<legend class="float-left mb-1 w-full font-semibold">Kinder mit Kinderzulage</legend>
				<p id="pension-kids-hint" class="ui-hint">
					Gezählt wird ab dem Geburtsjahr bis zum letzten Jahr mit Kindergeld (leer = offen).
				</p>
				{#each children as k, i (i)}
					<!-- Handy: Kind über die ganze Breite, darunter Geburtsjahr und letztes Jahr. -->
					<div
						class="grid grid-cols-[1fr_1fr_auto] items-end gap-2 sm:grid-cols-[1fr_6rem_6rem_auto]"
					>
						<div class="col-span-2 sm:col-span-1">
							<label for="pension-kid-{i}" class="ui-label">Kind</label>
							<select
								id="pension-kid-{i}"
								name="childPerson"
								bind:value={k.person}
								class="ui-input"
							>
								<option value="">–</option>
								{#each data.persons as p (p.id)}
									<option value={p.id}>{p.name}</option>
								{/each}
							</select>
						</div>
						<div class="row-start-2 sm:row-start-1">
							<label for="pension-kid-year-{i}" class="ui-label">geboren</label>
							<input
								id="pension-kid-year-{i}"
								name="childBirthYear"
								bind:value={k.birthYear}
								inputmode="numeric"
								autocomplete="off"
								class="ui-input text-right tabular-nums"
							/>
						</div>
						<div class="row-start-2 sm:row-start-1">
							<label for="pension-kid-until-{i}" class="ui-label">bis</label>
							<input
								id="pension-kid-until-{i}"
								name="childUntil"
								bind:value={k.until}
								inputmode="numeric"
								autocomplete="off"
								placeholder="offen"
								class="ui-input text-right tabular-nums"
							/>
						</div>
						<button
							type="button"
							class="col-start-3 row-start-1 flex size-11 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 sm:col-start-4 dark:hover:bg-slate-800"
							aria-label="Kind {i + 1} entfernen"
							onclick={() => (children = children.filter((_, j) => j !== i))}
						>
							<Icon name="x" class="size-5" />
						</button>
					</div>
				{/each}
				{#if children.length < 10}
					<button
						type="button"
						class="inline-flex min-h-11 items-center gap-1 ui-link"
						onclick={() => (children = [...children, { person: '', birthYear: '', until: '' }])}
					>
						<Icon name="plus" class="size-4" /> Kind
					</button>
				{/if}
				{@render fieldError('children')}
			</fieldset>

			<button
				type="submit"
				class="ui-btn-primary w-full lg:col-span-2 lg:w-auto lg:min-w-60 lg:justify-self-start"
			>
				{data.exists ? 'Speichern' : 'Einrichten'}
			</button>
		</form>
	{/if}

	{#if data.exists}
		<form
			method="POST"
			action="?/delete"
			class="max-w-xl space-y-3 border-t border-slate-200 pt-6 dark:border-slate-800"
			use:enhance={({ cancel }) => {
				const what = data.years
					? ` mit ${data.years === 1 ? '1 Beitragsjahr' : `${data.years} Beitragsjahren`}`
					: '';
				if (!confirm(`Vertrag von „${data.account.name}“${what} entfernen?`)) cancel();
			}}
		>
			<p class="text-sm text-slate-600 dark:text-slate-400">
				Entfernt den Vertrag{data.years
					? ` mit ${data.years === 1 ? '1 Beitragsjahr' : `${data.years} Beitragsjahren`}`
					: ''}. Konto, Stände und Sparplan bleiben.
			</p>
			{#if form && 'deleteError' in form}
				<p role="alert" class="ui-alert-error">{form.deleteError}</p>
			{/if}
			<button type="submit" class="ui-btn-danger w-full">
				<Icon name="trash" class="size-5" /> Vertrag entfernen
			</button>
		</form>
	{/if}
</div>

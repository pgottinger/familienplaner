<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Toast from '#lib/components/Toast.svelte';
	import { live } from '#lib/live.svelte.ts';
	import { monthShort } from '#lib/finance/months.ts';
	import type { PageProps } from './$types';
	import MonthInput from '#lib/components/MonthInput.svelte';

	let { data, form }: PageProps = $props();
	live('finance');
	const v = $derived(data.version);
	const values = $derived(
		(form && 'values' in form ? form.values : null) ?? {
			name: v.name,
			validFrom: v.validFrom,
			mainAccountIds: v.mainAccountIds
		}
	);
	const errors = $derived<Record<string, string>>(
		form && 'errors' in form ? (form.errors as Record<string, string>) : {}
	);
</script>

<svelte:head>
	<title>Version {v.name} · Finanzen · Familienplaner</title>
</svelte:head>

<!-- eslint-disable svelte/no-navigation-without-resolve -- Pfade aus resolve(), nur Query ergänzt -->
<div class="max-w-xl space-y-4">
	<div>
		<BackLink href={resolve('/(app)/finanzen/plan/versionen')}>Versionen</BackLink>
		<h2 class="mt-1 text-2xl font-bold">Version {v.name} bearbeiten</h2>
		<p class="text-sm text-slate-600 dark:text-slate-400">
			{monthShort(v.validFrom)}–{v.validTo ? monthShort(v.validTo) : 'offen'} · {v.itemCount} Posten ·
			<a class="ui-link-tap" href="{resolve('/(app)/finanzen/plan')}?version={v.id}">
				Plan ansehen
			</a>
		</p>
	</div>

	{#if v.locked}
		<p class="ui-alert-warning">
			{v.superseded
				? 'Eine neuere Version gilt schon, deshalb ist diese gesperrt.'
				: 'Diese Version ist gesperrt.'}
			Name, Beginn, Hauptkonten und Posten lassen sich erst nach dem Entsperren ändern.
		</p>
	{/if}

	<form method="POST" action="?/save" class="space-y-4 ui-card" use:enhance>
		{#if errors.form}<p role="alert" class="ui-alert-error">{errors.form}</p>{/if}
		<fieldset disabled={v.locked} class="space-y-4">
			<div>
				<label for="v-name" class="ui-label">Name</label>
				<input
					id="v-name"
					name="name"
					value={values.name}
					maxlength="40"
					required
					class="ui-input"
					aria-describedby={errors.name ? 'v-name-error' : undefined}
				/>
				{#if errors.name}<p id="v-name-error" class="mt-1 ui-field-error">{errors.name}</p>{/if}
			</div>
			<div>
				<label for="v-from" class="ui-label">Gilt ab</label>
				<MonthInput id="v-from" name="validFrom" value={values.validFrom} required />
				{#if errors.validFrom}<p class="mt-1 ui-field-error">{errors.validFrom}</p>{/if}
			</div>
			<input type="hidden" name="loadedMainAccountIds" value={v.mainAccountIds.join(',')} />
			<fieldset>
				<legend class="ui-label">Hauptkonten der Kaskade</legend>
				<div class="mt-1 space-y-1">
					{#each data.accounts as a (a.id)}
						<label class="flex min-h-11 items-center gap-3">
							<input
								type="checkbox"
								name="mainAccountIds"
								value={a.id}
								checked={values.mainAccountIds.includes(a.id)}
								class="ui-checkbox"
							/>
							{a.name}
						</label>
					{/each}
				</div>
				{#if errors.mainAccountIds}
					<p class="mt-1 ui-field-error">{errors.mainAccountIds}</p>
				{/if}
			</fieldset>
			<button type="submit" class="ui-btn-primary w-full">Speichern</button>
		</fieldset>
	</form>

	<section class="space-y-3 ui-card">
		<h3 class="font-semibold">Schreibschutz</h3>
		{#if v.locked}
			<form
				method="POST"
				action="?/unlock"
				use:enhance={({ cancel }) => {
					if (
						!confirm(
							`Version „${v.name}“ entsperren? Danach lassen sich ihre Posten wieder ändern.`
						)
					)
						cancel();
				}}
			>
				<button type="submit" class="ui-btn-secondary w-full">Entsperren</button>
			</form>
		{:else}
			<p class="text-sm text-slate-600 dark:text-slate-400">
				{v.lockMode === 'unlocked'
					? 'Diese Version wurde entsperrt, obwohl eine neuere gilt.'
					: 'Posten dieser Version lassen sich ändern.'}
			</p>
			<form method="POST" action="?/lock" use:enhance>
				<button type="submit" class="ui-btn-secondary w-full">
					{v.lockMode === 'unlocked' ? 'Wieder sperren' : 'Sperren'}
				</button>
			</form>
		{/if}
	</section>

	{#if !v.locked}
		<form
			method="POST"
			action="?/delete"
			class="space-y-3 border-t border-slate-200 pt-6 dark:border-slate-800"
			use:enhance={({ cancel }) => {
				if (!confirm(`Version „${v.name}“ mit ${v.itemCount} Posten löschen?`)) cancel();
			}}
		>
			<p class="text-sm text-slate-600 dark:text-slate-400">
				Löscht die Version mit {v.itemCount} Posten. Das lässt sich nicht rückgängig machen.
			</p>
			{#if form && 'deleteError' in form}<p role="alert" class="ui-alert-error">
					{form.deleteError}
				</p>{/if}
			<button type="submit" class="ui-btn-danger w-full">
				<Icon name="trash" class="size-5" /> Version löschen
			</button>
		</form>
	{/if}
</div>

<Toast message={form && 'saved' in form ? (form.saved ?? null) : null} />

<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import PersonFelder from '#lib/components/PersonFelder.svelte';
	import PinFelder from '#lib/components/PinFelder.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const t = $derived(data.target);
	const values = $derived(form?.update?.values ?? t);

	const card = 'ui-card space-y-4';
	const primary = 'ui-btn-primary w-full';
</script>

<svelte:head>
	<title>{t.name} bearbeiten · Familienplaner</title>
</svelte:head>

<div class="mx-auto max-w-xl space-y-6">
	<div>
		<BackLink href={resolve('/(app)/einstellungen/personen')}>Personen</BackLink>
		<h2 class="mt-1 text-2xl font-bold break-words">{t.name}</h2>
		{#if t.locked}
			<p class="mt-2 ui-alert-warning">
				Wegen zu vieler Fehlversuche gesperrt. Mit „PIN zurücksetzen“ wird die Sperre aufgehoben.
			</p>
		{/if}
	</div>

	<form
		method="POST"
		action="?/update"
		class={card}
		use:enhance={() =>
			({ update }) =>
				update({ reset: false })}
	>
		<h2 class="text-lg font-semibold">Daten</h2>
		<PersonFelder
			farben={data.farben}
			{values}
			errors={form?.update?.errors}
			idPrefix="edit"
			withGoogleEmail
		/>
		<label class="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
			<input type="checkbox" name="isAdmin" checked={values.isAdmin} class="ui-checkbox" />
			Admin (darf Personen verwalten)
		</label>
		{#if form?.update && 'message' in form.update}
			<p role="alert" class="ui-alert-error">
				{form.update.message}
			</p>
		{/if}
		{#if form?.saved}
			<p role="status" class="ui-alert-success">Gespeichert.</p>
		{/if}
		<button type="submit" class={primary}>Speichern</button>
	</form>

	<form method="POST" action="?/resetPin" class={card} use:enhance>
		<h2 class="text-lg font-semibold">PIN zurücksetzen</h2>
		<p class="text-sm text-slate-600 dark:text-slate-400">
			Vergibt eine neue PIN{data.isSelf ? '' : ` für ${t.name}`} und meldet alle Geräte dieser Person
			ab.
		</p>
		<PinFelder errors={form?.resetPin?.errors} idPrefix="reset" label="Neue PIN" />
		{#if form?.pinReset}
			<p role="status" class="ui-alert-success">PIN wurde zurückgesetzt.</p>
		{/if}
		<button type="submit" class={primary}>PIN zurücksetzen</button>
	</form>

	{#if !data.isSelf}
		<form
			method="POST"
			action="?/delete"
			class={card}
			use:enhance={({ cancel }) => {
				if (!confirm(`${t.name} wirklich löschen?`)) cancel();
			}}
		>
			<h2 class="text-lg font-semibold">Person löschen</h2>
			<p class="text-sm text-slate-600 dark:text-slate-400">
				Entfernt {t.name} mit allen Anmeldungen. Das kann nicht rückgängig gemacht werden.
			</p>
			{#if form?.deleteError}
				<p role="alert" class="ui-alert-error">
					{form.deleteError}
				</p>
			{/if}
			<button type="submit" class="ui-btn-danger w-full"> Löschen </button>
		</form>
	{/if}
</div>

<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import AdminPinField from '#lib/components/AdminPinField.svelte';
	import BackLink from '#lib/components/BackLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Toast from '#lib/components/Toast.svelte';
	import PersonFelder from '#lib/components/PersonFelder.svelte';
	import PinFelder from '#lib/components/PinFelder.svelte';
	import RoleFields from '#lib/components/RoleFields.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const t = $derived(data.target);
	const values = $derived(form?.update?.values ?? t);
	const rights = $derived(form?.rights ?? t);

	const card = 'ui-card space-y-4';
	const primary = 'ui-btn-primary w-full';
	const hint = 'text-sm text-slate-600 dark:text-slate-400';
</script>

<svelte:head>
	<title>{t.name} bearbeiten · Familienplaner</title>
</svelte:head>

<div class="mx-auto max-w-xl space-y-6">
	<div>
		<BackLink href={resolve('/(app)/einstellungen/personen')}>Personen</BackLink>
		<h2 class="mt-1 text-2xl font-bold break-words">{t.name} bearbeiten</h2>
		{#if t.locked}
			<p class="mt-2 ui-alert-warning">
				Wegen zu vieler Fehlversuche gesperrt.
				{data.isSelf
					? 'Nach Ablauf der Sperre geht es wieder; ein anderer Admin kann sie sofort aufheben.'
					: 'Mit „PIN zurücksetzen“ wird die Sperre aufgehoben.'}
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
		{#if form?.update && 'message' in form.update}
			<p role="alert" class="ui-alert-error">
				{form.update.message}
			</p>
		{/if}
		<button type="submit" class={primary}>Speichern</button>
	</form>

	{#if data.isSelf}
		<section class={card} aria-labelledby="rights-heading">
			<h2 id="rights-heading" class="text-lg font-semibold">Rolle und Rechte</h2>
			<RoleFields role={t.role} isAdmin={t.isAdmin} idPrefix="rights" locked />
		</section>
	{:else}
		<form
			method="POST"
			action="?/rights"
			class={card}
			use:enhance={() =>
				({ update }) =>
					update({ reset: false })}
		>
			<h2 class="text-lg font-semibold">Rolle und Rechte</h2>
			{#key `${t.id}-${t.role}-${t.isAdmin}`}
				<RoleFields role={rights.role} isAdmin={rights.isAdmin} idPrefix="rights" />
			{/key}
			<AdminPinField
				idPrefix="rights"
				error={form?.rights && 'adminPin' in form.rights ? form.rights.adminPin : undefined}
			/>
			{#if form?.rights && 'message' in form.rights}
				<p role="alert" class="ui-alert-error">{form.rights.message}</p>
			{/if}
			<button type="submit" class={primary}>Rechte speichern</button>
		</form>
	{/if}

	{#if data.isSelf}
		<section class={card} aria-labelledby="pin-heading">
			<h2 id="pin-heading" class="text-lg font-semibold">PIN</h2>
			<p class={hint}>
				Deine eigene PIN änderst du unter
				<a href={resolve('/(app)/konto')} class="ui-link">Mein Konto</a> – dort mit deiner bisherigen
				PIN.
			</p>
		</section>
	{:else}
		<form method="POST" action="?/resetPin" class={card} use:enhance>
			<h2 class="text-lg font-semibold">PIN zurücksetzen</h2>
			<p class={hint}>
				Vergibt eine neue PIN für {t.name}, hebt eine Sperre auf und meldet {t.name} auf allen Geräten
				ab.
			</p>
			<PinFelder errors={form?.resetPin?.errors} idPrefix="reset" label="Neue PIN" />
			<AdminPinField idPrefix="reset" error={form?.resetPin?.errors?.adminPin} />
			<button type="submit" class={primary}>PIN zurücksetzen</button>
		</form>

		<form
			method="POST"
			action="?/delete"
			class={card}
			use:enhance={({ cancel }) => {
				if (!confirm(`${t.name} wirklich löschen?`)) cancel();
			}}
		>
			<h2 class="text-lg font-semibold">Person löschen</h2>
			<p class={hint}>
				Entfernt {t.name} mit allen Anmeldungen. Das kann nicht rückgängig gemacht werden.
			</p>
			<AdminPinField idPrefix="delete" error={form?.deletePinError} />
			{#if form?.deleteError}
				<p role="alert" class="ui-alert-error">
					{form.deleteError}
				</p>
			{/if}
			<button type="submit" class="ui-btn-danger w-full">
				<Icon name="trash" class="size-5" /> Person löschen
			</button>
		</form>
	{/if}
</div>

<Toast
	message={form?.saved
		? 'Gespeichert.'
		: form?.rightsSaved
			? 'Rechte gespeichert.'
			: form?.pinReset
				? 'PIN wurde zurückgesetzt.'
				: null}
/>

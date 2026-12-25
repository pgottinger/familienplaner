<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import AdminPinField from '#lib/components/AdminPinField.svelte';
	import BackLink from '#lib/components/BackLink.svelte';
	import PersonFelder from '#lib/components/PersonFelder.svelte';
	import PinFelder from '#lib/components/PinFelder.svelte';
	import RoleFields from '#lib/components/RoleFields.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<svelte:head>
	<title>Person hinzufügen · Familienplaner</title>
</svelte:head>

<div class="mx-auto max-w-xl space-y-6">
	<div>
		<BackLink href={resolve('/(app)/einstellungen/personen')}>Personen</BackLink>
		<h2 class="mt-1 text-2xl font-bold">Person hinzufügen</h2>
	</div>

	<form
		method="POST"
		class="space-y-4 ui-card"
		use:enhance={() =>
			({ update }) =>
				update({ reset: false })}
	>
		<PersonFelder
			farben={data.farben}
			values={form?.values}
			errors={form?.errors}
			idPrefix="neu"
			withGoogleEmail
		/>
		<RoleFields
			role={form?.values?.role ?? 'child'}
			isAdmin={form?.values?.isAdmin ?? false}
			idPrefix="neu"
		/>
		<PinFelder errors={form?.errors} idPrefix="neu" />
		<AdminPinField idPrefix="neu" error={form?.errors?.adminPin} />
		{#if form?.message}
			<p role="alert" class="ui-alert-error">{form.message}</p>
		{/if}
		<button type="submit" class="ui-btn-primary w-full">Anlegen</button>
	</form>
</div>

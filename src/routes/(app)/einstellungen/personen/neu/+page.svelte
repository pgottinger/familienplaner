<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import PersonFelder from '#lib/components/PersonFelder.svelte';
	import PinFelder from '#lib/components/PinFelder.svelte';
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
		<label class="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
			<input
				type="checkbox"
				name="isAdmin"
				checked={form?.values?.isAdmin ?? false}
				class="ui-checkbox"
			/>
			Admin (darf Personen verwalten)
		</label>
		<PinFelder errors={form?.errors} idPrefix="neu" />
		<button type="submit" class="ui-btn-primary w-full">Anlegen</button>
	</form>
</div>

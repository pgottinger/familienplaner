<script lang="ts">
	import { enhance } from '$app/forms';
	import PersonFelder from '#lib/components/PersonFelder.svelte';
	import PinFelder from '#lib/components/PinFelder.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let submitting = $state(false);
</script>

<svelte:head>
	<title>Einrichtung · Familienplaner</title>
</svelte:head>

<main
	class="flex min-h-dvh items-start justify-center pt-[max(2.5rem,env(safe-area-inset-top))] px-safe pb-10 sm:items-center"
>
	<div class="w-full max-w-md ui-card p-6">
		<h1 class="text-2xl font-bold">Familienplaner</h1>
		<p class="mt-1 text-slate-600 dark:text-slate-400">
			Willkommen! Lege zuerst dich selbst an. Du wirst Admin und kannst danach weitere Personen
			hinzufügen.
		</p>

		<form
			method="POST"
			class="mt-6 space-y-4"
			use:enhance={() => {
				submitting = true;
				return async ({ update }) => {
					await update({ reset: false });
					submitting = false;
				};
			}}
		>
			<PersonFelder
				farben={data.farben}
				values={form?.values}
				errors={form?.errors}
				idPrefix="setup"
			/>

			<PinFelder errors={form?.errors} idPrefix="setup" />

			<button type="submit" disabled={submitting} class="ui-btn-primary w-full">
				{submitting ? 'Wird angelegt …' : 'Anlegen und anmelden'}
			</button>
		</form>
	</div>
</main>

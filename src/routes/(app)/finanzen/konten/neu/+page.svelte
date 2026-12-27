<script lang="ts">
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import AccountForm from '#lib/components/finance/AccountForm.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<svelte:head>
	<title>Neues Konto · Finanzen · Familienplaner</title>
</svelte:head>

<div class="max-w-xl space-y-4 lg:max-w-5xl">
	<div>
		<BackLink href={resolve('/(app)/finanzen/konten')}>Konten</BackLink>
		<h2 class="mt-1 text-2xl font-bold">Neues Konto</h2>
	</div>
	<AccountForm
		values={form?.values ?? data.values}
		errors={form?.errors}
		persons={data.persons}
		submitLabel="Anlegen"
	/>
</div>

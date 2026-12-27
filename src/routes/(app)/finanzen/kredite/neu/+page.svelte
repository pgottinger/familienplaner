<script lang="ts">
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import LoanForm from '#lib/components/finance/LoanForm.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<svelte:head>
	<title>Neuer Kredit · Finanzen · Familienplaner</title>
</svelte:head>

<div class="max-w-xl space-y-4 lg:max-w-5xl">
	<div>
		<BackLink href={resolve('/(app)/finanzen/kredite')}>Kredite</BackLink>
		<h2 class="mt-1 text-2xl font-bold">Neuer Kredit</h2>
	</div>
	<LoanForm
		values={form?.values ?? data.values}
		errors={form?.errors}
		accounts={data.accounts}
		submitLabel="Anlegen"
	/>
</div>

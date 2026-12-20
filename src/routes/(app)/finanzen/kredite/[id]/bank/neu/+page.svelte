<script lang="ts">
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import ActualForm from '#lib/components/finance/ActualForm.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<svelte:head>
	<title>Restschuld eintragen · {data.loan.name} · Finanzen · Familienplaner</title>
</svelte:head>

<div class="mx-auto max-w-xl space-y-4">
	<div>
		<BackLink href={resolve('/(app)/finanzen/kredite/[id]/bank', { id: data.loan.id })}>
			Restschuld laut Bank
		</BackLink>
		<h2 class="mt-1 text-2xl font-bold">Restschuld eintragen</h2>
	</div>
	<ActualForm values={form?.values ?? data.values} errors={form?.errors} submitLabel="Anlegen" />
</div>

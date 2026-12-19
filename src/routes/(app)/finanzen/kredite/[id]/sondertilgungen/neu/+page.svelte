<script lang="ts">
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import SpecialForm from '#lib/components/finance/SpecialForm.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<svelte:head>
	<title>Neue Sondertilgung · {data.loan.name} · Finanzen · Familienplaner</title>
</svelte:head>

<div class="mx-auto max-w-xl space-y-4">
	<div>
		<BackLink href={resolve('/(app)/finanzen/kredite/[id]/sondertilgungen', { id: data.loan.id })}>
			Sondertilgungen
		</BackLink>
		<h2 class="mt-1 text-2xl font-bold">Neue Sondertilgung</h2>
	</div>
	<SpecialForm values={form?.values ?? data.values} errors={form?.errors} submitLabel="Anlegen" />
</div>

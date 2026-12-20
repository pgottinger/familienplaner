<script lang="ts">
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import PeriodForm from '#lib/components/finance/PeriodForm.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<svelte:head>
	<title>Neuer Abschnitt · {data.loan.name} · Finanzen · Familienplaner</title>
</svelte:head>

<div class="mx-auto max-w-xl space-y-4">
	<div>
		<BackLink href={resolve('/(app)/finanzen/kredite/[id]/abschnitte', { id: data.loan.id })}>
			Anschlussfinanzierung
		</BackLink>
		<h2 class="mt-1 text-2xl font-bold">Neuer Abschnitt</h2>
	</div>
	<PeriodForm values={form?.values ?? data.values} errors={form?.errors} submitLabel="Anlegen" />
</div>

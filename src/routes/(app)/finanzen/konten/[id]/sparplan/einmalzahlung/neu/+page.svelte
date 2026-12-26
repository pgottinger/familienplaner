<script lang="ts">
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import DepositForm from '#lib/components/finance/DepositForm.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<svelte:head>
	<title>Neue Einmalzahlung · {data.account.name} · Finanzen · Familienplaner</title>
</svelte:head>

<div class="mx-auto max-w-xl space-y-4">
	<div>
		<BackLink href={resolve('/(app)/finanzen/konten/[id]/sparplan', { id: data.account.id })}>
			Sparplan {data.account.name}
		</BackLink>
		<h2 class="mt-1 text-2xl font-bold">Neue Einmalzahlung</h2>
	</div>
	<DepositForm values={form?.values ?? data.values} errors={form?.errors} submitLabel="Anlegen" />
</div>

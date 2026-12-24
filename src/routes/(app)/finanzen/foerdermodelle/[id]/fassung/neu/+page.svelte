<script lang="ts">
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import RuleForm from '#lib/components/finance/RuleForm.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<svelte:head>
	<title>Neue Fassung · {data.model.name} · Finanzen · Familienplaner</title>
</svelte:head>

<div class="mx-auto max-w-xl space-y-4">
	<div>
		<BackLink href={resolve('/(app)/finanzen/foerdermodelle/[id]', { id: data.model.id })}>
			{data.model.name}
		</BackLink>
		<h2 class="mt-1 text-2xl font-bold">Neue Fassung</h2>
	</div>
	<RuleForm values={form?.values ?? data.values} errors={form?.errors} submitLabel="Anlegen" />
</div>

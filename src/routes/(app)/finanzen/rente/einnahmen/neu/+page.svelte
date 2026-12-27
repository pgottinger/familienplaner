<!-- Neue Einnahme in der Rente (Issue #153): Art wählen, dann das passende Formular. -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import RetirementIncomeForm from '#lib/components/finance/RetirementIncomeForm.svelte';
	import { INCOME_KIND_LABELS, INCOME_KINDS } from '#lib/finance/retirement.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	// Nach einem Wechsel der Art zählen die Werte der neuen Auswahl, nicht die alten Eingaben.
	const failed = $derived(form && form.values.kind === data.values.kind ? form : null);
	const values = $derived(failed?.values ?? data.values);
</script>

<svelte:head>
	<title>Neue Einnahme · Rente · Finanzen · Familienplaner</title>
</svelte:head>

<div class="max-w-xl space-y-4">
	<div>
		<BackLink href={resolve('/(app)/finanzen/rente/einnahmen')}>Einnahmen</BackLink>
		<h2 class="mt-1 text-2xl font-bold">Neue Einnahme</h2>
	</div>
	<nav class="flex flex-wrap gap-2" aria-label="Art der Einnahme">
		{#each INCOME_KINDS as k (k)}
			<a
				href="{resolve('/(app)/finanzen/rente/einnahmen/neu')}?art={k}&person={values.personId}"
				aria-current={values.kind === k ? 'true' : undefined}
				class={['ui-chip', values.kind === k ? 'ui-chip-on' : 'ui-chip-off']}
			>
				{INCOME_KIND_LABELS[k]}
			</a>
		{/each}
	</nav>
	{#key values.kind}
		<RetirementIncomeForm
			{values}
			errors={failed?.errors ?? {}}
			persons={data.persons}
			submitLabel="Anlegen"
		/>
	{/key}
</div>

<script lang="ts">
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import RuleForm from '#lib/components/finance/RuleForm.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const modelHref = $derived(resolve('/(app)/finanzen/foerdermodelle/[id]', { id: data.model.id }));
</script>

<svelte:head>
	<title>Fassung ab {data.fromYear} · {data.model.name} · Finanzen · Familienplaner</title>
</svelte:head>

<div class="max-w-xl space-y-4">
	<div>
		<BackLink href={modelHref}>{data.model.name}</BackLink>
		<h2 class="mt-1 text-2xl font-bold">Fassung ab {data.fromYear} bearbeiten</h2>
	</div>
	{#if data.paramsError}
		<p role="alert" class="ui-alert-error">
			Die gespeicherten Werte waren ungültig ({data.paramsError}). Bitte neu eingeben.
		</p>
	{/if}
	{#key data.values.loaded}
		<RuleForm values={form?.values ?? data.values} errors={form?.errors} submitLabel="Speichern" />
	{/key}

	<!-- Ohne use:enhance: Die Seite wechselt zum Modell, dort steht „Rückgängig“. -->
	<form
		method="POST"
		action="{modelHref}?/deleteRule"
		class="space-y-3 border-t border-slate-200 pt-6 dark:border-slate-800"
	>
		<input type="hidden" name="id" value={data.id} />
		<p class="text-sm text-slate-600 dark:text-slate-400">Löscht die Fassung mit ihren Regeln.</p>
		<button type="submit" class="ui-btn-danger w-full">
			<Icon name="trash" class="size-5" /> Fassung löschen
		</button>
	</form>
</div>

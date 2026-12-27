<!-- Betreuung/AG bearbeiten (Issue #66). Löschen geht an die Liste, dort steht „Rückgängig“. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import BlockFields from '../BlockFields.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const values = $derived(form?.values ?? { ...data.block, weekday: String(data.block.weekday) });
	const list = $derived(resolve('/(app)/schule/plan/[planId]/betreuung', { planId: data.planId }));
</script>

<svelte:head>
	<title>{data.block.title} · Betreuung und AGs · Familienplaner</title>
</svelte:head>

<div class="mx-auto max-w-xl space-y-4">
	<div>
		<BackLink href={list}>Betreuung und AGs</BackLink>
		<h2 class="mt-1 text-2xl font-bold">Eintrag bearbeiten</h2>
	</div>

	<form method="POST" use:enhance class="space-y-4 ui-card">
		{#if form?.error}<p role="alert" class="ui-alert-error">{form.error}</p>{/if}
		<BlockFields {values} errors={form?.errors} />
		<button type="submit" class="ui-btn-primary w-full">Speichern</button>
	</form>

	<!-- Ohne use:enhance, damit „Rückgängig“ auf der Liste erscheint (ux-richtlinien.md). -->
	<form
		method="POST"
		action="{list}?/delete"
		class="space-y-3 border-t border-slate-200 pt-6 dark:border-slate-800"
	>
		<input type="hidden" name="id" value={data.block.id} />
		<p class="text-sm text-slate-600 dark:text-slate-400">
			Löscht den Eintrag in jeder Woche dieses Plans.
		</p>
		<button type="submit" class="ui-btn-danger w-full">
			<Icon name="trash" class="size-5" /> Eintrag löschen
		</button>
	</form>
</div>

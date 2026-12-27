<!-- Note bearbeiten (Issue #66). Löschen geht an die Liste, dort steht „Rückgängig“. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import GradeFields from '../GradeFields.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const list = $derived(`${resolve('/(app)/schule/noten')}?kind=${data.child.id}`);
</script>

<svelte:head>
	<title>Note · {data.child.name} · Familienplaner</title>
</svelte:head>

<!-- eslint-disable svelte/no-navigation-without-resolve -- Pfad aus resolve(), nur Query ergänzt -->
<div class="mx-auto max-w-xl space-y-4">
	<div>
		<BackLink href={list}>Noten</BackLink>
		<h2 class="mt-1 text-2xl font-bold">Note bearbeiten</h2>
		<p class="text-sm text-slate-600 dark:text-slate-400">{data.child.name}</p>
	</div>

	<form method="POST" use:enhance class="space-y-3 ui-card">
		{#if form?.error}<p role="alert" class="ui-alert-error">{form.error}</p>{/if}
		<GradeFields
			values={form?.values ?? data.values}
			errors={form?.errors}
			subjects={data.subjects}
		/>
		<button type="submit" class="ui-btn-primary w-full">Speichern</button>
	</form>

	<!-- Ohne use:enhance, damit „Rückgängig“ auf der Liste erscheint (ux-richtlinien.md). -->
	<form
		method="POST"
		action="{resolve('/(app)/schule/noten')}?kind={data.child.id}&/delete"
		class="space-y-3 border-t border-slate-200 pt-6 dark:border-slate-800"
	>
		<input type="hidden" name="id" value={data.id} />
		<p class="text-sm text-slate-600 dark:text-slate-400">Löscht die Note von {data.child.name}.</p>
		<button type="submit" class="ui-btn-danger w-full">
			<Icon name="trash" class="size-5" /> Note löschen
		</button>
	</form>
</div>
<!-- eslint-enable svelte/no-navigation-without-resolve -->

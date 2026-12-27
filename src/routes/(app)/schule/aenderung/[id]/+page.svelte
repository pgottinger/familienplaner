<!--
	Änderung für einen Tag bearbeiten (Issue #66, US-7). Löschen geht an die Tagesansicht,
	dort steht „Rückgängig“.
-->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import ChangeFields from '../ChangeFields.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const values = $derived(form?.values ?? data.values);
	const day = $derived(`${resolve('/(app)/schule')}?kind=${data.child.id}&tag=${data.values.date}`);
</script>

<svelte:head>
	<title>Änderung für {data.child.name} · Schule · Familienplaner</title>
</svelte:head>

<!-- eslint-disable svelte/no-navigation-without-resolve -- Pfade aus resolve(), nur Query ergänzt -->
<div class="mx-auto max-w-xl space-y-4">
	<div>
		<BackLink href={day}>Stundenplan</BackLink>
		<h2 class="mt-1 text-2xl font-bold">Änderung für {data.child.name} bearbeiten</h2>
	</div>

	<form method="POST" use:enhance class="space-y-4 ui-card">
		{#if form?.error}<p role="alert" class="ui-alert-error">{form.error}</p>{/if}
		<ChangeFields {values} errors={form?.errors} children={[]} plans={data.plans} />
		<button type="submit" class="ui-btn-primary w-full">Speichern</button>
	</form>

	<!-- Ohne use:enhance, damit „Rückgängig“ auf der Tagesansicht erscheint (ux-richtlinien.md). -->
	<form
		method="POST"
		action="{day}&/deleteChange"
		class="space-y-3 border-t border-slate-200 pt-6 dark:border-slate-800"
	>
		<input type="hidden" name="id" value={data.id} />
		<p class="text-sm text-slate-600 dark:text-slate-400">
			Löscht die Änderung; an diesem Tag gilt wieder der normale Stundenplan.
		</p>
		<button type="submit" class="ui-btn-danger w-full">
			<Icon name="trash" class="size-5" /> Änderung löschen
		</button>
	</form>
</div>
<!-- eslint-enable svelte/no-navigation-without-resolve -->

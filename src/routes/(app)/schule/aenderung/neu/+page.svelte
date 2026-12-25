<!-- Neue Änderung für einen Tag (Issue #66, US-7): Ausfall, früher Schluss, schulfrei, Hinweis. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import ChangeFields from '../ChangeFields.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const values = $derived(form?.values ?? data.values);
	const back = $derived(
		`${resolve('/(app)/schule')}${data.values.personId ? `?kind=${data.values.personId}&tag=${data.values.date}` : ''}`
	);
</script>

<svelte:head>
	<title>Neue Änderung · Schule · Familienplaner</title>
</svelte:head>

<div class="mx-auto max-w-xl space-y-4">
	<div>
		<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- Pfad aus resolve(), nur Query ergänzt -->
		<BackLink href={back}>Stundenplan</BackLink>
		<h2 class="mt-1 text-2xl font-bold">Neue Änderung</h2>
	</div>

	{#if form?.error}<p role="alert" class="ui-alert-error">{form.error}</p>{/if}
	{#if data.children.length === 0}
		<p class="ui-empty">Noch kein Stundenplan.</p>
	{:else}
		<form method="POST" use:enhance class="space-y-4 ui-card">
			<ChangeFields {values} errors={form?.errors} children={data.children} plans={data.plans} />
			<button type="submit" class="ui-btn-primary w-full">Anlegen</button>
		</form>
	{/if}
</div>

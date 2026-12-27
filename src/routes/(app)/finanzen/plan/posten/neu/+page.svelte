<script lang="ts">
	import { untrack } from 'svelte';
	import { replaceState } from '$app/navigation';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import Toast from '#lib/components/Toast.svelte';
	import BackLink from '#lib/components/BackLink.svelte';
	import ItemForm from '#lib/components/finance/ItemForm.svelte';
	import { planQuery } from '#lib/finance/plan-links.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	// Version und Filter behalten (sonst fiele die Seite auf die geltende Version zurück).
	const query = $derived(planQuery(data.version.id, page.url.searchParams));
	const action = (name: string) =>
		data.predecessor ? `${query}&nachfolger=${data.predecessor.id}&/${name}` : `${query}&/${name}`;

	// Nach „Anlegen und nächster“: Meldung einmal zeigen und `?angelegt=` aus der Adresse
	// nehmen (Review N-3), damit Neuladen oder Teilen sie nicht wiederholt.
	let created = $state<string | null>(null);
	let toastKey = $state(0);
	$effect(() => {
		if (!data.created || !page.url.searchParams.has('angelegt')) return;
		const name = data.created;
		const url = new URL(page.url.href);
		// Nur lesen, wovon der Effekt abhängt; die Änderungen selbst nicht verfolgen.
		untrack(() => {
			created = `„${name}“ angelegt.`;
			toastKey += 1;
			url.searchParams.delete('angelegt');
			// eslint-disable-next-line svelte/no-navigation-without-resolve -- aktuelle Seite, nur Query gekürzt
			void replaceState(url, page.state);
		});
	});
</script>

<svelte:head>
	<title>Neuer Posten · Finanzen · Familienplaner</title>
</svelte:head>

<div class="max-w-xl space-y-4 lg:max-w-5xl">
	<div>
		<BackLink href="{resolve('/(app)/finanzen/plan')}{query}">Plan {data.version.name}</BackLink>
		{#if data.predecessor}
			<h2 class="mt-1 text-2xl font-bold">Nachfolger für „{data.predecessor.name}“</h2>
			<p class="mt-1 text-sm text-slate-600 dark:text-slate-400">
				Ersetzt „{data.predecessor.name}“ in {data.version.name} an derselben Stelle.
			</p>
		{:else}
			<h2 class="mt-1 text-2xl font-bold">Neuer Posten in {data.version.name}</h2>
		{/if}
	</div>
	{#if data.version.locked}
		<p class="ui-alert-warning">
			Diese Version ist gesperrt. Zum Ändern bitte erst unter Versionen entsperren.
		</p>
	{/if}
	<!-- Neu aufbauen nach „Anlegen und nächster“ (frische Vorbelegung, leere Felder). -->
	{#key data}
		<ItemForm
			action={action('create')}
			nextAction={data.predecessor ? undefined : action('next')}
			defaults={data.defaults ?? undefined}
			values={form?.values ?? data.values}
			errors={form?.errors}
			categories={data.categories}
			accounts={data.accounts}
			loans={data.loans}
			disabled={data.version.locked}
			submitLabel="Anlegen"
		/>
	{/key}
</div>

<!-- Bestätigung unten, ohne dass die Seite springt (UX-Richtlinien). -->
<Toast message={created} key={toastKey} />

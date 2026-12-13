<script lang="ts">
	import { resolve } from '$app/paths';
	import { offline, syncNow } from '#lib/shopping/offline.svelte.ts';
	import Icon from './Icon.svelte';

	interface Props {
		/** Anzahl wartender Änderungen (für diese Ansicht). */
		pending: number;
	}

	let { pending }: Props = $props();

	const changes = $derived(pending === 1 ? '1 Änderung wird' : `${pending} Änderungen werden`);

	// Online geht ein Haken in Sekundenbruchteilen raus – dann keine Anzeige (die Liste
	// würde nur springen). Erst wenn es länger als 3 s dauert, „… werden übertragen“.
	let slow = $state(false);
	$effect(() => {
		if (pending > 0 && offline.online) {
			const timer = setTimeout(() => (slow = true), 3000);
			return () => clearTimeout(timer);
		}
		slow = false;
	});
	const showPending = $derived(pending > 0 && slow);

	// „Alles übertragen“ nur, wenn vorher etwas sichtbar gewartet hat (offline oder langsam).
	let announced = $state(false);
	$effect(() => {
		if (!offline.online || offline.authRequired || showPending) announced = true;
		else if (pending === 0 && !offline.flash && !offline.syncing) announced = false;
	});
</script>

<!-- Hinweisleiste zum Offline-Abgleich; leer, wenn alles übertragen ist. -->
<div aria-live="polite" class="space-y-2 empty:hidden">
	{#if offline.authRequired}
		<p class="ui-alert-warning">
			Bitte <a href={resolve('/login')} class="font-semibold underline">neu anmelden</a> –
			{changes} danach übertragen.
		</p>
	{:else if !offline.online}
		<p
			class="flex items-center gap-2 rounded-lg bg-slate-200 px-3 py-2 text-sm font-medium text-slate-800 dark:bg-slate-800 dark:text-slate-200"
		>
			<Icon name="offline" class="size-5 shrink-0" />
			<span class="min-w-0 flex-1">
				{#if pending > 0}
					Offline – {changes} später übertragen
				{:else}
					Offline – letzter bekannter Stand
				{/if}
			</span>
		</p>
	{:else if showPending}
		<p
			class="flex items-center gap-2 rounded-lg bg-teal-50 px-3 py-2 text-sm font-medium text-teal-800 dark:bg-teal-950 dark:text-teal-200"
		>
			<span class="min-w-0 flex-1">
				{offline.syncing ? 'Übertragen …' : `${changes} übertragen`}
			</span>
			{#if !offline.syncing}
				<button type="button" class="font-semibold underline" onclick={() => void syncNow()}>
					Jetzt
				</button>
			{/if}
		</p>
	{:else if offline.flash && announced}
		<p role="status" class="ui-alert-success py-2">{offline.flash}</p>
	{/if}
	{#if offline.problem}
		<p role="alert" class="flex items-start gap-2 ui-alert-warning">
			<span class="min-w-0 flex-1">{offline.problem}</span>
			<button
				type="button"
				class="shrink-0"
				aria-label="Meldung schließen"
				onclick={() => (offline.problem = null)}
			>
				<Icon name="x" class="size-5" />
			</button>
		</p>
	{/if}
</div>

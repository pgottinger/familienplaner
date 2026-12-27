<!--
	Zeitraster eines Plans (Issue #66): je Stunde Beginn und Ende. Ohne JavaScript steht unten
	immer eine leere Zeile zum Ergänzen; „＋ Stunde“ fügt mit JavaScript weitere hinzu und
	schlägt Zeiten nach der letzten Stunde vor. Eine geleerte Zeile fällt beim Speichern weg.
-->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { onMount } from 'svelte';
	import BackLink from '#lib/components/BackLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { LIMITS } from '#lib/school/limits.ts';
	import { fromMinutes, normalizeTime, toMinutes } from '#lib/school/time.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	let mounted = $state(false);
	onMount(() => (mounted = true));

	// Nach einem Fehler die eingegebenen Werte, sonst das gespeicherte Raster. Die Zeilen sind
	// eigener Zustand (＋ Stunde, ✕), der bei neuen Daten neu beginnt.
	const rows = $derived.by(() => {
		const initial = $state((form?.values ?? data.periods).map((r) => ({ ...r })));
		return initial;
	});
	const shown = $derived(mounted ? rows : [...rows, { start: '', end: '' }]);

	function addRow() {
		const last = rows.at(-1);
		const end = last ? normalizeTime(last.end) : null;
		const start = end ? toMinutes(end) + 5 : 7 * 60 + 45;
		rows.push({ start: fromMinutes(start), end: fromMinutes(start + 45) });
	}
</script>

<svelte:head>
	<title>Zeitraster · Plan von {data.child.name} · Familienplaner</title>
</svelte:head>

<div class="mx-auto max-w-xl space-y-4">
	<div>
		<BackLink href={resolve('/(app)/schule/plan/[planId]', { planId: data.planId })}>
			Plan von {data.child.name}
		</BackLink>
		<h2 class="mt-1 text-2xl font-bold">Zeitraster</h2>
	</div>

	{#if form?.error}
		<p role="alert" class="ui-alert-error">{form.error}</p>
	{/if}

	<form
		method="POST"
		use:enhance={() =>
			async ({ update }) =>
				update({ reset: false })}
		class="space-y-4"
	>
		<ol class="ui-list">
			{#each shown as row, i (i)}
				{@const rowError = form?.rows?.[i]}
				<li class="px-2 py-2 sm:px-3">
					<div class="flex items-center gap-1 sm:gap-2">
						<span class="w-6 shrink-0 font-semibold tabular-nums">{i + 1}.</span>
						<label class="sr-only" for="start-{i}">Beginn der {i + 1}. Stunde</label>
						<input
							id="start-{i}"
							name="start"
							type="time"
							class="ui-input mt-0 min-w-0 flex-1 px-2 sm:px-3"
							bind:value={row.start}
							aria-invalid={rowError ? true : undefined}
						/>
						<span aria-hidden="true">–</span>
						<label class="sr-only" for="end-{i}">Ende der {i + 1}. Stunde</label>
						<input
							id="end-{i}"
							name="end"
							type="time"
							class="ui-input mt-0 min-w-0 flex-1 px-2 sm:px-3"
							bind:value={row.end}
							aria-invalid={rowError ? true : undefined}
						/>
						{#if mounted}
							<button
								type="button"
								class="flex size-11 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
								aria-label="{i + 1}. Stunde entfernen"
								onclick={() => rows.splice(i, 1)}
							>
								<Icon name="x" class="size-5" />
							</button>
						{/if}
					</div>
					{#if rowError}<p class="mt-1 pl-7 ui-field-error">{rowError}</p>{/if}
				</li>
			{/each}
		</ol>
		{#if mounted && rows.length < LIMITS.periods}
			<button type="button" class="ui-btn-secondary w-full" onclick={addRow}>
				<Icon name="plus" class="size-5" /> Stunde
			</button>
		{/if}
		<button type="submit" class="ui-btn-primary w-full">Speichern</button>
	</form>
</div>

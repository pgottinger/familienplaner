<!--
	Zutaten der geplanten Gerichte als Vorschlag für die Einkaufsliste: Zeitraum
	wählen, Haken prüfen, mit einem Klick eintragen. Nichts wird ohne Bestätigung
	übernommen. Ohne JavaScript nutzbar.
-->
<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { shortDate, WEEKDAYS_SHORT } from '#lib/calendar/format.ts';
	import { live } from '#lib/live.svelte.ts';
	import { addDays } from '#lib/meals/format.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	live('meals', 'shopping');

	/** Vorauswahl: nicht, was schon auf einer Liste steht oder meist im Vorrat ist (Salz, 1 EL Öl). */
	const preselected = (n: (typeof data.needs)[number]) => !n.onList && !n.pantry;

	// Haken je Zutat (mit JavaScript, für die Anzahl im Knopf).
	// Nach Live-Updates bleiben die Haken erhalten; neue Zutaten und solche, die
	// inzwischen auf einer Liste stehen (oder nicht mehr), bekommen die Vorauswahl.
	let picked = $state<Record<string, boolean>>({});
	let seen: Record<string, string | null> = {};
	$effect.pre(() => {
		const previous = untrack(() => picked);
		const next: Record<string, boolean> = {};
		for (const n of data.needs) {
			const known = n.key in seen && seen[n.key] === n.onList;
			next[n.key] = known ? (previous[n.key] ?? preselected(n)) : preselected(n);
		}
		seen = Object.fromEntries(data.needs.map((n) => [n.key, n.onList]));
		picked = next;
	});
	let mounted = $state(false);
	onMount(() => {
		mounted = true;
	});
	const pickedCount = $derived(Object.values(picked).filter(Boolean).length);

	const weekday = (date: string) => WEEKDAYS_SHORT[new Date(`${date}T12:00:00Z`).getUTCDay()];
	const rangeHref = (days: number) =>
		`${resolve('/(app)/essen/einkauf')}?von=${data.today}&bis=${addDays(data.today, days - 1)}`;
	const usesLabel = (uses: { title: string; date: string }[]) =>
		uses.map((u) => `${u.title} (${weekday(u.date)})`).join(', ');

	let rangeForm: HTMLFormElement | undefined = $state();
	let saving = $state(false);
</script>

<svelte:head>
	<title>Zutaten einkaufen · Familienplaner</title>
</svelte:head>

<!-- eslint-disable svelte/no-navigation-without-resolve -- rangeHref() ist mit resolve() gebaut -->

<!-- Ab lg: links Zeitraum, rechts die Zutaten mit Auswahl. -->
<div
	class="mx-auto max-w-xl space-y-4 lg:grid lg:max-w-6xl lg:grid-cols-[22rem_minmax(0,1fr)] lg:items-start lg:gap-6 lg:space-y-0"
>
	<div class="space-y-4 lg:sticky lg:top-[calc(4.5rem+env(safe-area-inset-top))]">
		<div>
			<BackLink href={resolve('/(app)/essen')}>Essensplan</BackLink>
			<h2 class="mt-1 text-2xl font-bold">Zutaten einkaufen</h2>
			<p class="mt-1 ui-hint">
				Alle Zutaten der geplanten Gerichte, gleiche Artikel zusammengezählt.
			</p>
		</div>

		<form method="GET" bind:this={rangeForm} class="space-y-3 ui-card">
			<div class="grid grid-cols-2 gap-3">
				<div>
					<label for="von" class="ui-label">Von</label>
					<input
						id="von"
						type="date"
						name="von"
						value={data.from}
						required
						onchange={() => rangeForm?.requestSubmit()}
						class="ui-input"
					/>
				</div>
				<div>
					<label for="bis" class="ui-label">Bis</label>
					<input
						id="bis"
						type="date"
						name="bis"
						value={data.to}
						min={data.from}
						required
						onchange={() => rangeForm?.requestSubmit()}
						class="ui-input"
					/>
				</div>
			</div>
			<div class="flex flex-wrap items-center gap-2">
				<a href={rangeHref(7)} class="ui-btn-secondary px-3 py-1.5 text-sm">7 Tage</a>
				<a href={rangeHref(14)} class="ui-btn-secondary px-3 py-1.5 text-sm">14 Tage</a>
				<noscript>
					<button type="submit" class="ui-btn-secondary px-3 py-1.5 text-sm">Anzeigen</button>
				</noscript>
				<span class="ml-auto ui-hint">{shortDate(data.from)} – {shortDate(data.to)}</span>
			</div>
		</form>

		{#if form?.added !== undefined}
			<p role="status" class="ui-alert-success">
				{form.added === 1 ? '1 Zutat' : `${form.added} Zutaten`} auf „{form.listName}“ gesetzt{#if form.duplicates}
					({form.duplicates} {form.duplicates === 1 ? 'stand' : 'standen'} schon drauf){/if}.
				<a href={resolve('/(app)/einkauf/[id]', { id: form.listId })} class="ml-1 ui-link">
					Zur Liste
				</a>
			</p>
		{/if}
	</div>

	<div>
		{#if data.needs.length === 0}
			<div
				class="space-y-2 rounded-2xl border border-dashed border-slate-300 p-6 text-center dark:border-slate-700"
			>
				<p class="font-medium">Keine Zutaten im Zeitraum</p>
				<p class="ui-hint">
					Es sind keine Rezepte mit Zutaten geplant.
					<a href={resolve('/(app)/essen')} class="ui-link">Zum Essensplan</a>
				</p>
			</div>
		{:else}
			<form
				method="POST"
				action="?/add"
				class="space-y-4"
				use:enhance={() => {
					saving = true;
					return async ({ update }) => {
						await update({ reset: false });
						saving = false;
					};
				}}
			>
				<input type="hidden" name="from" value={data.from} />
				<input type="hidden" name="to" value={data.to} />

				<ul
					class="divide-y divide-slate-200 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900"
				>
					{#each data.needs as n (n.key)}
						<li>
							<label
								class="flex min-h-14 cursor-pointer items-start gap-3 px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800"
							>
								{#if mounted}
									<input
										type="checkbox"
										name="pick"
										value={n.key}
										bind:checked={picked[n.key]}
										class="mt-0.5 ui-checkbox"
									/>
								{:else}
									<input
										type="checkbox"
										name="pick"
										value={n.key}
										checked={preselected(n)}
										class="mt-0.5 ui-checkbox"
									/>
								{/if}
								<span class="min-w-0 flex-1">
									<span class="flex items-baseline gap-2">
										<span class="font-medium">{n.name}</span>
										{#if n.quantity}
											<span class="text-sm text-slate-600 tabular-nums dark:text-slate-300">
												{n.quantity}
											</span>
										{/if}
									</span>
									<span class="block text-xs text-slate-500 dark:text-slate-400">
										{usesLabel(n.uses)}
									</span>
									{#if n.onList}
										<span class="block text-xs font-medium text-amber-700 dark:text-amber-400">
											steht schon auf „{n.onList}“
										</span>
									{:else if n.pantry}
										<span class="block text-xs text-slate-500 dark:text-slate-400">
											meist im Vorrat
										</span>
									{/if}
								</span>
							</label>
						</li>
					{/each}
				</ul>

				<div class="space-y-3 ui-card">
					<div>
						<label for="listId" class="ui-label">Einkaufsliste</label>
						<select id="listId" name="listId" class="ui-input">
							{#each data.lists as l (l.id)}
								<option value={l.id} selected={l.id === (form?.listId ?? data.defaultListId)}>
									{l.name}
								</option>
							{/each}
						</select>
					</div>
					{#if form?.addError}<p role="alert" class="ui-field-error">{form.addError}</p>{/if}
					<button
						type="submit"
						class="ui-btn-primary w-full"
						disabled={saving || (mounted && pickedCount === 0)}
					>
						<Icon name="cart" class="size-5" />
						{#if mounted}
							{pickedCount === 1 ? '1 Zutat' : `${pickedCount} Zutaten`} auf die Liste
						{:else}
							Auf die Einkaufsliste
						{/if}
					</button>
				</div>
			</form>
		{/if}
	</div>
</div>

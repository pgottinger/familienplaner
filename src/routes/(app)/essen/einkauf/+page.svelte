<!--
	Zutaten der geplanten Gerichte als Vorschlag für die Einkaufslisten: Zeitraum
	wählen, Haken und Geschäft je Zutat prüfen, mit einem Klick eintragen – jede
	Zutat auf ihre Liste. Nichts wird ohne Bestätigung übernommen. Ohne JavaScript nutzbar.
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

	type Need = (typeof data.needs)[number];

	/** Vorauswahl: nicht, was schon auf einer Liste steht oder meist im Vorrat ist (Salz, 1 EL Öl). */
	const preselected = (n: Need) => !n.onList && !n.pantry;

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
	const pickedCount = $derived(data.needs.filter((n) => !n.openItem && picked[n.key]).length);

	// Ziel-Liste je Zutat. Eigene Änderungen bleiben bei Live-Updates erhalten.
	let chosen = $state<Record<string, string>>({});
	$effect.pre(() => {
		const previous = untrack(() => chosen);
		chosen = Object.fromEntries(data.needs.map((n) => [n.key, previous[n.key] ?? n.listId]));
	});
	const listOf = (n: Need) => chosen[n.key] ?? n.listId;
	/** Noch auf keiner Liste – nur diese stehen zur Auswahl. */
	const open = $derived(data.needs.filter((n) => !n.openItem));
	/** Schon offen auf einer Liste – lassen sich noch verschieben. */
	const listed = $derived(data.needs.filter((n) => n.openItem));
	/** Geschäft noch unbekannt und nicht umgestellt: eigene Gruppe am Ende. */
	const isUnknown = (n: Need) => !n.known && listOf(n) === n.listId;
	const defaultListName = $derived(data.lists.find((l) => l.id === data.defaultListId)?.name ?? '');
	/** Zutaten nach Ziel-Liste gruppiert (Reihenfolge der Listen), Unbekannte zuletzt. */
	const groups = $derived(
		[
			...data.lists.map((list) => ({
				key: list.id,
				title: list.name,
				hint: '',
				needs: open.filter((n) => !isUnknown(n) && listOf(n) === list.id)
			})),
			{
				key: 'neu',
				title: 'Geschäft noch unbekannt',
				hint: `Kommen auf „${defaultListName}“, wenn du nichts anderes wählst.`,
				needs: open.filter(isUnknown)
			}
		].filter((g) => g.needs.length > 0)
	);
	/** „Aldi 9 · Rewe 2“ – was der Knopf einträgt. */
	const summary = $derived(
		data.lists
			.map((list) => ({
				name: list.name,
				count: open.filter((n) => picked[n.key] && listOf(n) === list.id).length
			}))
			.filter((x) => x.count > 0)
			.map((x) => `${x.name} ${x.count}`)
			.join(' · ')
	);

	const weekday = (date: string) => WEEKDAYS_SHORT[new Date(`${date}T12:00:00Z`).getUTCDay()];
	const rangeHref = (days: number) =>
		`${resolve('/(app)/essen/einkauf')}?von=${data.today}&bis=${addDays(data.today, days - 1)}`;
	const usesLabel = (uses: { title: string; date: string }[]) =>
		uses.map((u) => `${u.title} (${weekday(u.date)})`).join(', ');

	// Zeitraum in den Form-Actions mitführen (ohne JavaScript bleibt er so erhalten).
	const rangeQuery = $derived(`von=${data.from}&bis=${data.to}`);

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

		{#if form?.results}
			<div role="status" class="ui-alert-success">
				<p>Eingetragen:</p>
				<ul class="mt-1 space-y-0.5">
					{#each form.results as r (r.listId)}
						<li>
							<a href={resolve('/(app)/einkauf/[id]', { id: r.listId })} class="ui-link">
								{r.listName}
							</a>: {r.added === 1 ? '1 Zutat' : `${r.added} Zutaten`}{#if r.duplicates}
								({r.duplicates} {r.duplicates === 1 ? 'stand' : 'standen'} schon drauf){/if}
						</li>
					{/each}
				</ul>
			</div>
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
			<div class="space-y-6">
				{#if open.length === 0}
					<p class="ui-alert-success">Alle Zutaten stehen schon auf einer Einkaufsliste.</p>
				{:else}
					<form
						method="POST"
						action="?{rangeQuery}&/add"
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

						<input type="hidden" name="defaultListId" value={data.defaultListId} />

						{#each groups as group (group.key)}
							<section class="space-y-2" aria-labelledby="gruppe-{group.key}">
								<h3
									id="gruppe-{group.key}"
									class="px-1 text-sm font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400"
								>
									{group.title} ({group.needs.length})
								</h3>
								{#if group.hint}<p class="px-1 ui-hint">{group.hint}</p>{/if}
								<ul
									class="divide-y divide-slate-200 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900"
								>
									{#each group.needs as n (n.key)}
										<li class="flex min-h-14 items-start gap-2 py-3 pr-3 pl-4">
											<label class="flex min-w-0 flex-1 cursor-pointer items-start gap-3">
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
													<span class="flex flex-wrap items-baseline gap-x-2">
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
													{#if n.pantry}
														<span class="block text-xs text-slate-500 dark:text-slate-400">
															meist im Vorrat
														</span>
													{/if}
												</span>
											</label>
											<select
												name="list:{n.key}"
												aria-label="Einkaufsliste für {n.name}"
												onchange={(e) => (chosen[n.key] = e.currentTarget.value)}
												class="w-28 shrink-0 rounded-lg border-slate-300 bg-white py-1.5 pr-7 pl-2 text-sm text-slate-700 shadow-sm focus:border-teal-600 focus:ring-teal-600 sm:w-36 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
											>
												{#each data.lists as l (l.id)}
													<option value={l.id} selected={l.id === listOf(n)}>{l.name}</option>
												{/each}
											</select>
										</li>
									{/each}
								</ul>
							</section>
						{/each}

						<div class="space-y-3 ui-card">
							<p class="ui-hint">
								Jede Zutat kommt auf die Liste, die rechts daneben gewählt ist. Die App merkt sich
								das Geschäft für das nächste Mal.
							</p>
							{#if form?.addError}<p role="alert" class="ui-field-error">{form.addError}</p>{/if}
							<button
								type="submit"
								class="ui-btn-primary w-full"
								disabled={saving || (mounted && pickedCount === 0)}
							>
								<Icon name="cart" class="size-5" />
								{#if mounted}
									{pickedCount === 1 ? '1 Zutat' : `${pickedCount} Zutaten`} eintragen
								{:else}
									Auf die Einkaufslisten
								{/if}
							</button>
							{#if mounted && summary}
								<p class="text-center text-sm text-slate-600 dark:text-slate-300">{summary}</p>
							{/if}
						</div>
					</form>
				{/if}

				{#if listed.length > 0}
					<section class="space-y-2" aria-labelledby="gruppe-eingetragen">
						<h3
							id="gruppe-eingetragen"
							class="px-1 text-sm font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400"
						>
							Schon auf den Listen ({listed.length})
						</h3>
						<p class="px-1 ui-hint">Andere Liste wählen, um den Eintrag dorthin zu verschieben.</p>
						{#if form?.moveError}<p role="alert" class="ui-field-error">{form.moveError}</p>{/if}
						<ul
							class="divide-y divide-slate-200 overflow-hidden rounded-2xl border border-slate-200 bg-slate-100/60 dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900/50"
						>
							{#each listed as n (n.key)}
								{@const item = n.openItem!}
								<li class="flex min-h-14 items-start gap-2 py-3 pr-3 pl-4">
									<Icon
										name="check"
										class="mt-0.5 size-5 shrink-0 text-teal-700 dark:text-teal-300"
										strokeWidth={2.5}
									/>
									<span class="min-w-0 flex-1">
										<span class="flex flex-wrap items-baseline gap-x-2">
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
									</span>
									<form
										method="POST"
										action="?{rangeQuery}&/move"
										class="flex shrink-0 flex-col items-end gap-1"
										use:enhance={() =>
											({ update }) =>
												update({ reset: false })}
									>
										<input type="hidden" name="itemId" value={item.itemId} />
										<input type="hidden" name="fromListId" value={item.listId} />
										<select
											name="toListId"
											aria-label="{n.name} verschieben auf"
											onchange={(e) => e.currentTarget.form?.requestSubmit()}
											class="w-28 rounded-lg border-slate-300 bg-white py-1.5 pr-7 pl-2 text-sm text-slate-700 shadow-sm focus:border-teal-600 focus:ring-teal-600 sm:w-36 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
										>
											{#each data.lists as l (l.id)}
												<option value={l.id} selected={l.id === item.listId}>{l.name}</option>
											{/each}
										</select>
										<noscript>
											<button type="submit" class="text-sm ui-link">Verschieben</button>
										</noscript>
									</form>
								</li>
							{/each}
						</ul>
					</section>
				{/if}
			</div>
		{/if}
	</div>
</div>

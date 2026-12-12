<!--
	Rezeptverwaltung: Suche (Titel, Zutaten, Tags) und Tag-Filter. Ohne JavaScript
	über ?q= und ?tag=; mit JavaScript filtert die Liste schon beim Tippen.
-->
<script lang="ts">
	import { SvelteURLSearchParams } from 'svelte/reactivity';
	import { replaceState } from '$app/navigation';
	import { resolve } from '$app/paths';
	import EssenTabs from '#lib/components/EssenTabs.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { shortDate } from '#lib/calendar/format.ts';
	import { live } from '#lib/live.svelte.ts';
	import { filterRecipes } from '#lib/meals/search.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	live('meals');

	// svelte-ignore state_referenced_locally
	let q = $state(data.q);
	const shown = $derived(filterRecipes(data.recipes, q, data.selectedTags));

	/** Link mit geändertem Tag-Filter; die Suche bleibt erhalten. */
	function tagHref(tag: string): string {
		const tags = data.selectedTags.includes(tag)
			? data.selectedTags.filter((t) => t !== tag)
			: [...data.selectedTags, tag];
		const params = new SvelteURLSearchParams();
		if (q) params.set('q', q);
		for (const t of tags) params.append('tag', t);
		const query = params.toString();
		return resolve('/(app)/essen/rezepte') + (query ? `?${query}` : '');
	}

	// Suchbegriff in der Adresse mitführen (für Zurück und Tag-Links), ohne neu zu laden.
	let timer: ReturnType<typeof setTimeout> | undefined;
	function oninput() {
		clearTimeout(timer);
		timer = setTimeout(() => {
			const url = new URL(location.href);
			if (q) url.searchParams.set('q', q);
			else url.searchParams.delete('q');
			// eslint-disable-next-line svelte/no-navigation-without-resolve -- gleiche Seite, nur Parameter
			void replaceState(url, {});
		}, 300);
	}

	const lastCooked = (date: string | null) =>
		date
			? `zuletzt ${shortDate(date, date.slice(0, 4) !== data.today.slice(0, 4))}`
			: 'noch nie gekocht';
</script>

<svelte:head>
	<title>Rezepte · Familienplaner</title>
</svelte:head>

<!-- eslint-disable svelte/no-navigation-without-resolve -- Links aus tagHref(), bereits mit resolve() gebaut -->

<div class="mx-auto max-w-xl space-y-4 lg:max-w-none">
	<div class="lg:max-w-md"><EssenTabs active="rezepte" /></div>

	<div class="flex items-center justify-between gap-3">
		<h2 class="text-2xl font-bold">Rezepte</h2>
		<a href={resolve('/(app)/essen/rezepte/neu')} class="ui-btn-primary py-2 text-sm">
			<Icon name="plus" class="size-5" />
			Neues Rezept
		</a>
	</div>

	<form method="GET" role="search" class="flex gap-2 lg:max-w-xl">
		{#each data.selectedTags as t (t)}<input type="hidden" name="tag" value={t} />{/each}
		<label for="recipe-search" class="sr-only">Rezepte durchsuchen</label>
		<div class="relative min-w-0 flex-1">
			<Icon
				name="search"
				class="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-slate-400"
			/>
			<input
				id="recipe-search"
				type="search"
				name="q"
				bind:value={q}
				{oninput}
				placeholder="Titel, Zutat oder Tag"
				autocomplete="off"
				enterkeyhint="search"
				class="ui-input mt-0 pl-10"
			/>
		</div>
		<noscript><button type="submit" class="ui-btn-secondary">Suchen</button></noscript>
	</form>

	{#if data.tags.length > 0}
		<div class="flex flex-wrap gap-1.5" aria-label="Nach Tag filtern">
			{#each data.tags as t (t)}
				{@const on = data.selectedTags.includes(t)}
				<a
					href={tagHref(t)}
					aria-current={on ? 'true' : undefined}
					data-sveltekit-noscroll
					data-sveltekit-keepfocus
					class={[
						'inline-flex min-h-9 items-center gap-1 rounded-full border px-3 text-sm',
						on
							? 'border-teal-700 bg-teal-700 font-medium text-white dark:border-teal-500 dark:bg-teal-600'
							: 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
					]}
				>
					{#if on}<Icon name="check" class="size-4" strokeWidth={2.5} />{/if}
					{t}
				</a>
			{/each}
		</div>
	{/if}

	{#if data.recipes.length === 0}
		<div
			class="space-y-2 rounded-2xl border border-dashed border-slate-300 p-6 text-center dark:border-slate-700"
		>
			<Icon name="meal" class="mx-auto size-10 text-teal-700 dark:text-teal-300" />
			<p class="font-medium">Noch keine Rezepte</p>
			<p class="ui-hint">
				Lege eure Lieblingsgerichte mit Zutaten an – dann lässt sich der Essensplan füllen und die
				Einkaufsliste mit einem Klick schreiben.
			</p>
		</div>
	{:else if shown.length === 0}
		<p
			class="rounded-2xl border border-dashed border-slate-300 p-6 text-center ui-hint dark:border-slate-700"
		>
			Kein Rezept passt zur Suche.
		</p>
	{:else}
		<p class="px-1 ui-hint">
			{shown.length === data.recipes.length
				? `${shown.length} ${shown.length === 1 ? 'Rezept' : 'Rezepte'}`
				: `${shown.length} von ${data.recipes.length} Rezepten`}
		</p>
		<!--
			Am Handy eine Liste, ab lg Karten in Spalten. CSS-Spalten statt Grid, damit die
			alphabetische Reihenfolge von oben nach unten läuft (Issue #15).
		-->
		<ul
			class="divide-y divide-slate-200 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm lg:columns-2 lg:gap-3 lg:divide-y-0 lg:overflow-visible lg:rounded-none lg:border-0 lg:bg-transparent lg:shadow-none 2xl:columns-3 dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900 lg:dark:bg-transparent"
		>
			{#each shown as r (r.id)}
				<li
					class="lg:mb-3 lg:break-inside-avoid lg:overflow-hidden lg:rounded-2xl lg:border lg:border-slate-200 lg:bg-white lg:shadow-sm lg:dark:border-slate-800 lg:dark:bg-slate-900"
				>
					<a
						href={resolve('/(app)/essen/rezepte/[id]', { id: r.id })}
						class="flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800"
					>
						<span class="min-w-0 flex-1">
							<span class="block truncate font-medium">{r.title}</span>
							<span class="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 ui-hint">
								{#if r.ratingCounts.gern > 0}
									<span class="inline-flex items-center gap-0.5 text-green-700 dark:text-green-400">
										<Icon name="thumbUp" class="size-3.5" label="gern wieder" />{r.ratingCounts
											.gern}
									</span>
								{/if}
								{#if r.ratingCounts.nicht > 0}
									<span class="inline-flex items-center gap-0.5 text-red-700 dark:text-red-400">
										<Icon name="thumbDown" class="size-3.5" label="nicht wieder" />{r.ratingCounts
											.nicht}
									</span>
								{/if}
								<span>{lastCooked(r.lastCooked)}</span>
							</span>
							{#if r.tags.length > 0}
								<span class="mt-1 flex flex-wrap gap-1">
									{#each r.tags as t (t)}
										<span
											class="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300"
										>
											{t}
										</span>
									{/each}
								</span>
							{/if}
						</span>
						<Icon name="chevronRight" class="size-5 shrink-0 text-slate-400" />
					</a>
				</li>
			{/each}
		</ul>
	{/if}
</div>

<!--
	Ein Tag im Essensplan: Rezept suchen und wählen, Freitext eintragen,
	würfeln, auf einen anderen Tag verschieben oder leeren. Ohne JavaScript nutzbar.
-->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { shortDate } from '#lib/calendar/format.ts';
	import { live } from '#lib/live.svelte.ts';
	import { planDayLabel } from '#lib/meals/format.ts';
	import { filterRecipes } from '#lib/meals/search.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	live('meals');

	// svelte-ignore state_referenced_locally
	let q = $state(data.q);
	const shown = $derived(filterRecipes(data.recipes, q));
	const label = $derived(planDayLabel(data.date, data.today));
	const planHref = $derived(`${resolve('/(app)/essen')}#tag-${data.date}`);
	const textSuggestions = ['Reste', 'Essen gehen', 'Pizza bestellen', 'Bei Oma', 'Brotzeit'];
	const sectionTitle = 'text-lg font-semibold';
</script>

<svelte:head>
	<title>Essen am {shortDate(data.date)} · Familienplaner</title>
</svelte:head>

<!-- eslint-disable svelte/no-navigation-without-resolve -- planHref ist mit resolve() gebaut -->

<!-- Am Handy eine Spalte; ab lg links Geplant, Verschieben und Freitext, rechts die Rezeptauswahl. -->
<div
	class="mx-auto flex max-w-xl flex-col gap-4 lg:grid lg:max-w-6xl lg:grid-cols-2 lg:items-start lg:gap-6"
>
	<div class="order-1 lg:col-span-2 lg:row-start-1">
		<BackLink href={planHref}>Essensplan</BackLink>
		<h2 class="mt-1 text-2xl font-bold">{label}</h2>
	</div>

	<div class="contents lg:col-start-1 lg:row-start-2 lg:flex lg:flex-col lg:gap-4">
		<section class="order-2 space-y-3 ui-card" aria-label="Geplant">
			{#if data.entry}
				<p class="text-sm text-slate-500 dark:text-slate-400">Geplant:</p>
				{#if data.entry.recipeId}
					<a
						href={resolve('/(app)/essen/rezepte/[id]', { id: data.entry.recipeId })}
						class="block text-xl ui-link font-semibold"
					>
						{data.entry.title}
					</a>
				{:else}
					<p class="text-xl font-semibold italic">{data.entry.title}</p>
				{/if}
			{:else}
				<p class="text-slate-500 dark:text-slate-400">Für diesen Tag ist noch nichts geplant.</p>
			{/if}
			<div class="flex flex-wrap gap-2">
				<form method="POST" action="?/random" use:enhance>
					<button type="submit" class="ui-btn-secondary py-2 text-sm">
						<Icon name="dice" class="size-5" />
						Würfeln
					</button>
				</form>
				{#if data.entry}
					<!-- Leeren über den Plan: Dort erscheint „Rückgängig“ (bewusst ohne use:enhance). -->
					<form method="POST" action="{resolve('/(app)/essen')}?/clear#tag-{data.date}">
						<input type="hidden" name="date" value={data.date} />
						<button type="submit" class="ui-btn-danger py-2 text-sm">
							<Icon name="trash" class="size-5" />
							Leeren
						</button>
					</form>
				{/if}
			</div>
			{#if form?.randomError}<p class="ui-field-error">{form.randomError}</p>{/if}
		</section>

		{#if data.entry}
			<form method="POST" action="?/move" class="order-3 space-y-2 ui-card">
				<label for="move-to" class={sectionTitle}>Verschieben auf</label>
				<div class="flex gap-2">
					<select id="move-to" name="to" class="ui-input mt-0 min-w-0 flex-1">
						{#each data.days.filter((d) => d.date !== data.date) as d (d.date)}
							<option value={d.date}>
								{planDayLabel(d.date, data.today)}{d.title ? ` (${d.title})` : ''}
							</option>
						{/each}
					</select>
					<button type="submit" class="ui-btn-secondary shrink-0">Verschieben</button>
				</div>
				<p class="ui-hint">Die Tage dazwischen rücken um einen Tag nach.</p>
				{#if form?.moveError}<p class="ui-field-error">{form.moveError}</p>{/if}
			</form>
		{/if}

		<form method="POST" action="?/setText" class="order-5 space-y-2 ui-card">
			<label for="plan-text" class={sectionTitle}>Ohne Rezept</label>
			<p class="ui-hint">Zum Beispiel „Reste“ oder „Essen gehen“ – ohne Zutaten.</p>
			<div class="flex gap-2">
				<input
					id="plan-text"
					name="text"
					list="plan-text-list"
					value={form?.text ?? (data.entry?.isText ? data.entry.title : '')}
					required
					maxlength="60"
					autocomplete="off"
					class="ui-input mt-0 min-w-0 flex-1"
				/>
				<button type="submit" class="ui-btn-secondary shrink-0">Eintragen</button>
			</div>
			<datalist id="plan-text-list">
				{#each textSuggestions as s (s)}<option value={s}></option>{/each}
			</datalist>
			{#if form?.textError}<p class="ui-field-error">{form.textError}</p>{/if}
		</form>
	</div>

	<section class="order-4 space-y-3 lg:col-start-2 lg:row-start-2" aria-labelledby="pick-heading">
		<h3 id="pick-heading" class="px-1 {sectionTitle}">Rezept wählen</h3>
		<form method="GET" role="search" class="flex gap-2">
			<label for="pick-search" class="sr-only">Rezepte durchsuchen</label>
			<div class="relative min-w-0 flex-1">
				<Icon
					name="search"
					class="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-slate-400"
				/>
				<input
					id="pick-search"
					type="search"
					name="q"
					bind:value={q}
					placeholder="Titel, Zutat oder Tag"
					autocomplete="off"
					enterkeyhint="search"
					class="ui-input mt-0 pl-10"
				/>
			</div>
			<noscript><button type="submit" class="ui-btn-secondary">Suchen</button></noscript>
		</form>

		{#if data.recipes.length === 0}
			<p class="px-1 ui-hint">
				Noch keine Rezepte. <a href={resolve('/(app)/essen/rezepte/neu')} class="ui-link">
					Rezept anlegen
				</a>
			</p>
		{:else if shown.length === 0}
			<p class="px-1 ui-hint">Kein Rezept passt zur Suche.</p>
		{:else}
			<ul
				class="max-h-[28rem] divide-y divide-slate-200 overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-sm dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900"
			>
				{#each shown as r (r.id)}
					{@const current = data.entry?.recipeId === r.id}
					<li>
						<form method="POST" action="?/setRecipe">
							<input type="hidden" name="recipeId" value={r.id} />
							<button
								type="submit"
								disabled={current}
								class="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left hover:bg-slate-50 disabled:opacity-60 dark:hover:bg-slate-800"
							>
								<span class="min-w-0 flex-1">
									<span class="block truncate font-medium">{r.title}</span>
									<span class="block truncate text-xs text-slate-500 dark:text-slate-400">
										{[
											r.lastCooked ? `zuletzt ${shortDate(r.lastCooked)}` : 'noch nie gekocht',
											...r.tags
										].join(' · ')}
									</span>
								</span>
								{#if current}
									<Icon name="check" class="size-5 shrink-0 text-teal-700 dark:text-teal-300" />
								{:else}
									<span class="shrink-0 text-sm font-medium text-teal-700 dark:text-teal-300">
										Wählen
									</span>
								{/if}
							</button>
						</form>
					</li>
				{/each}
			</ul>
		{/if}
	</section>
</div>

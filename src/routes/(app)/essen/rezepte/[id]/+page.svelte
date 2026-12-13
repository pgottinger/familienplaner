<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import Avatar from '#lib/components/Avatar.svelte';
	import BackLink from '#lib/components/BackLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Toast from '#lib/components/Toast.svelte';
	import RatingButtons from '#lib/components/RatingButtons.svelte';
	import { relativeDay, shortDate } from '#lib/calendar/format.ts';
	import { live } from '#lib/live.svelte.ts';
	import { planDayLabel } from '#lib/meals/format.ts';
	import { formatQuantity } from '#lib/meals/ingredients.ts';
	import { RATING_LABELS } from '#lib/meals/ratings.ts';
	import { splitSteps } from '#lib/meals/steps.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	live('meals');

	const r = $derived(data.recipe);
	const steps = $derived(splitSteps(r.instructions));
	const host = $derived.by(() => {
		if (!r.sourceUrl) return null;
		try {
			return new URL(r.sourceUrl).hostname.replace(/^www\./, '');
		} catch {
			return r.sourceUrl;
		}
	});
	const notice = $derived(
		page.url.searchParams.has('angelegt')
			? 'Rezept angelegt.'
			: page.url.searchParams.has('gespeichert')
				? 'Gespeichert.'
				: null
	);
	// Standard für „Auf den Plan“: erster freier Tag.
	const firstFree = $derived(data.days.find((d) => !d.title)?.date ?? data.days[0]?.date);
	const ratingTone = {
		gern: 'text-green-700 dark:text-green-400',
		geht: 'text-slate-600 dark:text-slate-300',
		nicht: 'text-red-700 dark:text-red-400'
	} as const;
	const sectionTitle = 'text-lg font-semibold';
</script>

<svelte:head>
	<title>{r.title} · Familienplaner</title>
</svelte:head>

<!-- eslint-disable svelte/no-navigation-without-resolve -- Tag-Links mit resolve() plus Parameter; Quelle ist ein externer Link -->

<!--
	Am Handy eine Spalte (Kopf, Planen, Bewertung, Zutaten, Zubereitung). Ab lg zwei Spalten:
	links Zutaten, Planen und Bewertung, rechts die Zubereitung.
-->
<div
	class="mx-auto flex max-w-xl flex-col gap-5 lg:grid lg:max-w-6xl lg:grid-cols-[22rem_minmax(0,1fr)] lg:items-start lg:gap-6"
>
	<div class="order-1 space-y-5 lg:col-span-2 lg:row-start-1">
		<div>
			<BackLink href={resolve('/(app)/essen/rezepte')}>Rezepte</BackLink>
			<div class="mt-1 flex items-start justify-between gap-3">
				<h2 class="min-w-0 text-2xl font-bold break-words">{r.title}</h2>
				<a
					href={resolve('/(app)/essen/rezepte/[id]/bearbeiten', { id: r.id })}
					class="ui-btn-secondary shrink-0 px-3 py-2 text-sm"
				>
					<Icon name="pencil" class="size-4" />
					Bearbeiten
				</a>
			</div>
			{#if r.tags.length > 0 || host}
				<div class="mt-2 flex flex-wrap items-center gap-1.5">
					{#each r.tags as t (t)}
						<a
							href="{resolve('/(app)/essen/rezepte')}?tag={encodeURIComponent(t)}"
							class="rounded-full bg-teal-50 px-2.5 py-1 text-sm font-medium text-teal-800 hover:bg-teal-100 dark:bg-teal-950 dark:text-teal-200 dark:hover:bg-teal-900"
						>
							{t}
						</a>
					{/each}
					{#if host && r.sourceUrl}
						<a
							href={r.sourceUrl}
							target="_blank"
							rel="noopener noreferrer"
							class="inline-flex items-center gap-1 px-1 text-sm ui-link"
						>
							<Icon name="externalLink" class="size-4" />
							{host}
						</a>
					{/if}
				</div>
			{/if}
		</div>
	</div>

	<div class="contents lg:col-start-1 lg:row-start-2 lg:flex lg:flex-col lg:gap-5">
		<!-- Auf den Plan setzen -->
		<form method="POST" action="?/plan" class="order-2 space-y-2 ui-card">
			<label for="plan-date" class={sectionTitle}>Auf den Plan</label>
			{#if data.upcoming.length > 0}
				<p class="ui-hint">
					Geplant: {data.upcoming.map((d) => relativeDay(d, data.today)).join(', ')}
				</p>
			{:else if data.lastCooked}
				<p class="ui-hint">Zuletzt gekocht: {shortDate(data.lastCooked)}</p>
			{/if}
			<div class="flex gap-2">
				<select id="plan-date" name="date" class="ui-input mt-0 min-w-0 flex-1">
					{#each data.days as d (d.date)}
						<option value={d.date} selected={d.date === firstFree}>
							{planDayLabel(d.date, data.today)}{d.title ? ` – statt ${d.title}` : ''}
						</option>
					{/each}
				</select>
				<button type="submit" class="ui-btn-primary shrink-0">Planen</button>
			</div>
			{#if form?.planError}<p class="ui-field-error">{form.planError}</p>{/if}
		</form>

		<section class="order-3 space-y-3 ui-card" aria-labelledby="rating-heading">
			<h3 id="rating-heading" class={sectionTitle}>Wie fandest du es?</h3>
			<RatingButtons action="?/rate" current={data.myRating} recipeId={r.id} />
			{#if data.others.length > 0}
				<ul class="space-y-1.5">
					{#each data.others as o (o.personId)}
						<li class="flex items-center gap-2 text-sm">
							<Avatar person={o} size="sm" />
							<span class="min-w-0 flex-1 truncate">{o.name}</span>
							<span class={['font-medium', ratingTone[o.rating]]}>{RATING_LABELS[o.rating]}</span>
						</li>
					{/each}
				</ul>
			{/if}
		</section>

		<section class="order-4 space-y-2 ui-card lg:order-first" aria-labelledby="ingredients-heading">
			<h3 id="ingredients-heading" class={sectionTitle}>Zutaten</h3>
			{#if r.ingredients.length > 0}
				<table class="w-full">
					<tbody>
						{#each r.ingredients as i (i.id)}
							<tr class="border-t border-slate-100 first:border-0 dark:border-slate-800">
								<td
									class="w-24 py-2 pr-3 text-right align-top whitespace-nowrap text-slate-600 tabular-nums dark:text-slate-300"
								>
									{formatQuantity(i.amount, i.unit)}
								</td>
								<td class="py-2 align-top">
									<span class="font-medium">{i.name}</span>{#if i.note}<span
											class="text-slate-500 dark:text-slate-400"
										>
											, {i.note}
										</span>{/if}
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			{:else}
				<p class="ui-hint">Noch keine Zutaten eingetragen.</p>
			{/if}
		</section>
	</div>

	<section
		class="order-5 space-y-2 ui-card lg:col-start-2 lg:row-start-2"
		aria-labelledby="steps-heading"
	>
		<h3 id="steps-heading" class={sectionTitle}>Zubereitung</h3>
		{#if steps.length > 1}
			<ol class="space-y-3">
				{#each steps as step, n (n)}
					<li class="flex gap-3">
						<span
							class="flex size-7 shrink-0 items-center justify-center rounded-full bg-teal-50 text-sm font-semibold text-teal-800 dark:bg-teal-950 dark:text-teal-200"
						>
							{n + 1}
						</span>
						<p class="min-w-0 flex-1 pt-0.5 leading-relaxed whitespace-pre-line">{step}</p>
					</li>
				{/each}
			</ol>
		{:else if steps.length === 1}
			<p class="leading-relaxed whitespace-pre-line">{steps[0]}</p>
		{:else}
			<p class="ui-hint">
				Keine Zubereitung eingetragen{#if r.sourceUrl}&nbsp;– siehe Link oben{/if}.
			</p>
		{/if}
	</section>
</div>

<Toast message={notice} />

<!--
	Essensplan: heute und die nächsten 13 Tage, eine Mahlzeit pro Tag.
	Ohne JavaScript: Würfel- und Füll-Knöpfe sind Formulare, Ändern und Verschieben
	auf der Tagesseite. Mit JavaScript lassen sich Gerichte am Griff auf einen
	anderen Tag ziehen (Maus und Finger); belegte Tage tauschen.
-->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import EssenTabs from '#lib/components/EssenTabs.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import RatingButtons from '#lib/components/RatingButtons.svelte';
	import { dayMonth, WEEKDAYS_SHORT } from '#lib/calendar/format.ts';
	import { isoWeek, weekdayMon } from '#lib/calendar/month-view.ts';
	import { live } from '#lib/live.svelte.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	live('meals');

	type Day = (typeof data.days)[number];

	// --- Verschieben (Ziehen und Ablegen) ------------------------------------

	/** Verschiebung, die gerade gespeichert wird – schon vorab anzeigen. */
	let pending = $state<{ from: string; to: string } | null>(null);
	function withPending(list: Day[]): Day[] {
		if (!pending) return list;
		const { from, to } = pending;
		const a = list.find((d) => d.date === from);
		const b = list.find((d) => d.date === to);
		if (!a || !b) return list;
		return list.map((d) =>
			d.date === from ? { ...b, date: from } : d.date === to ? { ...a, date: to } : d
		);
	}
	const days = $derived(withPending(data.days));
	const weekDays = $derived(withPending(data.weekDays));

	let drag = $state<{
		from: string;
		title: string;
		x: number;
		y: number;
		startX: number;
		startY: number;
		over: string | null;
	} | null>(null);
	let moveForm: HTMLFormElement | undefined = $state();
	let moveFrom = $state('');
	let moveTo = $state('');
	let scrollFrame = 0;

	function dateAt(x: number, y: number): string | null {
		const el = document.elementFromPoint(x, y);
		return el instanceof HTMLElement
			? (el.closest<HTMLElement>('[data-date]')?.dataset.date ?? null)
			: null;
	}

	function startDrag(event: PointerEvent, day: Day) {
		if (event.button !== 0 || !day.title) return;
		event.preventDefault();
		(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
		drag = {
			from: day.date,
			title: day.title,
			x: event.clientX,
			y: event.clientY,
			startX: event.clientX,
			startY: event.clientY,
			over: day.date
		};
		navigator.vibrate?.(10);
		autoScroll();
	}

	// Am oberen/unteren Rand automatisch scrollen, damit alle 14 Tage erreichbar sind.
	function autoScroll() {
		cancelAnimationFrame(scrollFrame);
		scrollFrame = requestAnimationFrame(() => {
			if (!drag) return;
			const edge = 90;
			const bottom = window.innerHeight - (window.innerWidth < 768 ? 150 : edge);
			const dy = drag.y < edge ? -12 : drag.y > bottom ? 12 : 0;
			if (dy) {
				window.scrollBy(0, dy);
				drag.over = dateAt(drag.x, drag.y);
			}
			autoScroll();
		});
	}

	function moveDrag(event: PointerEvent) {
		if (!drag) return;
		drag.x = event.clientX;
		drag.y = event.clientY;
		drag.over = dateAt(event.clientX, event.clientY);
	}

	function endDrag(event: PointerEvent, cancelled = false) {
		if (!drag) return;
		cancelAnimationFrame(scrollFrame);
		const { from, over, startX, startY } = drag;
		const moved = Math.hypot(event.clientX - startX, event.clientY - startY) > 6;
		drag = null;
		if (cancelled) return;
		// Nur angetippt: Tag bearbeiten (dort gibt es auch „Verschieben auf …“).
		if (!moved) {
			void goto(dayHref(from));
			return;
		}
		if (!over || over === from) return;
		moveFrom = from;
		moveTo = over;
		pending = { from, to: over };
		// Erst nach dem Aktualisieren der versteckten Felder abschicken.
		queueMicrotask(() => moveForm?.requestSubmit());
	}

	// --- Anzeige -------------------------------------------------------------

	const dayHref = (date: string) => resolve('/(app)/essen/tag/[date]', { date });
	const recipeHref = (id: string) => resolve('/(app)/essen/rezepte/[id]', { id });

	/** Abschnittsüberschrift vor dem ersten Tag und vor jedem Montag. */
	function weekHeading(day: Day, index: number): string | null {
		if (index > 0 && weekdayMon(day.date) !== 0) return null;
		const week = isoWeek(day.date);
		const thisWeek = isoWeek(data.today);
		if (week === thisWeek) return 'Diese Woche';
		if (index > 0 && days[index - 1] && isoWeek(days[index - 1].date) === thisWeek) {
			return 'Nächste Woche';
		}
		return `KW ${week}`;
	}

	const weekday = (date: string) => WEEKDAYS_SHORT[new Date(`${date}T12:00:00Z`).getUTCDay()];
	const isWeekend = (date: string) => weekdayMon(date) >= 5;

	const freeCount = $derived(days.filter((d) => !d.title).length);
	// Gewählte Tags des Zufallsfilters (ohne JavaScript aus der letzten Antwort).
	// svelte-ignore state_referenced_locally
	let chosenTags = $state<string[]>(form && 'tags' in form && form.tags ? [...form.tags] : []);
	const randomMessage = $derived(form && 'randomMessage' in form ? form.randomMessage : null);
	const moveError = $derived(form && 'moveError' in form ? form.moveError : null);
	let filling = $state(false);
</script>

<svelte:head>
	<title>Essensplan · Familienplaner</title>
</svelte:head>

{#snippet dayActions(day: Day)}
	{#if day.title}
		<form method="POST" action="?/clear" class="contents" use:enhance>
			<input type="hidden" name="date" value={day.date} />
			<button
				type="submit"
				aria-label="„{day.title}“ vom {weekday(day.date)}, {dayMonth(day.date)} entfernen"
				title="Vom Plan entfernen"
				class="flex size-10 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-700 dark:text-slate-400 dark:hover:bg-red-950 dark:hover:text-red-400"
			>
				<Icon name="x" class="size-5" />
			</button>
		</form>
	{/if}
	<button
		type="submit"
		form="random-form"
		formaction="?/random"
		name="date"
		value={day.date}
		disabled={data.recipeCount === 0}
		aria-label="Zufälliges Gericht für {weekday(day.date)}, {dayMonth(day.date)}"
		title="Zufälliges Gericht"
		class="flex size-10 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-teal-700 disabled:opacity-30 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-teal-300"
	>
		<Icon name="dice" class="size-5" />
	</button>
	{#if day.title}
		<!-- Griff zum Ziehen; ohne JavaScript führt er zur Tagesseite (Verschieben dort). -->
		<a
			href={dayHref(day.date)}
			onpointerdown={(e) => startDrag(e, day)}
			onclick={(e) => e.preventDefault()}
			onkeydown={(e) => {
				if (e.key === 'Enter' || e.key === ' ') {
					e.preventDefault();
					void goto(dayHref(day.date));
				}
			}}
			draggable="false"
			aria-label="„{day.title}“ verschieben"
			title="Ziehen zum Verschieben"
			class="flex size-10 shrink-0 cursor-grab touch-none items-center justify-center rounded-lg text-slate-400 select-none hover:bg-slate-100 active:cursor-grabbing dark:hover:bg-slate-800"
		>
			<Icon name="grip" class="size-5" strokeWidth={3} />
		</a>
	{/if}
{/snippet}

<svelte:window
	onpointermove={moveDrag}
	onpointerup={(e: PointerEvent) => endDrag(e)}
	onpointercancel={(e: PointerEvent) => endDrag(e, true)}
/>

<div class="mx-auto max-w-xl space-y-4 lg:max-w-none">
	<div class="lg:max-w-md"><EssenTabs active="plan" /></div>

	<div class="flex items-center justify-between gap-3">
		<h2 class="text-2xl font-bold">Essensplan</h2>
		<a href={resolve('/(app)/essen/einkauf')} class="ui-btn-primary py-2 text-sm">
			<Icon name="cart" class="size-5" />
			Zutaten einkaufen
		</a>
	</div>

	{#if moveError}<p role="alert" class="ui-alert-error">{moveError}</p>{/if}

	<div class="space-y-4 lg:grid lg:grid-cols-2 lg:items-start lg:gap-4 lg:space-y-0">
		{#if data.yesterday}
			<section class="space-y-3 ui-card" aria-labelledby="yesterday-heading">
				<h3 id="yesterday-heading" class="font-semibold">
					Wie war gestern
					<a href={recipeHref(data.yesterday.recipeId)} class="ui-link">
						„{data.yesterday.title}“
					</a>?
				</h3>
				<RatingButtons action="?/rate" current={null} recipeId={data.yesterday.recipeId} compact />
			</section>
		{/if}

		<!-- Zufallsauswahl: Filter und „Freie Tage füllen“; die Würfel an den Tagen nutzen dasselbe Formular. -->
		<form
			id="random-form"
			method="POST"
			action="?/fill"
			class="space-y-2 ui-card p-3"
			use:enhance={() => {
				filling = true;
				return async ({ update }) => {
					await update({ reset: false });
					filling = false;
				};
			}}
		>
			{#if data.recipeCount === 0}
				<p class="flex items-center gap-2 ui-hint">
					<Icon name="dice" class="size-5 shrink-0" />
					<span>
						Zuerst <a href={resolve('/(app)/essen/rezepte/neu')} class="ui-link">Rezepte anlegen</a> –
						dann füllt der Zufall den Plan.
					</span>
				</p>
			{:else}
				<button type="submit" class="ui-btn-secondary w-full" disabled={filling || freeCount === 0}>
					<Icon name="dice" class="size-5" />
					{freeCount === 0 ? 'Alle Tage verplant' : `Freie Tage zufällig füllen (${freeCount})`}
				</button>
				{#if randomMessage}<p role="status" class="px-1 ui-hint">{randomMessage}</p>{/if}
				<details class="group" open={chosenTags.length > 0}>
					<summary
						class="flex min-h-9 cursor-pointer list-none items-center gap-1 px-1 text-sm font-medium text-slate-600 dark:text-slate-300 [&::-webkit-details-marker]:hidden"
					>
						<Icon name="chevronDown" class="size-4 transition-transform group-open:rotate-180" />
						Zufall eingrenzen{chosenTags.length ? `: ${chosenTags.join(' + ')}` : ''}
					</summary>
					<div class="space-y-2 px-1 pt-1 pb-1">
						{#if data.tags.length > 0}
							<fieldset>
								<legend class="mb-1.5 ui-hint">Nur Rezepte mit allen gewählten Tags:</legend>
								<div class="flex flex-wrap gap-1.5">
									{#each data.tags as t (t)}
										<label class="cursor-pointer">
											<input
												type="checkbox"
												name="tag"
												value={t}
												bind:group={chosenTags}
												class="peer sr-only"
											/>
											<span
												class="inline-flex min-h-9 items-center rounded-full border border-slate-300 bg-white px-3 text-sm text-slate-700 peer-checked:border-teal-700 peer-checked:bg-teal-700 peer-checked:font-medium peer-checked:text-white peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-teal-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:peer-checked:border-teal-500 dark:peer-checked:bg-teal-600"
											>
												{t}
											</span>
										</label>
									{/each}
								</div>
							</fieldset>
						{/if}
						<p class="ui-hint">
							Gerichte mit „nicht wieder“ und solche aus den letzten 14 Tagen kommen nicht dran. Der
							Würfel <Icon name="dice" class="inline size-4" /> an einem Tag wählt nur für diesen Tag.
						</p>
					</div>
				</details>
			{/if}
		</form>
	</div>

	<!-- Versteckt: speichert eine Verschiebung per Ziehen und Ablegen. -->
	<form
		bind:this={moveForm}
		method="POST"
		action="?/move"
		class="hidden"
		use:enhance={() =>
			async ({ update }) => {
				await update();
				pending = null;
			}}
	>
		<input type="hidden" name="from" value={moveFrom} />
		<input type="hidden" name="to" value={moveTo} />
	</form>

	<ol class="space-y-1.5 xl:hidden" aria-label="Essensplan der nächsten 14 Tage">
		{#each days as day, i (day.date)}
			{@const heading = weekHeading(day, i)}
			{@const today = day.date === data.today}
			{@const over = drag && drag.over === day.date && drag.from !== day.date}
			{@const dragging = drag?.from === day.date}
			{#if heading}
				<li
					class="px-1 pt-3 text-sm font-semibold tracking-wide text-slate-500 uppercase first:pt-0 dark:text-slate-400"
					aria-hidden="true"
				>
					{heading}
				</li>
			{/if}
			<li
				id="tag-{day.date}"
				data-date={day.date}
				class={[
					'flex min-h-16 scroll-mt-20 items-stretch overflow-hidden rounded-2xl border bg-white shadow-sm transition-colors dark:bg-slate-900',
					over
						? 'border-teal-600 ring-2 ring-teal-600 dark:border-teal-400 dark:ring-teal-400'
						: today
							? 'border-teal-600/60 dark:border-teal-500/60'
							: 'border-slate-200 dark:border-slate-800',
					dragging && 'opacity-40'
				]}
			>
				<a
					href={dayHref(day.date)}
					aria-label="{weekday(day.date)}, {dayMonth(day.date)} bearbeiten"
					class={[
						'flex w-14 shrink-0 flex-col items-center justify-center',
						today
							? 'bg-teal-700 text-white dark:bg-teal-600'
							: isWeekend(day.date)
								? 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200'
								: 'bg-slate-50 text-slate-700 dark:bg-slate-800/50 dark:text-slate-200'
					]}
				>
					<span class="text-lg leading-tight font-bold">{weekday(day.date)}</span>
					<span class={['text-xs', today ? 'text-teal-50' : 'text-slate-500 dark:text-slate-400']}>
						{today ? 'heute' : dayMonth(day.date)}
					</span>
				</a>

				<div class="flex min-w-0 flex-1 items-center gap-0.5 py-2 pr-1 pl-3">
					<div class="min-w-0 flex-1">
						{#if day.recipeId}
							<a
								href={recipeHref(day.recipeId)}
								class="line-clamp-2 leading-snug font-medium break-words hyphens-auto hover:underline"
							>
								{day.title}
							</a>
							{#if day.tags.length > 0}
								<span class="block truncate text-xs text-slate-500 dark:text-slate-400">
									{day.tags.join(' · ')}
								</span>
							{/if}
						{:else if day.title}
							<a
								href={dayHref(day.date)}
								class="line-clamp-2 leading-snug font-medium break-words hyphens-auto italic hover:underline"
							>
								{day.title}
							</a>
						{:else}
							<a
								href={dayHref(day.date)}
								class="flex min-h-11 items-center gap-1 text-slate-500 hover:text-teal-700 dark:text-slate-400 dark:hover:text-teal-300"
							>
								<Icon name="plus" class="size-4" />
								Gericht wählen
							</a>
						{/if}
					</div>

					{@render dayActions(day)}
				</div>
			</li>
		{/each}
	</ol>

	<!-- Ab xl: Wochenraster Mo–So; vergangene Tage der Woche blass und ohne Aktionen. -->
	<div class="hidden xl:block" role="grid" aria-label="Essensplan als Wochenraster">
		<div class="grid grid-cols-7 gap-2 pb-2" role="row">
			{#each ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'] as name (name)}
				<div
					role="columnheader"
					class="px-2 text-sm font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400"
				>
					{name}
				</div>
			{/each}
		</div>
		<div class="grid grid-cols-7 gap-2" role="rowgroup">
			{#each weekDays as day (day.date)}
				{@const today = day.date === data.today}
				{@const past = day.date < data.today}
				{@const over = drag && drag.over === day.date && drag.from !== day.date}
				{@const dragging = drag?.from === day.date}
				<div
					role="gridcell"
					data-date={past ? undefined : day.date}
					class={[
						'flex min-h-40 min-w-0 flex-col rounded-2xl border shadow-sm transition-colors',
						past
							? 'border-slate-200 bg-slate-100/60 opacity-60 dark:border-slate-800 dark:bg-slate-900/40'
							: isWeekend(day.date)
								? 'bg-slate-50 dark:bg-slate-900'
								: 'bg-white dark:bg-slate-900',
						over
							? 'border-teal-600 ring-2 ring-teal-600 dark:border-teal-400 dark:ring-teal-400'
							: today
								? 'border-teal-600 dark:border-teal-500'
								: !past && 'border-slate-200 dark:border-slate-800',
						dragging && 'opacity-40'
					]}
				>
					<a
						href={dayHref(day.date)}
						class="flex items-baseline gap-2 px-3 pt-2 text-sm hover:underline"
						aria-label="{weekday(day.date)}, {dayMonth(day.date)} bearbeiten"
					>
						<span
							class={[
								'font-semibold tabular-nums',
								today
									? 'rounded-full bg-teal-700 px-2 text-white dark:bg-teal-600'
									: 'text-slate-700 dark:text-slate-300'
							]}
						>
							{dayMonth(day.date)}
						</span>
						{#if today}<span class="font-medium text-teal-700 dark:text-teal-300">heute</span>{/if}
					</a>
					<div class="min-w-0 flex-1 px-3 py-2">
						{#if day.recipeId}
							<a
								href={recipeHref(day.recipeId)}
								class="line-clamp-3 leading-snug font-medium break-words hyphens-auto hover:underline"
							>
								{day.title}
							</a>
							{#if day.tags.length > 0}
								<span class="mt-1 block truncate text-xs text-slate-500 dark:text-slate-400">
									{day.tags.join(' · ')}
								</span>
							{/if}
						{:else if day.title}
							<a
								href={dayHref(day.date)}
								class="line-clamp-3 leading-snug font-medium break-words hyphens-auto italic hover:underline"
							>
								{day.title}
							</a>
						{:else if !past}
							<a
								href={dayHref(day.date)}
								class="flex items-center gap-1 text-sm text-slate-500 hover:text-teal-700 dark:text-slate-400 dark:hover:text-teal-300"
							>
								<Icon name="plus" class="size-4" />
								wählen
							</a>
						{/if}
					</div>
					{#if !past}
						<div class="flex items-center justify-end gap-0.5 px-1 pb-1">
							{@render dayActions(day)}
						</div>
					{/if}
				</div>
			{/each}
		</div>
	</div>
	<p class="px-1 ui-hint">
		Gerichte am Griff <Icon name="grip" class="inline size-4" strokeWidth={3} /> auf einen anderen Tag
		ziehen; steht dort schon etwas, tauschen die beiden Tage.
	</p>
</div>

{#if drag && Math.hypot(drag.x - drag.startX, drag.y - drag.startY) > 6}
	<!-- Links neben dem Zeiger (der Griff sitzt rechts), damit der Finger den Namen nicht verdeckt. -->
	<div
		class="pointer-events-none fixed z-50 max-w-[min(16rem,calc(100vw-5rem))] -translate-x-full -translate-y-1/2 truncate rounded-xl border border-teal-600 bg-white px-4 py-2 font-medium shadow-lg dark:border-teal-400 dark:bg-slate-900"
		style:left="{drag.x - 16}px"
		style:top="{drag.y}px"
	>
		{drag.title}
	</div>
{/if}

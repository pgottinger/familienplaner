<!--
	Familienkalender: Plan (Tage × Personen), Monat (Wochenraster) oder Liste.
	Termine kommen aus dem Google-Familienkalender; angelegt und bearbeitet wird dort.
	Zustand steckt komplett in der URL (?monat, ?ansicht, ?termin), damit alles
	auch ohne JavaScript funktioniert.
-->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { live } from '#lib/live.svelte.ts';
	import Attachments from '#lib/components/Attachments.svelte';
	import CalendarEventDetails from '#lib/components/CalendarEventDetails.svelte';
	import CalendarGrid from '#lib/components/CalendarGrid.svelte';
	import CalendarList from '#lib/components/CalendarList.svelte';
	import CalendarMonth from '#lib/components/CalendarMonth.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Toast from '#lib/components/Toast.svelte';
	import { formatTimestamp, monthLabel } from '#lib/calendar/format.ts';
	import { buildPlanner, shiftMonth } from '#lib/calendar/grid.ts';
	import {
		actionSuffix,
		calendarNotice,
		calendarQuery,
		editEventQuery,
		newEventQuery,
		type CalendarQuery
	} from '#lib/calendar/links.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	live('calendar', 'meals');

	const currentMonth = $derived(data.today.slice(0, 7));
	const planner = $derived(
		buildPlanner(
			data.month,
			data.today,
			data.persons.map((p) => p.id),
			data.events
		)
	);

	const base = resolve('/(app)/kalender');
	const linkState = $derived({ month: data.month, currentMonth, view: data.view });
	function href(q: CalendarQuery, hash = ''): string {
		return base + calendarQuery(linkState, q) + hash;
	}
	const eventHref = (id: string) => href({ termin: id });
	const mealHref = (date: string) => resolve('/(app)/essen/tag/[date]', { date });

	/** „Neuer Termin“, optional mit Tag und Person; die Ansicht kommt mit zurück. */
	const newHref = (date?: string, personId?: string | null) =>
		resolve('/(app)/kalender/neu') + newEventQuery(data.view, date, personId);
	// „Neuer Termin“ in der Listenansicht: im aktuellen Monat heute, sonst der Monatserste.
	const newEventHref = $derived(
		newHref(data.month === currentMonth ? undefined : `${data.month}-01`)
	);
	const notice = $derived(calendarNotice(page.url.searchParams));

	/** Bearbeiten (Einzeltermin oder ganze Serie) und Löschen; die Ansicht kommt mit zurück. */
	const editHref = (id: string, series: boolean, remove = false) =>
		resolve('/(app)/kalender/termin/[id]/bearbeiten', { id }) +
		editEventQuery(data.view, series, remove);
	const editLink = (id: string, series: boolean) => editHref(id, series);
	const deleteHref = (id: string) => editHref(id, false, true);
	// Tagesübersicht: Listenansicht des Monats mit Sprung zum Tag.
	const dayHref = (date: string) =>
		href({ monat: date.slice(0, 7), ansicht: 'liste' }, `#tag-${date}`);

	// „Jetzt abgleichen“: Monat und Ansicht bleiben erhalten (auch ohne JavaScript).
	const refreshAction = $derived('?/refresh' + actionSuffix(calendarQuery(linkState)));
	let refreshing = $state(false);

	const selectedId = $derived(page.url.searchParams.get('termin'));
	const selected = $derived(
		selectedId ? (data.events.find((e) => e.id === selectedId) ?? null) : null
	);

	// Fotos des geöffneten Termins (Issue #67): Actions und Vollbild behalten Monat, Ansicht
	// und Termin in der URL (auch ohne JavaScript).
	const attachmentQuery = (termin: string) => actionSuffix(calendarQuery(linkState, { termin }));
	const attachmentViewer = (termin: string) => (anhang: string | null) =>
		href({ termin, anhang: anhang ?? undefined });

	// Bedienelemente auf dem Monatsbild: halbtransparent, damit das Bild durchscheint.
	const onImage =
		'inline-flex h-9 items-center justify-center rounded-lg bg-white/85 sm:h-10 text-slate-800 shadow-sm backdrop-blur hover:bg-white dark:bg-slate-900/75 dark:text-slate-100 dark:hover:bg-slate-900';
	const segment =
		'flex min-h-8 min-w-9 items-center justify-center gap-1.5 rounded-md px-2 text-sm font-medium sm:min-h-9 sm:min-w-10 sm:px-2.5';
	const segmentActive = 'bg-teal-700 text-white';
	const segmentIdle =
		'text-slate-700 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white';
</script>

<svelte:head>
	<title>Kalender · {monthLabel(data.month)} · Familienplaner</title>
</svelte:head>

<!-- eslint-disable svelte/no-navigation-without-resolve -- Links aus href(), bereits mit resolve() gebaut -->

{#if !data.status.configured}
	<div class="mx-auto max-w-xl">
		<div class="space-y-3 ui-card text-center">
			<Icon name="calendar" class="mx-auto size-10 text-teal-700 dark:text-teal-300" />
			<h2 class="text-lg font-semibold">Kalender ist noch nicht eingerichtet</h2>
			<p class="text-sm text-slate-600 dark:text-slate-400">
				Hier erscheinen die Termine aus dem Google-Familienkalender – ein Monatsplan mit einer
				Spalte pro Person.
				{#if data.person?.isAdmin}
					Zum Einrichten unter <a href={resolve('/(app)/einstellungen/kalender')} class="ui-link">
						Einstellungen → Google Kalender
					</a> Kalender-ID und Schlüssel des Dienstkontos eintragen.
				{:else}
					Einrichten kann ihn ein Admin unter Einstellungen → Google Kalender.
				{/if}
			</p>
		</div>
	</div>
{:else}
	<!--
		Der Kopf bleibt beim Scrollen unter der App-Kopfzeile stehen. `--calendar-banner`: Höhe des
		Monatsbilds; `--calendar-head`: samt Rand, für alles, was darunter stehen bleibt oder
		angesprungen wird (Personen-Kopfzeile, heutiger Tag).
	-->
	<div
		class="pb-16 [--calendar-banner:7rem] [--calendar-head:calc(var(--calendar-banner)+1rem)] sm:[--calendar-banner:9rem] md:pb-12 md:[--calendar-banner:11rem] short:[--calendar-banner:6rem]"
	>
		<!-- Monatsbild mit Monatsnavigation und Ansicht (feste Höhe, kein Layout-Sprung) -->
		<div
			class="sticky top-(--app-header) z-[16] -mx-1 -mt-2 bg-slate-50 px-1 py-2 dark:bg-slate-950"
		>
			<div
				class="relative h-(--calendar-banner) overflow-hidden rounded-2xl bg-slate-200 shadow-sm dark:bg-slate-800"
			>
				<img
					src={data.image}
					alt=""
					aria-hidden="true"
					class="absolute inset-0 size-full object-cover object-[50%_60%] md:object-[50%_66%] dark:brightness-[.72] dark:saturate-[.85]"
				/>
				<div
					class="absolute inset-0 bg-gradient-to-t from-slate-950/55 via-transparent to-transparent"
				></div>

				<!-- Steuerung oben, Titel und „Neuer Termin“ unten in den Ecken – die Bildmitte bleibt frei -->
				<div
					class="absolute inset-0 grid grid-cols-[minmax(0,1fr)_auto] content-between gap-x-2 p-2"
				>
					<div class="flex items-center gap-1 sm:gap-1.5">
						<a
							href={href({ monat: shiftMonth(data.month, -1) })}
							class="{onImage} w-9 sm:w-10"
							data-sveltekit-reset="false"
						>
							<Icon name="chevronLeft" class="size-5" label="Vorheriger Monat" />
						</a>
						<a
							href={href({ monat: shiftMonth(data.month, 1) })}
							class="{onImage} w-9 sm:w-10"
							data-sveltekit-reset="false"
						>
							<Icon name="chevronRight" class="size-5" label="Nächster Monat" />
						</a>
						{#if data.month !== currentMonth}
							<a
								href={href({ monat: currentMonth }, '#heute')}
								class="{onImage} px-2.5 text-sm font-semibold sm:px-3"
							>
								Heute
							</a>
						{/if}
						<form
							method="POST"
							action={refreshAction}
							use:enhance={() => {
								refreshing = true;
								return async ({ update }) => {
									await update({ reset: false });
									refreshing = false;
								};
							}}
						>
							<button
								type="submit"
								class="{onImage} w-9 disabled:opacity-70 sm:w-10"
								disabled={refreshing}
								title="Jetzt mit Google Kalender abgleichen"
							>
								<Icon
									name="refresh"
									class={['size-5', refreshing && 'animate-spin'].filter(Boolean).join(' ')}
									label="Jetzt mit Google Kalender abgleichen"
								/>
							</button>
						</form>
					</div>
					<div class="{onImage} p-0.5" role="group" aria-label="Ansicht">
						<a
							href={href({ ansicht: 'raster' })}
							data-sveltekit-reset="false"
							aria-current={data.view === 'raster' ? 'page' : undefined}
							class={[segment, data.view === 'raster' ? segmentActive : segmentIdle]}
						>
							<Icon name="grid" class="size-4" />
							<span class="max-sm:sr-only">Plan</span>
						</a>
						<a
							href={href({ ansicht: 'monat' })}
							data-sveltekit-reset="false"
							aria-current={data.view === 'monat' ? 'page' : undefined}
							class={[segment, data.view === 'monat' ? segmentActive : segmentIdle]}
						>
							<Icon name="calendar" class="size-4" />
							<span class="max-sm:sr-only">Monat</span>
						</a>
						<a
							href={href({ ansicht: 'liste' })}
							data-sveltekit-reset="false"
							aria-current={data.view === 'liste' ? 'page' : undefined}
							class={[segment, data.view === 'liste' ? segmentActive : segmentIdle]}
						>
							<Icon name="list" class="size-4" />
							<span class="max-sm:sr-only">Liste</span>
						</a>
					</div>
					<h2
						class="min-w-0 self-end truncate pl-1 text-2xl font-bold text-white [text-shadow:0_1px_6px_rgb(0_0_0/0.5)] sm:pl-2 sm:text-3xl short:text-xl"
					>
						{monthLabel(data.month)}
					</h2>
					{#if data.view === 'liste'}
						<!-- Raster und Monat legen per Tipp auf Tag/Zeit an; die Liste braucht dafür einen Knopf. -->
						<a
							href={newEventHref}
							class="{onImage} relative w-9 gap-1.5 self-end justify-self-end text-sm font-semibold before:absolute before:-inset-1 sm:w-auto sm:px-3 short:w-10 short:px-0"
							title="Neuer Termin"
						>
							<Icon name="plus" class="size-5" />
							<span class="max-sm:sr-only short:sr-only">Neuer Termin</span>
						</a>
					{/if}
				</div>
			</div>
		</div>

		<div class="mt-1 space-y-3">
			{#if data.status.lastError}
				<p role="status" class="ui-alert-warning">
					Abgleich mit Google Kalender fehlgeschlagen: {data.status.lastError}
					{#if data.status.lastSyncAt}
						Angezeigt wird der Stand vom {formatTimestamp(data.status.lastSyncAt)} Uhr.
					{:else}
						Es gab noch keinen erfolgreichen Abgleich.
					{/if}
				</p>
			{/if}

			{#if data.view === 'liste'}
				<CalendarList
					days={planner.days}
					events={data.events}
					persons={data.persons}
					today={data.today}
					{eventHref}
				/>
			{:else if data.view === 'monat'}
				<CalendarMonth
					month={data.month}
					today={data.today}
					events={data.events}
					persons={data.persons}
					{eventHref}
					{dayHref}
					{newHref}
				/>
			{:else}
				<CalendarGrid
					{planner}
					persons={data.persons}
					{eventHref}
					{newHref}
					meals={data.meals}
					{mealHref}
				/>
			{/if}

			{#if data.status.lastSyncAt && !data.status.lastError}
				<p class="ui-hint">Zuletzt abgeglichen: {formatTimestamp(data.status.lastSyncAt)} Uhr.</p>
			{/if}
		</div>
	</div>

	{#if selected}
		<CalendarEventDetails
			event={selected}
			persons={data.persons}
			closeHref={href({ termin: undefined })}
			editHref={editLink}
			{deleteHref}
		>
			{#snippet attachments()}
				{#if data.attachments?.eventId === selected.id}
					<Attachments
						variant="strip"
						attachments={data.attachments.items}
						fields={{ eventId: selected.id }}
						actionQuery={attachmentQuery(selected.id)}
						viewerHref={attachmentViewer(selected.id)}
						max={data.attachments.max}
						pendingDeletion=""
					/>
				{/if}
			{/snippet}
		</CalendarEventDetails>
	{/if}
{/if}
<!-- eslint-enable svelte/no-navigation-without-resolve -->

<Toast message={notice} />

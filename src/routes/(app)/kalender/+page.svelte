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

	type Query = { monat?: string; ansicht?: string; termin?: string; anhang?: string };
	function href(q: Query, hash = ''): string {
		const params: string[] = [];
		const monat = q.monat ?? data.month;
		if (monat !== currentMonth) params.push(`monat=${monat}`);
		const ansicht = q.ansicht ?? data.view;
		if (ansicht !== 'raster') params.push(`ansicht=${ansicht}`);
		if (q.termin) params.push(`termin=${encodeURIComponent(q.termin)}`);
		if (q.anhang) params.push(`anhang=${encodeURIComponent(q.anhang)}`);
		const query = params.join('&');
		return resolve('/(app)/kalender') + (query ? `?${query}` : '') + hash;
	}
	const eventHref = (id: string) => href({ termin: id });
	const mealHref = (date: string) => resolve('/(app)/essen/tag/[date]', { date });

	/** „Neuer Termin“, optional mit Tag und Person; die Ansicht kommt mit zurück. */
	function newHref(date?: string, personId?: string | null): string {
		const params: string[] = [];
		if (date) params.push(`datum=${date}`);
		if (personId) params.push(`person=${encodeURIComponent(personId)}`);
		if (data.view !== 'raster') params.push(`ansicht=${data.view}`);
		return resolve('/(app)/kalender/neu') + (params.length ? `?${params.join('&')}` : '');
	}
	// „Neuer Termin“ in der Listenansicht: im aktuellen Monat heute, sonst der Monatserste.
	const newEventHref = $derived(
		newHref(data.month === currentMonth ? undefined : `${data.month}-01`)
	);
	const notice = $derived(
		page.url.searchParams.has('angelegt')
			? 'Termin angelegt.'
			: page.url.searchParams.has('geaendert')
				? 'Termin geändert.'
				: page.url.searchParams.has('geloescht')
					? 'Termin gelöscht.'
					: null
	);

	/** Bearbeiten (Einzeltermin oder ganze Serie) und Löschen; die Ansicht kommt mit zurück. */
	function editHref(id: string, series: boolean, remove = false): string {
		const params: string[] = [];
		if (series) params.push('serie=1');
		if (data.view !== 'raster') params.push(`ansicht=${data.view}`);
		if (remove) params.push('loeschen=1');
		return (
			resolve('/(app)/kalender/termin/[id]/bearbeiten', { id }) +
			(params.length ? `?${params.join('&')}` : '')
		);
	}
	const editLink = (id: string, series: boolean) => editHref(id, series);
	const deleteHref = (id: string) => editHref(id, false, true);
	// Tagesübersicht: Listenansicht des Monats mit Sprung zum Tag.
	const dayHref = (date: string) =>
		href({ monat: date.slice(0, 7), ansicht: 'liste' }, `#tag-${date}`);

	// „Jetzt abgleichen“: Monat und Ansicht bleiben erhalten (auch ohne JavaScript).
	const refreshAction = $derived(
		'?/refresh' + href({}).slice(resolve('/(app)/kalender').length).replace(/^\?/, '&')
	);
	let refreshing = $state(false);

	const selectedId = $derived(page.url.searchParams.get('termin'));
	const selected = $derived(
		selectedId ? (data.events.find((e) => e.id === selectedId) ?? null) : null
	);

	// Fotos des geöffneten Termins (Issue #67): Actions und Vollbild behalten Monat, Ansicht
	// und Termin in der URL (auch ohne JavaScript).
	const attachmentQuery = (termin: string) =>
		href({ termin }).slice(resolve('/(app)/kalender').length).replace(/^\?/, '&');
	const attachmentViewer = (termin: string) => (anhang: string | null) =>
		href({ termin, anhang: anhang ?? undefined });

	// Bedienelemente auf dem Monatsbild: halbtransparent, damit das Bild durchscheint.
	const onImage =
		'inline-flex h-9 items-center justify-center rounded-lg bg-white/85 sm:h-10 text-slate-800 shadow-sm backdrop-blur hover:bg-white dark:bg-slate-900/75 dark:text-slate-100 dark:hover:bg-slate-900';
	const segment =
		'flex min-h-8 min-w-9 items-center justify-center gap-1.5 rounded-md px-2 text-sm font-medium sm:min-h-9 sm:min-w-10 sm:px-2.5';
	const segmentActive = 'bg-teal-700 text-white dark:bg-teal-600';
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
	<div class="space-y-3 pb-16 md:pb-12">
		<!-- Monatsbild mit Monatsnavigation und Ansicht (feste Höhe, kein Layout-Sprung) -->
		<div
			class="relative h-28 overflow-hidden rounded-2xl bg-slate-200 shadow-sm sm:h-36 md:h-44 dark:bg-slate-800 short:h-24"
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

			<!-- Steuerung oben in den Ecken, Titel unten links – die Bildmitte bleibt frei -->
			<div class="absolute top-2 left-2 flex items-center gap-1 sm:gap-1.5">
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
			<div
				class="absolute top-2 right-2 flex rounded-lg {onImage} p-0.5"
				role="group"
				aria-label="Ansicht"
			>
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
				class="absolute bottom-2.5 left-3 max-w-[calc(100%-1.5rem)] truncate text-2xl font-bold text-white [text-shadow:0_1px_6px_rgb(0_0_0/0.5)] sm:bottom-3 sm:left-4 sm:text-3xl short:bottom-2 short:text-xl"
			>
				{monthLabel(data.month)}
			</h2>
		</div>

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
			<!-- Raster und Monat legen per Tipp auf Tag/Zeit an; die Liste braucht dafür einen Knopf. -->
			<div class="flex justify-end">
				<a href={newEventHref} class="ui-btn-primary py-2 text-sm">
					<Icon name="plus" class="size-5" /> Neuer Termin
				</a>
			</div>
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

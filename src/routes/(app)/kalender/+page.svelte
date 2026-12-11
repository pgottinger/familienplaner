<!--
	Familienkalender: Monatsplaner (Tage × Personen) oder Liste.
	Termine kommen aus dem Google-Familienkalender; angelegt und bearbeitet wird dort.
	Zustand steckt komplett in der URL (?monat, ?ansicht, ?termin), damit alles
	auch ohne JavaScript funktioniert.
-->
<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { live } from '#lib/live.svelte.ts';
	import CalendarEventDetails from '#lib/components/CalendarEventDetails.svelte';
	import CalendarGrid from '#lib/components/CalendarGrid.svelte';
	import CalendarList from '#lib/components/CalendarList.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { formatTimestamp, monthLabel } from '#lib/calendar/format.ts';
	import { buildPlanner, shiftMonth } from '#lib/calendar/grid.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	live('calendar');

	const currentMonth = $derived(data.today.slice(0, 7));
	const planner = $derived(
		buildPlanner(
			data.month,
			data.today,
			data.persons.map((p) => p.id),
			data.events
		)
	);

	type Query = { monat?: string; ansicht?: string; termin?: string };
	function href(q: Query, hash = ''): string {
		const params: string[] = [];
		const monat = q.monat ?? data.month;
		if (monat !== currentMonth) params.push(`monat=${monat}`);
		const ansicht = q.ansicht ?? data.view;
		if (ansicht === 'liste') params.push('ansicht=liste');
		if (q.termin) params.push(`termin=${encodeURIComponent(q.termin)}`);
		const query = params.join('&');
		return resolve('/(app)/kalender') + (query ? `?${query}` : '') + hash;
	}
	const eventHref = (id: string) => href({ termin: id });

	const selectedId = $derived(page.url.searchParams.get('termin'));
	const selected = $derived(
		selectedId ? (data.events.find((e) => e.id === selectedId) ?? null) : null
	);

	// Präfix-Beispiel mit echten Kürzeln, z. B. „A+B: Zahnarzt“.
	const prefixExample = $derived(
		`${
			data.persons
				.slice(0, 2)
				.map((p) => p.kuerzel)
				.join('+') || 'A+B'
		}: Zahnarzt`
	);

	const navBtn =
		'inline-flex size-10 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800';
	const segment =
		'flex min-h-9 min-w-10 items-center justify-center gap-1.5 rounded-md px-2.5 text-sm font-medium';
	const segmentActive = 'bg-white text-teal-800 shadow-sm dark:bg-slate-700 dark:text-teal-200';
	const segmentIdle =
		'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white';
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
				Spalte pro Person. Zum Einrichten den Google-Kalender anbinden, wie in der
				Einrichtungsanleitung (<code>docs/setup.md</code>, Schritt 8 „Google Kalender anbinden“)
				beschrieben.
			</p>
		</div>
	</div>
{:else}
	<div class="space-y-3">
		<!-- Monatsnavigation und Ansicht -->
		<div class="flex flex-wrap items-center gap-x-3 gap-y-2">
			<div class="flex items-center gap-1.5">
				<a
					href={href({ monat: shiftMonth(data.month, -1) })}
					class={navBtn}
					data-sveltekit-reset="false"
				>
					<Icon name="chevronLeft" class="size-5" label="Vorheriger Monat" />
				</a>
				<a
					href={href({ monat: shiftMonth(data.month, 1) })}
					class={navBtn}
					data-sveltekit-reset="false"
				>
					<Icon name="chevronRight" class="size-5" label="Nächster Monat" />
				</a>
			</div>
			<h2
				class="order-first w-full min-w-0 truncate text-xl font-bold sm:order-none sm:w-auto sm:flex-1"
			>
				{monthLabel(data.month)}
			</h2>
			{#if data.month !== currentMonth}
				<a
					href={href({ monat: currentMonth }, '#heute')}
					class="ui-btn-secondary px-3 py-2 text-sm"
				>
					Heute
				</a>
			{/if}
			<div
				class="ml-auto flex rounded-lg bg-slate-200/70 p-1 dark:bg-slate-800"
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
					href={href({ ansicht: 'liste' })}
					data-sveltekit-reset="false"
					aria-current={data.view === 'liste' ? 'page' : undefined}
					class={[segment, data.view === 'liste' ? segmentActive : segmentIdle]}
				>
					<Icon name="list" class="size-4" />
					<span class="max-sm:sr-only">Liste</span>
				</a>
			</div>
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
			<CalendarList
				days={planner.days}
				events={data.events}
				persons={data.persons}
				today={data.today}
				{eventHref}
			/>
		{:else}
			<CalendarGrid
				{planner}
				persons={data.persons}
				{eventHref}
				class="h-[calc(100dvh-13.5rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] min-h-96 md:h-[calc(100dvh-10.5rem)]"
			/>
		{/if}

		<p class="ui-hint">
			Termine werden in Google Kalender angelegt und bearbeitet. Ein Präfix im Titel ordnet sie
			Personen zu, z. B. „{prefixExample}“; ohne Präfix stehen sie bei „Familie“.
			{#if data.status.lastSyncAt && !data.status.lastError}
				Zuletzt abgeglichen: {formatTimestamp(data.status.lastSyncAt)} Uhr.
			{/if}
		</p>
	</div>

	{#if selected}
		<CalendarEventDetails
			event={selected}
			persons={data.persons}
			closeHref={href({ termin: undefined })}
		/>
	{/if}
{/if}
<!-- eslint-enable svelte/no-navigation-without-resolve -->

<!--
	Listenansicht des Monats: Tage mit Terminen (sowie heute, Feiertage und Ferienbeginn) untereinander.
	Mehrtägige Termine stehen an jedem ihrer Tage.
-->
<script lang="ts">
	import { afterNavigate } from '$app/navigation';
	import Avatar from '#lib/components/Avatar.svelte';
	import {
		FAMILY_COLOR,
		colorsFor,
		eventBackground,
		stripe,
		type CalendarPerson
	} from '#lib/calendar/colors.ts';
	import { chipTime, relativeDay, shortDate, untilLabel } from '#lib/calendar/format.ts';
	import { eventsOnDay, isAllPersons, type PlannerDay } from '#lib/calendar/grid.ts';
	import { schoolHolidayTitle, showsSchoolHolidayName } from '#lib/calendar/school-holidays.ts';
	import type { CalendarEvent } from '#lib/calendar/types.ts';

	interface Props {
		days: PlannerDay[];
		events: CalendarEvent[];
		persons: CalendarPerson[];
		today: string;
		eventHref: (id: string) => string;
	}

	let { days, events, persons, today, eventHref }: Props = $props();

	const personIds = $derived(persons.map((p) => p.id));
	const monthStart = $derived(days[0]?.date ?? '');
	const rows = $derived(
		days
			.map((day) => ({ day, events: eventsOnDay(events, day.date) }))
			.filter(
				(r) =>
					r.events.length > 0 ||
					r.day.today ||
					r.day.holiday ||
					(r.day.schoolHoliday &&
						showsSchoolHolidayName(r.day.date, r.day.schoolHoliday, monthStart))
			)
	);

	// Beim Öffnen des aktuellen Monats zum heutigen Tag springen – nach dem Seitenwechsel,
	// weil SvelteKit dabei selbst nach oben scrollt (Issue #63). Nur einmal je Monat, damit
	// Live-Updates und geöffnete Termine nicht springen; „Zurück“ behält die Position.
	const monthKey = $derived(days[0]?.date);
	let scrolledFor: string | undefined;
	afterNavigate((navigation) => {
		const key = monthKey;
		if (key === scrolledFor) return;
		scrolledFor = key;
		if (navigation.type === 'popstate') return;
		if (!days.some((d) => d.today) || location.hash) return;
		document.getElementById('heute')?.scrollIntoView({ block: 'start' });
	});

	function colorsOf(event: CalendarEvent): string[] {
		const c = colorsFor(event.personIds, persons);
		return c.length ? c : [FAMILY_COLOR];
	}
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- eventHref liefert bereits aufgelöste Links -->
{#if rows.length === 0}
	<p class="ui-hint">In diesem Monat stehen keine Termine im Kalender.</p>
{:else}
	<!-- Auf sehr breiten Bildschirmen fließen die Tage in zwei Spalten. -->
	<ol class="space-y-4 2xl:columns-2 2xl:gap-6 2xl:space-y-0">
		{#each rows as { day, events: dayEvents } (day.date)}
			{@const relative = relativeDay(day.date, today)}
			<li id={day.today ? 'heute' : undefined} class="scroll-mt-20 break-inside-avoid 2xl:pb-4">
				<h3
					id="tag-{day.date}"
					class={[
						'scroll-mt-20',
						'mb-1.5 flex flex-wrap items-baseline gap-x-2 text-sm font-semibold',
						day.today
							? 'text-teal-800 dark:text-teal-200'
							: day.weekend || day.holiday
								? 'text-red-700 dark:text-red-400'
								: 'text-slate-600 dark:text-slate-400'
					]}
				>
					{#if relative === 'Heute' || relative === 'Morgen'}
						{relative}
						<span class="font-normal">{day.date.slice(8)}.{day.date.slice(5, 7)}.</span>
					{:else}
						<!-- Jahr steht schon in der Monatsüberschrift -->
						{shortDate(day.date)}
					{/if}
					{#if day.holiday}
						<span class="font-normal">· {day.holiday}</span>
					{/if}
					{#if day.schoolHoliday}
						<!-- Am ersten Tag mit Zeitraum, sonst nur der Name -->
						<span class="font-normal text-amber-800 dark:text-amber-300">
							· {showsSchoolHolidayName(day.date, day.schoolHoliday, monthStart)
								? schoolHolidayTitle(day.schoolHoliday)
								: day.schoolHoliday.name}
						</span>
					{/if}
				</h3>
				{#if dayEvents.length > 0}
					<ul
						class={[
							'divide-y divide-slate-200 overflow-hidden rounded-2xl border bg-white shadow-sm dark:divide-slate-800 dark:bg-slate-900',
							day.today
								? 'border-teal-300 dark:border-teal-800'
								: 'border-slate-200 dark:border-slate-800'
						]}
					>
						{#each dayEvents as event (event.id)}
							{@const colors = colorsOf(event)}
							{@const time = chipTime(event, day.date)}
							{@const assigned = persons.filter((p) => event.personIds.includes(p.id))}
							<li>
								<a
									href={eventHref(event.id)}
									data-sveltekit-reset="false"
									class="relative flex min-h-14 items-center gap-3 py-2.5 pr-4 pl-5 hover:bg-slate-50 dark:hover:bg-slate-800/60"
								>
									<span class="absolute inset-y-0 left-0 w-1.5" style:background={stripe(colors)}
									></span>
									<span
										class="w-14 shrink-0 text-sm font-semibold text-slate-700 tabular-nums dark:text-slate-300"
									>
										{#if time}{time}{:else}<span class="text-xs font-normal">ganztägig</span>{/if}
									</span>
									<span class="min-w-0 flex-1">
										<span class="block font-medium break-words">{event.title}</span>
										{#if event.location || untilLabel(event)}
											<span class="block truncate text-sm text-slate-600 dark:text-slate-400">
												{[untilLabel(event), event.location].filter(Boolean).join(' · ')}
											</span>
										{/if}
									</span>
									<span class="flex shrink-0 gap-0.5">
										{#if isAllPersons(event, personIds)}
											<span
												class="rounded-full px-2 py-0.5 text-xs font-medium"
												style:background={eventBackground(colors, 30)}
											>
												alle
											</span>
										{:else if assigned.length === 0}
											<span
												class="rounded-full bg-teal-100 px-2 py-0.5 text-xs font-medium text-teal-800 dark:bg-teal-900 dark:text-teal-200"
											>
												Familie
											</span>
										{:else}
											{#each assigned as p (p.id)}
												<Avatar person={p} size="sm" />
											{/each}
										{/if}
									</span>
								</a>
							</li>
						{/each}
					</ul>
				{:else}
					<p class="ui-hint">Keine Termine.</p>
				{/if}
			</li>
		{/each}
	</ol>
{/if}
<!-- eslint-enable svelte/no-navigation-without-resolve -->

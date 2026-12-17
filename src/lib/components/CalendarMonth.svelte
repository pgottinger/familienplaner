<!--
	Klassische Monatsansicht: 7 Spalten (Mo–So), eine Zeile je Kalenderwoche.
	Layout aus `buildMonthView` (#lib/calendar/month-view.ts). Handy und Desktop
	haben eigene Layouts (weniger Zeilen, nur Titel bzw. Uhrzeit + Titel).
-->
<script lang="ts">
	import {
		FAMILY_COLOR,
		colorsFor,
		eventBackground,
		stripe,
		type CalendarPerson
	} from '#lib/calendar/colors.ts';
	import { shortHolidayName } from '#lib/calendar/holidays.ts';
	import { schoolHolidayTitle, showsSchoolHolidayName } from '#lib/calendar/school-holidays.ts';
	import { buildMonthView, type MonthBar, type MonthView } from '#lib/calendar/month-view.ts';
	import type { CalendarEvent } from '#lib/calendar/types.ts';

	interface Props {
		month: string;
		today: string;
		events: CalendarEvent[];
		persons: CalendarPerson[];
		/** Link zur Detailansicht eines Termins. */
		eventHref: (id: string) => string;
		/** Link zur Tagesübersicht (Listenansicht mit Sprung zum Tag). */
		dayHref: (date: string) => string;
		/** Link „Neuer Termin“ an diesem Tag (Tippen auf die leere Fläche); ohne = kein Link. */
		newHref?: (date: string) => string;
	}

	let { month, today, events, persons, eventHref, dayHref, newHref }: Props = $props();

	const compact = $derived(buildMonthView(month, today, events, 3));
	const wide = $derived(buildMonthView(month, today, events, 4));

	const WEEKDAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];

	function colorsOf(event: CalendarEvent): string[] {
		const c = colorsFor(event.personIds, persons);
		return c.length ? c : [FAMILY_COLOR];
	}

	/** Pfeilspitze an Kanten, an denen der Termin weitergeht. */
	function arrowClip(bar: MonthBar): string | undefined {
		if (!bar.continuesBefore && !bar.continuesAfter) return undefined;
		const a = '5px';
		const left = bar.continuesBefore ? [`${a} 0`, `0 50%`, `${a} 100%`] : ['0 0', '0 100%'];
		const right = bar.continuesAfter
			? [`calc(100% - ${a}) 100%`, `100% 50%`, `calc(100% - ${a}) 0`]
			: ['100% 100%', '100% 0'];
		// Reihenfolge: oben links → unten links → unten rechts → oben rechts.
		const pts = bar.continuesBefore
			? [left[0], left[1], left[2], ...right]
			: [left[0], left[1], ...right];
		return `polygon(${pts.join(', ')})`;
	}

	function time(event: CalendarEvent, date: string): string {
		if (event.allDay || !event.startTime) return '';
		return date === event.startDate ? event.startTime : '';
	}

	function dayTone(d: {
		inMonth: boolean;
		today: boolean;
		weekend: boolean;
		holiday: string | null;
	}) {
		if (d.today) return 'bg-teal-50 dark:bg-teal-950';
		if (!d.inMonth) return 'bg-slate-50 dark:bg-slate-950/60';
		if (d.weekend || d.holiday) return 'bg-slate-100/70 dark:bg-slate-800/50';
		return 'bg-white dark:bg-slate-900';
	}
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- eventHref/dayHref liefern bereits aufgelöste Links -->

{#snippet grid(view: MonthView, isCompact: boolean)}
	{@const rowHeight = isCompact ? '15px' : '23px'}
	<div
		class="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900"
	>
		<div
			class="grid grid-cols-7 border-b border-slate-200 bg-slate-50 text-center text-xs font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400"
		>
			{#each WEEKDAYS as wd, i (wd)}
				<div class={['py-1.5', i >= 5 && 'text-red-700 dark:text-red-400']}>{wd}</div>
			{/each}
		</div>
		{#each view.weeks as week (week.days[0].date)}
			<div
				class="grid grid-cols-7 border-b border-slate-200 last:border-b-0 dark:border-slate-800"
				style:grid-template-rows="auto repeat({view.maxRows}, {rowHeight}) 3px"
			>
				{#each week.days as day, i (day.date)}
					{#if newHref}
						<a
							href={newHref(day.date)}
							tabindex="-1"
							aria-label="Neuer Termin am {day.day}."
							class={[
								dayTone(day),
								'hover:brightness-[.97] dark:hover:brightness-110',
								i > 0 && 'border-l border-slate-200 dark:border-slate-800'
							]}
							style:grid-column={i + 1}
							style:grid-row="1 / -1"
						></a>
					{:else}
						<div
							class={[dayTone(day), i > 0 && 'border-l border-slate-200 dark:border-slate-800']}
							style:grid-column={i + 1}
							style:grid-row="1 / -1"
						></div>
					{/if}
					<div
						class="pointer-events-none flex min-w-0 flex-col px-1 pt-0.5 [&_a]:pointer-events-auto"
						style:grid-column={i + 1}
						style:grid-row="1"
						title={[day.holiday, day.schoolHoliday && schoolHolidayTitle(day.schoolHoliday)]
							.filter(Boolean)
							.join(' · ') || undefined}
					>
						<div class="flex items-center justify-between gap-0.5">
							{#if day.eventCount > 0}
								<a
									href={dayHref(day.date)}
									class={[
										'-mx-0.5 rounded-full px-1 text-xs leading-5 font-semibold tabular-nums hover:bg-slate-200 sm:text-sm dark:hover:bg-slate-700',
										day.today
											? 'bg-teal-700 text-white hover:bg-teal-800 dark:bg-teal-500 dark:text-slate-950'
											: !day.inMonth
												? 'text-slate-400 dark:text-slate-600'
												: day.weekend || day.holiday
													? 'text-red-700 dark:text-red-400'
													: 'text-slate-800 dark:text-slate-200'
									]}
									aria-label="{day.day}. – Tagesübersicht"
								>
									{day.day}
								</a>
							{:else}
								<span
									class={[
										'-mx-0.5 rounded-full px-1 text-xs leading-5 font-semibold tabular-nums sm:text-sm',
										day.today
											? 'bg-teal-700 text-white dark:bg-teal-500 dark:text-slate-950'
											: !day.inMonth
												? 'text-slate-400 dark:text-slate-600'
												: day.weekend || day.holiday
													? 'text-red-700 dark:text-red-400'
													: 'text-slate-800 dark:text-slate-200'
									]}
								>
									{day.day}
								</span>
							{/if}
							{#if i === 0}
								<span
									class="text-[9px] text-slate-400 tabular-nums sm:text-[10px] dark:text-slate-500"
									title="Kalenderwoche {week.kw}"
								>
									{isCompact ? '' : 'KW '}{week.kw}
								</span>
							{/if}
						</div>
						{#if day.holiday}
							<span
								class={[
									'truncate text-[9px] leading-tight sm:text-[10px]',
									day.inMonth
										? 'text-red-700 dark:text-red-400'
										: 'text-slate-400 dark:text-slate-600'
								]}
							>
								{shortHolidayName(day.holiday)}
							</span>
						{/if}
						{#if day.schoolHoliday && showsSchoolHolidayName(day.date, day.schoolHoliday, view.from)}
							<span
								class={[
									'truncate text-[9px] leading-tight sm:text-[10px]',
									day.inMonth
										? 'text-amber-800 dark:text-amber-300'
										: 'text-slate-400 dark:text-slate-600'
								]}
							>
								<!-- Handy: nur „Ferien“, der volle Name passt nicht in die Zelle -->
								{isCompact ? 'Ferien' : day.schoolHoliday.name}
							</span>
						{/if}
					</div>
					{#if day.schoolHoliday}
						<!-- Schulferien: durchgehende Linie am unteren Rand der Woche -->
						<div
							class={[
								'pointer-events-none bg-amber-400 dark:bg-amber-500',
								!day.inMonth && 'opacity-40'
							]}
							style:grid-column={i + 1}
							style:grid-row={view.maxRows + 2}
							aria-hidden="true"
						></div>
					{/if}
				{/each}

				<!-- Ganztägige und mehrtägige Termine als Balken -->
				{#each week.bars as bar (bar.event.id + ':' + bar.start)}
					{@const colors = colorsOf(bar.event)}
					{@const out =
						!week.days[bar.start].inMonth && !week.days[bar.start + bar.span - 1].inMonth}
					<a
						href={eventHref(bar.event.id)}
						data-sveltekit-reset="false"
						class={[
							'relative z-[1] my-px flex min-w-0 items-center overflow-hidden font-medium text-slate-900 hover:brightness-95 dark:text-slate-50 dark:hover:brightness-125',
							isCompact ? 'px-1 text-[10px] leading-[13px]' : 'px-1.5 text-xs',
							bar.continuesBefore ? 'ml-0 pl-2' : 'ml-0.5 rounded-l',
							bar.continuesAfter ? 'mr-0 pr-2' : 'mr-0.5 rounded-r',
							out && 'opacity-60'
						]}
						style:grid-column="{bar.start + 1} / span {bar.span}"
						style:grid-row={bar.row + 2}
						style:background={eventBackground(colors, 40)}
						style:clip-path={arrowClip(bar)}
						title={bar.event.title}
					>
						<span class="truncate">
							{#if !isCompact && time(bar.event, week.days[bar.start].date)}
								<span class="font-semibold tabular-nums">
									{time(bar.event, week.days[bar.start].date)}
								</span>
							{/if}
							{bar.event.title}
						</span>
					</a>
				{/each}

				<!-- Termine mit Uhrzeit -->
				{#each week.chips as chip (chip.event.id)}
					{@const colors = colorsOf(chip.event)}
					{@const d = week.days[chip.day]}
					<a
						href={eventHref(chip.event.id)}
						data-sveltekit-reset="false"
						class={[
							'relative z-[1] mx-0.5 my-px flex min-w-0 items-center overflow-hidden rounded-sm text-slate-900 hover:brightness-95 dark:text-slate-100 dark:hover:brightness-125',
							isCompact ? 'pr-0.5 pl-1.5 text-[10px] leading-[13px]' : 'pr-1 pl-2 text-xs',
							!d.inMonth && 'opacity-60'
						]}
						style:grid-column={chip.day + 1}
						style:grid-row={chip.row + 2}
						style:background={eventBackground(colors, isCompact ? 22 : 16)}
						title={chip.event.title}
					>
						<span class="absolute inset-y-0 left-0 w-[3px]" style:background={stripe(colors)}
						></span>
						<span class="truncate">
							{#if !isCompact && time(chip.event, d.date)}
								<span class="font-semibold tabular-nums">{time(chip.event, d.date)}</span>
							{/if}
							{chip.event.title}
						</span>
					</a>
				{/each}

				<!-- Überlauf -->
				{#each week.more as more (more.date)}
					<a
						href={dayHref(more.date)}
						class={[
							'relative z-[1] mx-0.5 flex items-center rounded-sm font-semibold text-slate-600 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-700',
							isCompact ? 'px-1 text-[10px] leading-[13px]' : 'px-1.5 text-xs'
						]}
						style:grid-column={more.day + 1}
						style:grid-row={view.maxRows + 1}
						aria-label="{more.count} weitere Termine – Tagesübersicht"
					>
						+{more.count}{isCompact ? '' : ' weitere'}
					</a>
				{/each}
			</div>
		{/each}
	</div>
{/snippet}

<div class="sm:hidden">{@render grid(compact, true)}</div>
<div class="hidden sm:block">{@render grid(wide, false)}</div>

<!-- eslint-enable svelte/no-navigation-without-resolve -->

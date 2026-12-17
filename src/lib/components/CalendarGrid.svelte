<!--
	Monatsplaner als CSS-Grid: Zeilen = Tage, Spalten = Personen + „Familie“
	(+ optional „Essen“ aus dem Essensplan ganz rechts).
	Layout (Spuren, Balken, Bänder) kommt aus `buildPlanner` in #lib/calendar/grid.ts.
	Vertikal scrollt die normale Seite. Die Personen-Kopfzeile ist ein eigenes
	Element (sticky unter der App-Kopfzeile) außerhalb des horizontalen
	Scrollbereichs; ihr scrollLeft folgt per JS dem Körper. Die Datumsspalte
	bleibt beim horizontalen Scrollen per `sticky left-0` stehen.
-->
<script lang="ts">
	import Avatar from '#lib/components/Avatar.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import {
		FAMILY_COLOR,
		colorsFor,
		eventBackground,
		stripe,
		tint,
		type CalendarPerson
	} from '#lib/calendar/colors.ts';
	import { chipTime, WEEKDAYS_SHORT } from '#lib/calendar/format.ts';
	import { bandRow, contentRow, scrollAnchorIndex, type Planner } from '#lib/calendar/grid.ts';
	import { shortHolidayName } from '#lib/calendar/holidays.ts';
	import { schoolHolidayTitle, showsSchoolHolidayName } from '#lib/calendar/school-holidays.ts';
	import type { CalendarEvent } from '#lib/calendar/types.ts';
	import { afterNavigate } from '$app/navigation';

	interface Props {
		planner: Planner;
		persons: CalendarPerson[];
		/** Link zur Detailansicht eines Termins. */
		eventHref: (id: string) => string;
		/** Link „Neuer Termin“ für Tag und Person (null = Familie); ohne = keine Links. */
		newHref?: (date: string, personId: string | null) => string;
		/** Essen je Tag ("YYYY-MM-DD" → Gericht); ohne = keine Spalte „Essen“. */
		meals?: Record<string, { title: string; isText: boolean }>;
		/** Link für die Essen-Zelle eines Tages. */
		mealHref?: (date: string) => string;
	}

	let { planner, persons, eventHref, newHref, meals, mealHref }: Props = $props();

	// Spur der Essen-Spalte (nach allen Personen- und Familienspuren).
	const mealTrack = $derived(planner.trackCount + 1);

	const personById = $derived(new Map(persons.map((p) => [p.id, p])));

	// Spurbreiten: Datum, je Spalte n Balkenspuren + Inhaltsspur.
	const templateColumns = $derived(
		[
			'4rem',
			...planner.columns.flatMap((c) => [
				...Array.from({ length: c.laneCount }, () => '1.375rem'),
				c.personId ? 'minmax(6.25rem, 1fr)' : 'minmax(5.75rem, 1fr)'
			]),
			...(meals ? ['minmax(6.25rem, 1fr)'] : [])
		].join(' ')
	);
	const templateRows = $derived(
		[
			// Zeile 1 ist die (ausgelagerte) Kopfzeile und bleibt im Körper leer.
			'0',
			// Tage mit Band brauchen keine Mindesthöhe in der Inhaltszeile.
			...planner.bands.flatMap((b) => [
				'auto',
				b.length ? 'minmax(0.25rem, auto)' : 'minmax(2.5rem, auto)'
			])
		].join(' ')
	);

	const personColumns = $derived(planner.columns.filter((c) => c.personId));
	const bandColumn = $derived(
		personColumns.length
			? `${personColumns[0].firstTrack} / ${personColumns[personColumns.length - 1].contentTrack + 1}`
			: '2 / 3'
	);
	const allColors = $derived(persons.map((p) => p.farbe));

	function colorsOf(event: CalendarEvent): string[] {
		const c = colorsFor(event.personIds, persons);
		return c.length ? c : [FAMILY_COLOR];
	}

	function dayTone(i: number): string {
		const d = planner.days[i];
		if (d.today) return 'bg-teal-50 dark:bg-teal-950';
		if (d.holiday || d.weekend) return 'bg-slate-100 dark:bg-slate-800/70';
		return 'bg-white dark:bg-slate-900';
	}

	let body: HTMLElement | undefined = $state();
	let header: HTMLElement | undefined = $state();
	const monthKey = $derived(planner.days[0]?.date);

	// Kopfzeile horizontal mit dem Körper mitführen.
	function syncHeader() {
		if (header && body) header.scrollLeft = body.scrollLeft;
	}

	// Beim Öffnen (und Monatswechsel) den heutigen Tag in Sicht scrollen – etwas früher,
	// wenn dort ein Balken beginnt, der heute noch läuft (damit sein Titel sichtbar ist).
	// In `afterNavigate`, weil SvelteKit nach einem Seitenwechsel selbst nach oben scrollt
	// (Issue #63). Nur einmal je Monat: Termin öffnen (?termin=) verschiebt nichts, und
	// Live-Updates sind keine Navigation. „Zurück“ behält die von SvelteKit
	// wiederhergestellte Position.
	let scrolledFor: string | undefined;
	afterNavigate((navigation) => {
		const key = monthKey;
		if (key === scrolledFor) return;
		scrolledFor = key;
		if (navigation.type === 'popstate' || !body || !header) return;
		const index = scrollAnchorIndex(planner);
		// Mit Sprungziel in der URL (z. B. #heute ohne JS-Rücksprung) nichts tun.
		if (index < 0 || location.hash) return;
		const el = body.querySelector<HTMLElement>(`[data-day="${index}"]`);
		if (!el) return;
		// Unterkante der sticky Köpfe (App-Kopfzeile + Personen-Kopfzeile).
		const stickyTop = parseFloat(getComputedStyle(header).top) || 0;
		const offset = stickyTop + header.offsetHeight + 8;
		window.scrollTo({ top: Math.max(0, el.getBoundingClientRect().top + window.scrollY - offset) });
	});
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- eventHref liefert bereits aufgelöste Links -->
<div
	class="rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900"
>
	<!-- Kopfzeile: sticky unter der App-Kopfzeile, horizontal mit dem Körper synchronisiert -->
	<div
		bind:this={header}
		class="sticky top-[calc(3.5rem+env(safe-area-inset-top))] z-20 overflow-hidden rounded-t-2xl bg-white dark:bg-slate-900"
	>
		<div class="grid min-w-full text-sm" style:grid-template-columns={templateColumns}>
			<!-- Kopfzeile -->
			<div
				class="sticky left-0 z-30 border-r border-b border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900"
				style:grid-row="1"
				style:grid-column="1"
			></div>
			{#each planner.columns as col (col.key)}
				{@const p = col.personId ? personById.get(col.personId) : undefined}
				<div
					class="flex min-w-0 items-center gap-1.5 border-b border-l border-slate-200 bg-white px-2 py-2 dark:border-slate-700 dark:bg-slate-900"
					style:grid-row="1"
					style:grid-column="{col.firstTrack} / {col.contentTrack + 1}"
					style:box-shadow="inset 0 -3px 0 {p ? p.farbe : FAMILY_COLOR}"
				>
					{#if p}
						<Avatar person={p} size="sm" />
						<span class="truncate font-semibold">{p.name}</span>
					{:else}
						<span
							class="inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-teal-600 text-white"
						>
							<Icon name="users" class="size-4" />
						</span>
						<span class="truncate font-semibold">Familie</span>
					{/if}
				</div>
			{/each}
			{#if meals}
				<div
					class="flex min-w-0 items-center gap-1.5 border-b border-l border-slate-200 bg-white px-2 py-2 dark:border-slate-700 dark:bg-slate-900"
					style:grid-row="1"
					style:grid-column={mealTrack}
					style:box-shadow="inset 0 -3px 0 #94a3b8"
				>
					<span
						class="inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200"
					>
						<Icon name="meal" class="size-4" />
					</span>
					<span class="truncate font-semibold">Essen</span>
				</div>
			{/if}
		</div>
	</div>

	<div
		bind:this={body}
		onscroll={syncHeader}
		class="overflow-x-auto overscroll-x-contain rounded-b-2xl"
	>
		<div
			class="relative grid min-w-full text-sm"
			style:grid-template-columns={templateColumns}
			style:grid-template-rows={templateRows}
		>
			<!-- Tageszeilen: Hintergrund, Datum -->
			{#each planner.days as day, i (day.date)}
				<div
					id={day.today ? 'heute' : undefined}
					data-day={i}
					class="scroll-mt-[calc(7rem+env(safe-area-inset-top))] border-b border-slate-200 dark:border-slate-800 {dayTone(
						i
					)}"
					style:grid-row="{bandRow(i)} / span 2"
					style:grid-column="1 / -1"
				></div>
				<div
					class="sticky left-0 z-10 flex flex-col border-r border-b border-slate-200 px-1.5 py-1 leading-tight dark:border-slate-700 {dayTone(
						i
					)}"
					style:grid-row="{bandRow(i)} / span 2"
					style:grid-column="1"
				>
					<span
						class={[
							'flex items-baseline gap-1',
							(day.weekend || day.holiday) && 'text-red-700 dark:text-red-400',
							day.today && 'font-bold text-teal-800 dark:text-teal-200'
						]}
					>
						<span class="w-5 text-xs">{WEEKDAYS_SHORT[day.weekday]}</span>
						<span
							class={[
								'text-base font-semibold tabular-nums',
								day.today &&
									'-mx-0.5 rounded-full bg-teal-700 px-1 text-white dark:bg-teal-500 dark:text-slate-950'
							]}
						>
							{day.day}
						</span>
					</span>
					{#if day.holiday}
						<!-- Kurzform in einer Zeile; voller Name als Tooltip und in der Listenansicht -->
						<abbr
							title={day.holiday}
							class="mt-0.5 truncate text-[0.625rem] leading-tight text-red-700 no-underline dark:text-red-400"
						>
							{shortHolidayName(day.holiday)}
						</abbr>
					{/if}
					{#if day.schoolHoliday}
						<!-- Schulferien: senkrechter Streifen am linken Rand, am ersten Tag „Ferien“ (voller
						     Name passt nicht in die Spalte; er steht im Tooltip und in der Listenansicht) -->
						<span
							class="absolute top-0 -bottom-px left-0 w-1 bg-amber-400 dark:bg-amber-500"
							title={schoolHolidayTitle(day.schoolHoliday)}
							aria-hidden="true"
						></span>
						{#if showsSchoolHolidayName(day.date, day.schoolHoliday, planner.days[0].date)}
							<abbr
								title={schoolHolidayTitle(day.schoolHoliday)}
								class="mt-0.5 truncate text-[0.625rem] leading-tight text-amber-800 no-underline dark:text-amber-300"
							>
								Ferien
							</abbr>
						{/if}
					{/if}
				</div>
			{/each}

			<!-- Spaltentrenner -->
			{#each planner.columns as col (col.key)}
				<div
					class="pointer-events-none border-l border-slate-200 dark:border-slate-800"
					style:grid-row="2 / -1"
					style:grid-column="{col.firstTrack} / {col.contentTrack + 1}"
				></div>
			{/each}

			<!-- Spalte „Essen“: Gericht des Tages (Rezept oder Freitext) -->
			{#if meals}
				<div
					class="pointer-events-none border-l border-slate-200 dark:border-slate-800"
					style:grid-row="2 / -1"
					style:grid-column={mealTrack}
				></div>
				{#each planner.days as day, i (day.date)}
					{@const meal = meals[day.date]}
					<a
						href={mealHref?.(day.date)}
						aria-label={meal
							? `Essen am ${day.day}.: ${meal.title}`
							: `Essen am ${day.day}. planen`}
						class="relative z-[7] flex min-w-0 items-start px-2 py-1.5 text-xs leading-snug hover:bg-teal-500/5 dark:hover:bg-teal-400/5"
						style:grid-row="{bandRow(i)} / span 2"
						style:grid-column={mealTrack}
						title={meal?.title}
					>
						{#if meal}
							<span
								class={[
									'line-clamp-3 break-words text-slate-700 dark:text-slate-200',
									meal.isText && 'italic'
								]}
							>
								{meal.title}
							</span>
						{/if}
					</a>
				{/each}
			{/if}

			<!-- Leere Fläche einer Zelle: neuer Termin für Tag und Person -->
			{#if newHref}
				{#each planner.columns as col (col.key)}
					{@const p = col.personId ? personById.get(col.personId) : undefined}
					{#each planner.days as day, i (day.date)}
						<a
							href={newHref(day.date, col.personId)}
							tabindex="-1"
							aria-label="Neuer Termin am {day.day}. für {p ? p.name : 'die Familie'}"
							class="hover:bg-teal-500/5 dark:hover:bg-teal-400/5"
							style:grid-row="{bandRow(i)} / span 2"
							style:grid-column="{col.firstTrack} / {col.contentTrack + 1}"
						></a>
					{/each}
				{/each}
			{/if}

			<!--
				Eintägige Termine: ein Zeilenraster je Tag über alle Spalten (Subgrid), damit
				Termine zur gleichen Uhrzeit in allen Spalten auf derselben Höhe stehen.
			-->
			{#each planner.days as day, i (day.date)}
				{#if planner.slotCounts[i] > 0}
					<div
						class="pointer-events-none grid items-start gap-y-1 py-1"
						style:grid-row={contentRow(i)}
						style:grid-column="2 / -1"
						style:grid-template-columns="subgrid"
						style:grid-template-rows="repeat({planner.slotCounts[i]}, auto)"
					>
						{#each planner.columns as col (col.key)}
							{#each planner.cells[col.key][i] as event, j (event.id)}
								{@const colors = colorsOf(event)}
								{@const time = chipTime(event, day.date)}
								<a
									href={eventHref(event.id)}
									data-sveltekit-reset="false"
									class="pointer-events-auto relative mx-1 block min-w-0 overflow-hidden rounded-md py-1 pr-1.5 pl-2.5 text-xs leading-snug text-slate-900 hover:brightness-95 dark:text-slate-100 dark:hover:brightness-125"
									style:grid-column={col.contentTrack - 1}
									style:grid-row={planner.cellRows[col.key][i][j] + 1}
									style:background={eventBackground(colors, 22)}
									title={event.title}
								>
									<span class="absolute inset-y-0 left-0 w-1" style:background={stripe(colors)}
									></span>
									{#if time}<span class="font-semibold tabular-nums">{time}</span>{/if}
									<span class="line-clamp-3 break-words">{event.title}</span>
								</a>
							{/each}
						{/each}
					</div>
				{/if}
			{/each}

			<!-- Mehrtägige Termine als senkrechte Balken -->
			{#each planner.bars as bar (bar.columnKey + bar.event.id)}
				{@const colors = colorsOf(bar.event)}
				<a
					href={eventHref(bar.event.id)}
					data-sveltekit-reset="false"
					class={[
						'relative z-[5] mx-px my-1 flex items-start justify-center overflow-hidden border-2 py-1.5 text-xs font-medium text-slate-900 hover:brightness-95 dark:text-slate-100 dark:hover:brightness-125',
						bar.clippedStart ? 'mt-0 rounded-t-none border-t-0' : 'rounded-t-full',
						bar.clippedEnd ? 'mb-0 rounded-b-none border-b-0' : 'rounded-b-full'
					]}
					style:grid-row="{contentRow(bar.startIndex)} / {contentRow(bar.endIndex) + 1}"
					style:grid-column={bar.track}
					style:background={eventBackground(colors, 30, 'to bottom')}
					style:border-color={tint(colors[0], 70)}
					title={bar.event.title}
				>
					<!-- absolut, damit lange Titel die Zeilenhöhe nicht vergrößern -->
					<span class="absolute inset-0 flex justify-center overflow-hidden py-1.5">
						<span
							class="max-h-full overflow-hidden text-ellipsis whitespace-nowrap [writing-mode:vertical-rl]"
						>
							{bar.event.title}
						</span>
					</span>
				</a>
			{/each}

			<!-- Termine aller Personen als durchgehender Balken über die Zeile -->
			{#each planner.bands as bands, i (i)}
				{#if bands.length > 0}
					<div
						class="relative z-[6] flex flex-col gap-1 px-1 pt-1"
						style:grid-row={bandRow(i)}
						style:grid-column={bandColumn}
					>
						{#each bands as band (band.event.id)}
							{@const time = chipTime(band.event, planner.days[i].date)}
							<a
								href={eventHref(band.event.id)}
								data-sveltekit-reset="false"
								class={[
									'flex items-baseline gap-1.5 border-y border-slate-300/70 bg-white px-2 py-1 text-xs leading-snug text-slate-900 shadow-sm hover:brightness-95 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100 dark:hover:brightness-125',
									band.continuesBefore ? 'rounded-l-none border-l-0' : 'rounded-l-md border-l',
									band.continuesAfter ? 'rounded-r-none border-r-0' : 'rounded-r-md border-r'
								]}
								style:background-image={eventBackground(allColors, 30)}
								title={band.event.title}
							>
								{#if band.continuesBefore}<span aria-hidden="true">…</span>{/if}
								{#if time}<span class="font-semibold tabular-nums">{time}</span>{/if}
								<span class="truncate font-medium">{band.event.title}</span>
								<span class="ml-auto shrink-0 text-[0.625rem] text-slate-600 dark:text-slate-300">
									alle
								</span>
							</a>
						{/each}
					</div>
				{/if}
			{/each}
		</div>
	</div>
</div>
<!-- eslint-enable svelte/no-navigation-without-resolve -->

/**
 * Layout des Monatsplaners (Zeilen = Tage, Spalten = Personen + „Familie“).
 * Reine Funktionen ohne DOM, damit sie sich testen lassen.
 *
 * Aufbau des CSS-Grids:
 * - Spur 1 ist die Datumsspalte. Jede Personen-/Familienspalte besteht aus
 *   `laneCount` schmalen Spuren für mehrtägige Balken plus einer Inhaltsspur
 *   für eintägige Termine. So überlappen Balken und Termine nie.
 * - Zeile 1 ist der Kopf. Jeder Tag hat zwei Zeilen: eine „Band“-Zeile für
 *   Termine aller Personen (durchgehender Balken über die Zeile, meist leer)
 *   und eine Inhaltszeile. Mehrtägige Balken laufen von der Inhaltszeile des
 *   ersten bis zur Inhaltszeile des letzten Tags.
 */
import { holidaysInMonth } from './holidays.ts';
import { schoolHolidayOn, showsSchoolHolidayName, type SchoolHoliday } from './school-holidays.ts';
import type { CalendarEvent } from './types.ts';

/** Schlüssel der Spalte „Familie“ (Termine ohne Personen-Zuordnung). */
export const FAMILY_KEY = 'familie';

const MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;

export interface PlannerDay {
	/** "YYYY-MM-DD" */
	date: string;
	/** Tag im Monat (1–31). */
	day: number;
	/** 0 = Sonntag … 6 = Samstag. */
	weekday: number;
	weekend: boolean;
	/** Name des Feiertags (Baden-Württemberg) oder null. */
	holiday: string | null;
	/** Schulferien (Baden-Württemberg), in denen der Tag liegt, oder null. */
	schoolHoliday: SchoolHoliday | null;
	today: boolean;
}

/** Gültiger Monat "YYYY-MM" aus dem Query-Parameter, sonst der Monat von `today`. */
export function parseMonth(value: string | null | undefined, today: string): string {
	if (value && MONTH_RE.test(value)) {
		const year = Number(value.slice(0, 4));
		if (year >= 1970 && year <= 2200) return value;
	}
	return today.slice(0, 7);
}

/** Monat um `delta` Monate verschieben. */
export function shiftMonth(month: string, delta: number): string {
	const year = Number(month.slice(0, 4));
	const index = year * 12 + Number(month.slice(5, 7)) - 1 + delta;
	return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
}

function daysInMonth(month: string): number {
	return new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
}

/** Erster und letzter Tag des Monats ("YYYY-MM-DD"). */
export function monthRange(month: string): { from: string; to: string } {
	return { from: `${month}-01`, to: `${month}-${String(daysInMonth(month)).padStart(2, '0')}` };
}

/** Alle Tage des Monats mit Wochenende, Feiertag, Schulferien und „heute“. */
export function monthDays(month: string, today: string): PlannerDay[] {
	const year = Number(month.slice(0, 4));
	const m = Number(month.slice(5, 7));
	const holidays = holidaysInMonth(year, m);
	return Array.from({ length: daysInMonth(month) }, (_, i) => {
		const date = `${month}-${String(i + 1).padStart(2, '0')}`;
		const weekday = new Date(Date.UTC(year, m - 1, i + 1)).getUTCDay();
		return {
			date,
			day: i + 1,
			weekday,
			weekend: weekday === 0 || weekday === 6,
			holiday: holidays.get(date) ?? null,
			schoolHoliday: schoolHolidayOn(date),
			today: date === today
		};
	});
}

/** Zugeordnete, noch existierende Personen eines Termins in der Reihenfolge von `personIds`. */
export function assignedPersons(event: CalendarEvent, personIds: readonly string[]): string[] {
	const set = new Set(event.personIds);
	return personIds.filter((id) => set.has(id));
}

/** Liegt der Termin bei allen Personen (mindestens zwei)? */
export function isAllPersons(event: CalendarEvent, personIds: readonly string[]): boolean {
	return personIds.length >= 2 && assignedPersons(event, personIds).length === personIds.length;
}

/**
 * Termin mit Uhrzeit, der über Mitternacht in den Folgetag läuft und kürzer als
 * 24 Stunden ist (z. B. 22:00–06:00). Wird wie ein eintägiger Termin gezeigt.
 */
export function isOvernight(event: CalendarEvent): boolean {
	if (event.allDay || !event.startTime || !event.endTime) return false;
	const [y, m, d] = event.startDate.split('-').map(Number);
	const next = new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
	return event.endDate === next && event.endTime <= event.startTime;
}

/** Sortierung innerhalb eines Tages: ganztägig zuerst, dann nach Beginn, dann Titel. */
export function compareEvents(a: CalendarEvent, b: CalendarEvent): number {
	if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
	const t = (a.startTime ?? '').localeCompare(b.startTime ?? '');
	if (t !== 0) return t;
	return a.title.localeCompare(b.title, 'de') || a.id.localeCompare(b.id);
}

/** Termine, die den Tag `date` berühren, sortiert. */
export function eventsOnDay(events: readonly CalendarEvent[], date: string): CalendarEvent[] {
	return events.filter((e) => e.startDate <= date && e.endDate >= date).sort(compareEvents);
}

export interface PlannerColumn {
	/** Personen-ID oder FAMILY_KEY. */
	key: string;
	personId: string | null;
	/** Anzahl paralleler Spuren für mehrtägige Balken. */
	laneCount: number;
	/** Erste Grid-Spur der Spalte (1-basiert, Spur 1 = Datum). */
	firstTrack: number;
	/** Spur für eintägige Termine (= letzte Spur der Spalte). */
	contentTrack: number;
}

export interface PlannerBar {
	event: CalendarEvent;
	columnKey: string;
	/** 0-basiert, innerhalb der Spalte. */
	lane: number;
	/** Grid-Spur des Balkens. */
	track: number;
	/** Index des ersten/letzten sichtbaren Tags (0-basiert). */
	startIndex: number;
	endIndex: number;
	/** Beginnt vor bzw. endet nach dem Monat. */
	clippedStart: boolean;
	clippedEnd: boolean;
}

export interface PlannerBand {
	event: CalendarEvent;
	/** Termin lief schon am Vortag bzw. läuft am Folgetag weiter. */
	continuesBefore: boolean;
	continuesAfter: boolean;
}

export interface Planner {
	days: PlannerDay[];
	columns: PlannerColumn[];
	/** Anzahl Grid-Spuren insgesamt (inklusive Datumsspalte). */
	trackCount: number;
	/** Eintägige Termine: cells[columnKey][dayIndex]. */
	cells: Record<string, CalendarEvent[][]>;
	/**
	 * Zeile (0-basiert) jedes Termins aus `cells` innerhalb seines Tages, gleiche Reihenfolge
	 * wie `cells`. Termine mit gleicher Uhrzeit stehen in allen Spalten in derselben Zeile.
	 */
	cellRows: Record<string, number[][]>;
	/** Anzahl der Termin-Zeilen je Tag (über alle Spalten). */
	slotCounts: number[];
	/** Mehrtägige Termine als senkrechte Balken. */
	bars: PlannerBar[];
	/** Termine aller Personen je Tag (durchgehender Balken über die Zeile). */
	bands: PlannerBand[][];
}

/**
 * Zeitschlüssel eines Eintrags an einem Tag: ganztägige zuerst (''), sonst die angezeigte
 * Beginnzeit; Termine, die vom Vortag hereinlaufen, stehen am Anfang des Tages.
 */
export function slotKey(event: CalendarEvent, date: string): string {
	if (event.allDay || !event.startTime) return '';
	return date === event.startDate ? event.startTime : '00:00';
}

/**
 * Ordnet die eintägigen Termine eines Tages Zeilen zu, sodass gleiche Uhrzeiten in allen
 * Spalten auf derselben Höhe stehen. Jede Uhrzeit bekommt so viele Zeilen, wie die Spalte
 * mit den meisten Terminen zu dieser Uhrzeit braucht.
 * @param dayCells Termine je Spalte, sortiert (compareEvents).
 */
export function alignSlots(
	dayCells: Record<string, readonly CalendarEvent[]>,
	date: string
): { rows: Record<string, number[]>; count: number } {
	const needed = new Map<string, number>();
	for (const events of Object.values(dayCells)) {
		const perKey = new Map<string, number>();
		for (const e of events) {
			const k = slotKey(e, date);
			perKey.set(k, (perKey.get(k) ?? 0) + 1);
		}
		for (const [k, n] of perKey) needed.set(k, Math.max(needed.get(k) ?? 0, n));
	}
	const offsets = new Map<string, number>();
	let count = 0;
	for (const k of [...needed.keys()].sort()) {
		offsets.set(k, count);
		count += needed.get(k) ?? 0;
	}
	const rows: Record<string, number[]> = {};
	for (const [col, events] of Object.entries(dayCells)) {
		const used = new Map<string, number>();
		rows[col] = events.map((e) => {
			const k = slotKey(e, date);
			const n = used.get(k) ?? 0;
			used.set(k, n + 1);
			return (offsets.get(k) ?? 0) + n;
		});
	}
	return { rows, count };
}

/** Grid-Zeile der Band-Zeile von Tag `dayIndex`. */
export function bandRow(dayIndex: number): number {
	return 2 + 2 * dayIndex;
}

/** Grid-Zeile der Inhaltszeile von Tag `dayIndex`. */
export function contentRow(dayIndex: number): number {
	return 3 + 2 * dayIndex;
}

/**
 * Rechnet die Termine eines Monats in das Planer-Layout um.
 * @param personIds Personen in Spaltenreihenfolge.
 */
export function buildPlanner(
	month: string,
	today: string,
	personIds: readonly string[],
	events: readonly CalendarEvent[]
): Planner {
	const days = monthDays(month, today);
	const { from, to } = monthRange(month);
	const keys = [...personIds, FAMILY_KEY];
	const dayIndex = (date: string) => Number(date.slice(8, 10)) - 1;

	const cells: Record<string, CalendarEvent[][]> = {};
	for (const key of keys) cells[key] = days.map(() => []);
	const bands: PlannerBand[][] = days.map(() => []);
	type PendingBar = Omit<PlannerBar, 'lane' | 'track'>;
	const pendingBars: Record<string, PendingBar[]> = Object.fromEntries(keys.map((k) => [k, []]));

	for (const event of events) {
		if (event.endDate < from || event.startDate > to || event.endDate < event.startDate) continue;
		const clippedStart = event.startDate < from;
		const clippedEnd = event.endDate > to;
		let startIndex = clippedStart ? 0 : dayIndex(event.startDate);
		let endIndex = clippedEnd ? days.length - 1 : dayIndex(event.endDate);
		// Über Mitternacht (Spätdienst, Silvester): ein Eintrag am Starttag statt Balken.
		if (isOvernight(event)) endIndex = startIndex = clippedStart ? endIndex : startIndex;

		if (isAllPersons(event, personIds)) {
			for (let i = startIndex; i <= endIndex; i++) {
				bands[i].push({
					event,
					continuesBefore: i > startIndex || clippedStart,
					continuesAfter: i < endIndex || clippedEnd
				});
			}
			continue;
		}

		const persons = assignedPersons(event, personIds);
		const columnKeys = persons.length > 0 ? persons : [FAMILY_KEY];
		for (const key of columnKeys) {
			if (startIndex === endIndex) {
				// Auch ein mehrtägiger Termin, von dem nur ein Tag im Monat liegt, ist hier ein Eintrag.
				cells[key][startIndex].push(event);
			} else {
				pendingBars[key].push({
					event,
					columnKey: key,
					startIndex,
					endIndex,
					clippedStart,
					clippedEnd
				});
			}
		}
	}

	for (const list of Object.values(cells)) for (const day of list) day.sort(compareEvents);

	// Gleiche Uhrzeiten über alle Spalten auf gleiche Höhe bringen.
	const cellRows: Record<string, number[][]> = {};
	for (const key of keys) cellRows[key] = days.map(() => []);
	const slotCounts = days.map((day, i) => {
		const dayCells = Object.fromEntries(keys.map((key) => [key, cells[key][i]]));
		const { rows, count } = alignSlots(dayCells, day.date);
		for (const key of keys) cellRows[key][i] = rows[key];
		return count;
	});
	for (const day of bands) day.sort((a, b) => compareEvents(a.event, b.event));

	// Spuren vergeben (Intervall-Färbung, gierig nach Beginn) und Spalten anordnen.
	const columns: PlannerColumn[] = [];
	const bars: PlannerBar[] = [];
	let track = 2;
	for (const key of keys) {
		const sorted = pendingBars[key].sort(
			(a, b) =>
				a.startIndex - b.startIndex || b.endIndex - a.endIndex || compareEvents(a.event, b.event)
		);
		const laneEnds: number[] = [];
		const laneOf = sorted.map((bar) => {
			let lane = laneEnds.findIndex((end) => end < bar.startIndex);
			if (lane === -1) lane = laneEnds.length;
			laneEnds[lane] = bar.endIndex;
			return lane;
		});
		const firstTrack = track;
		sorted.forEach((bar, i) =>
			bars.push({ ...bar, lane: laneOf[i], track: firstTrack + laneOf[i] })
		);
		columns.push({
			key,
			personId: key === FAMILY_KEY ? null : key,
			laneCount: laneEnds.length,
			firstTrack,
			contentTrack: firstTrack + laneEnds.length
		});
		track = firstTrack + laneEnds.length + 1;
	}

	return { days, columns, trackCount: track - 1, cells, cellRows, slotCounts, bars, bands };
}

/**
 * Tag, zu dem der Planer beim Öffnen scrollt: heute – oder der Beginn eines Balkens,
 * der heute noch läuft (höchstens `maxBack` Tage früher), damit dessen Titel sichtbar ist.
 * -1, wenn heute nicht im Monat liegt.
 */
export function scrollAnchorIndex(planner: Planner, maxBack = 3): number {
	const today = planner.days.findIndex((d) => d.today);
	if (today < 0) return -1;
	let anchor = today;
	for (const bar of planner.bars) {
		if (bar.startIndex <= today && bar.endIndex >= today) anchor = Math.min(anchor, bar.startIndex);
	}
	return Math.max(anchor, today - maxBack);
}

/** Spur- und Zeilenvorlagen des CSS-Grids sowie die Spuren des Bands über alle Personen. */
export interface PlannerTemplate {
	/** `grid-template-columns`: Datum, je Spalte die Balkenspuren und die Inhaltsspur, ggf. Essen. */
	columns: string;
	/** `grid-template-rows`: leere Kopfzeile, dann je Tag Band- und Inhaltszeile. */
	rows: string;
	/** `grid-column` des Bands: von der ersten bis zur letzten Personenspalte. */
	bandColumn: string;
}

export function plannerTemplate(planner: Planner, withMeals: boolean): PlannerTemplate {
	const columns = [
		'4rem',
		...planner.columns.flatMap((c) => [
			...Array.from({ length: c.laneCount }, () => '1.375rem'),
			c.personId ? 'minmax(6.25rem, 1fr)' : 'minmax(5.75rem, 1fr)'
		]),
		...(withMeals ? ['minmax(6.25rem, 1fr)'] : [])
	].join(' ');
	const rows = [
		// Zeile 1 ist die (ausgelagerte) Kopfzeile und bleibt im Körper leer.
		'0',
		// Tage mit Band brauchen keine Mindesthöhe in der Inhaltszeile.
		...planner.bands.flatMap((b) => [
			'auto',
			b.length ? 'minmax(0.25rem, auto)' : 'minmax(2.5rem, auto)'
		])
	].join(' ');
	const personColumns = planner.columns.filter((c) => c.personId);
	const bandColumn = personColumns.length
		? `${personColumns[0].firstTrack} / ${personColumns[personColumns.length - 1].contentTrack + 1}`
		: '2 / 3';
	return { columns, rows, bandColumn };
}

/**
 * Tage der Listenansicht: nur mit Terminen, heute, Feiertage und Schulferien, deren Name an
 * diesem Tag erscheint.
 */
export function listDays(
	days: readonly PlannerDay[],
	events: readonly CalendarEvent[]
): { day: PlannerDay; events: CalendarEvent[] }[] {
	const monthStart = days[0]?.date ?? '';
	return days
		.map((day) => ({ day, events: eventsOnDay(events, day.date) }))
		.filter(
			(r) =>
				r.events.length > 0 ||
				r.day.today ||
				r.day.holiday ||
				(r.day.schoolHoliday && showsSchoolHolidayName(r.day.date, r.day.schoolHoliday, monthStart))
		);
}

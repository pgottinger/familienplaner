/**
 * Layout der klassischen Monatsansicht (Wochenraster Mo–So). Reine Funktionen ohne DOM.
 *
 * Jede Woche ist ein eigenes Raster mit 7 Spalten und `maxRows` Terminzeilen:
 * - Ganztägige und mehrtägige Termine sind Balken über die Tage der Woche
 *   (an Wochengrenzen umgebrochen) und bekommen Spuren (Zeilen) bei Überlappung.
 * - Termine mit Uhrzeit füllen danach die freien Zeilen ihres Tages.
 *   Termine über Mitternacht zählen wie im Plan nur zum Starttag.
 * - Passt ein Tag nicht in `maxRows` Zeilen, zeigt die letzte Zeile „+N“.
 */
import { compareEvents, isOvernight } from './grid.ts';
import { holidaysInYear } from './holidays.ts';
import { schoolHolidayOn, type SchoolHoliday } from './school-holidays.ts';
import type { CalendarEvent } from './types.ts';

const DAY_MS = 86_400_000;

function toMs(date: string): number {
	return Date.UTC(
		Number(date.slice(0, 4)),
		Number(date.slice(5, 7)) - 1,
		Number(date.slice(8, 10))
	);
}

function toDate(ms: number): string {
	return new Date(ms).toISOString().slice(0, 10);
}

/** Datum um `days` Tage verschieben. */
export function addDays(date: string, days: number): string {
	return toDate(toMs(date) + days * DAY_MS);
}

/** Wochentag 0 = Montag … 6 = Sonntag. */
export function weekdayMon(date: string): number {
	return (new Date(toMs(date)).getUTCDay() + 6) % 7;
}

/** ISO-Kalenderwoche (Woche mit dem Donnerstag des Jahres). */
export function isoWeek(date: string): number {
	const thursday = toMs(date) + (3 - weekdayMon(date)) * DAY_MS;
	const yearStart = Date.UTC(new Date(thursday).getUTCFullYear(), 0, 1);
	return 1 + Math.floor((thursday - yearStart) / DAY_MS / 7);
}

/** Sichtbarer Bereich: Montag vor dem 1. bis Sonntag nach dem Monatsletzten. */
export function monthViewRange(month: string): { from: string; to: string } {
	const first = `${month}-01`;
	const next = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 1));
	const last = toDate(next.getTime() - DAY_MS);
	return { from: addDays(first, -weekdayMon(first)), to: addDays(last, 6 - weekdayMon(last)) };
}

export interface MonthDay {
	date: string;
	day: number;
	/** 0 = Montag … 6 = Sonntag. */
	weekday: number;
	/** Gehört zum angezeigten Monat (sonst ausgegraut). */
	inMonth: boolean;
	today: boolean;
	weekend: boolean;
	holiday: string | null;
	/** Schulferien (Baden-Württemberg), in denen der Tag liegt, oder null. */
	schoolHoliday: SchoolHoliday | null;
	/** Anzahl Termine an diesem Tag (für den Link zur Tagesübersicht). */
	eventCount: number;
}

export interface MonthBar {
	event: CalendarEvent;
	/** Erster Tag in der Woche (0–6) und Länge in Tagen. */
	start: number;
	span: number;
	/** Zeile (0-basiert) unter der Tageszahl. */
	row: number;
	/** Termin läuft schon vorher bzw. geht danach weiter (Pfeil statt runder Ecke). */
	continuesBefore: boolean;
	continuesAfter: boolean;
}

export interface MonthChip {
	event: CalendarEvent;
	day: number;
	row: number;
}

export interface MonthMore {
	day: number;
	date: string;
	/** Anzahl nicht angezeigter Termine. */
	count: number;
}

export interface MonthWeek {
	/** ISO-Kalenderwoche. */
	kw: number;
	days: MonthDay[];
	bars: MonthBar[];
	chips: MonthChip[];
	/** „+N“-Hinweise, jeweils in Zeile `maxRows - 1`. */
	more: MonthMore[];
}

export interface MonthView {
	from: string;
	to: string;
	maxRows: number;
	weeks: MonthWeek[];
}

/** Als Balken (ganztägig oder mehrtägig, nicht über Mitternacht)? */
export function isBarEvent(event: CalendarEvent): boolean {
	if (isOvernight(event)) return false;
	return event.allDay || event.startDate !== event.endDate;
}

export function buildMonthView(
	month: string,
	today: string,
	events: readonly CalendarEvent[],
	maxRows: number
): MonthView {
	const { from, to } = monthViewRange(month);
	const years = new Set([from.slice(0, 4), to.slice(0, 4)]);
	const holidays = new Map<string, string>();
	for (const y of years) for (const [d, n] of holidaysInYear(Number(y))) holidays.set(d, n);

	const sorted = [...events]
		.filter((e) => e.endDate >= from && e.startDate <= to && e.endDate >= e.startDate)
		.sort(
			(a, b) =>
				a.startDate.localeCompare(b.startDate) ||
				b.endDate.localeCompare(a.endDate) ||
				compareEvents(a, b)
		);

	const weeks: MonthWeek[] = [];
	for (let monday = from; monday <= to; monday = addDays(monday, 7)) {
		const sunday = addDays(monday, 6);
		const dates = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
		const indexOf = (date: string) => Math.round((toMs(date) - toMs(monday)) / DAY_MS);

		// Spuren für Balken (gierig nach Beginn, längere zuerst).
		type Pending = {
			event: CalendarEvent;
			start: number;
			end: number;
			before: boolean;
			after: boolean;
		};
		const pendingBars: Pending[] = [];
		const timed: CalendarEvent[][] = dates.map(() => []);
		for (const event of sorted) {
			if (event.endDate < monday || event.startDate > sunday) continue;
			if (isBarEvent(event)) {
				pendingBars.push({
					event,
					start: event.startDate < monday ? 0 : indexOf(event.startDate),
					end: event.endDate > sunday ? 6 : indexOf(event.endDate),
					before: event.startDate < monday,
					after: event.endDate > sunday
				});
			} else {
				// Über Mitternacht: Starttag; liegt der vor dem Bereich, dann der Endtag.
				const date = event.startDate >= from ? event.startDate : event.endDate;
				if (date >= monday && date <= sunday) timed[indexOf(date)].push(event);
			}
		}
		pendingBars.sort((a, b) => a.start - b.start || b.end - b.start - (a.end - a.start));
		const used: boolean[][] = dates.map(() => []);
		const barRows = pendingBars.map((bar) => {
			let row = 0;
			while (dates.slice(bar.start, bar.end + 1).some((_, k) => used[bar.start + k][row])) row++;
			for (let d = bar.start; d <= bar.end; d++) used[d][row] = true;
			return row;
		});

		// Termine mit Uhrzeit in die freien Zeilen ihres Tages.
		const chipRows: { event: CalendarEvent; day: number; row: number }[] = [];
		timed.forEach((list, day) => {
			list.sort(compareEvents);
			let row = 0;
			for (const event of list) {
				while (used[day][row]) row++;
				used[day][row] = true;
				chipRows.push({ event, day, row });
			}
		});

		// Überlauf: Tage, die mehr als maxRows Zeilen brauchen, zeigen maxRows-1 Zeilen + „+N“.
		const limit = used.map((rows) => (rows.length > maxRows ? maxRows - 1 : maxRows));
		const hidden = dates.map(() => 0);

		const bars: MonthBar[] = [];
		pendingBars.forEach((bar, i) => {
			const row = barRows[i];
			// In sichtbare, zusammenhängende Stücke zerlegen.
			let pieceStart = -1;
			for (let d = bar.start; d <= bar.end + 1; d++) {
				const visible = d <= bar.end && row < limit[d];
				if (d <= bar.end && !visible) hidden[d]++;
				if (visible && pieceStart < 0) pieceStart = d;
				if (!visible && pieceStart >= 0) {
					bars.push({
						event: bar.event,
						start: pieceStart,
						span: d - pieceStart,
						row,
						continuesBefore: pieceStart > bar.start || bar.before,
						continuesAfter: d - 1 < bar.end || bar.after
					});
					pieceStart = -1;
				}
			}
		});
		const chips: MonthChip[] = [];
		for (const chip of chipRows) {
			if (chip.row < limit[chip.day]) chips.push(chip);
			else hidden[chip.day]++;
		}

		const counts = dates.map((_, d) => timed[d].length);
		for (const bar of pendingBars) for (let d = bar.start; d <= bar.end; d++) counts[d]++;

		weeks.push({
			kw: isoWeek(monday),
			days: dates.map((date, i) => ({
				date,
				day: Number(date.slice(8, 10)),
				weekday: i,
				inMonth: date.startsWith(month),
				today: date === today,
				weekend: i >= 5,
				holiday: holidays.get(date) ?? null,
				schoolHoliday: schoolHolidayOn(date),
				eventCount: counts[i]
			})),
			bars,
			chips,
			more: hidden.flatMap((count, day) => (count > 0 ? [{ day, date: dates[day], count }] : []))
		});
	}
	return { from, to, maxRows, weeks };
}

/** `clip-path` eines Balkens: Pfeilspitze an Kanten, an denen der Termin weitergeht. */
export function barClipPath(
	bar: Pick<MonthBar, 'continuesBefore' | 'continuesAfter'>
): string | undefined {
	if (!bar.continuesBefore && !bar.continuesAfter) return undefined;
	const a = '5px';
	const left = bar.continuesBefore ? [`${a} 0`, `0 50%`, `${a} 100%`] : ['0 0', '0 100%'];
	const right = bar.continuesAfter
		? [`calc(100% - ${a}) 100%`, `100% 50%`, `calc(100% - ${a}) 0`]
		: ['100% 100%', '100% 0'];
	// Reihenfolge: oben links → unten links → unten rechts → oben rechts.
	return `polygon(${[...left, ...right].join(', ')})`;
}

/** Beginnzeit eines Termins, nur an seinem ersten Tag und nicht bei ganztägigen. */
export function startTimeOn(event: CalendarEvent, date: string): string {
	if (event.allDay || !event.startTime) return '';
	return date === event.startDate ? event.startTime : '';
}

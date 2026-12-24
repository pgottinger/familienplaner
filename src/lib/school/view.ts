/**
 * Anzeige des Stundenplans (Issue #66): Wochentage, Blättern und kurze Texte für die Seiten
 * unter /schule. Läuft auch im Browser.
 */
import { addDays, mondayOf, weekdayMon } from '../chores/periods.ts';
import type { SchoolDay } from './day.ts';

/** Montag bis Freitag der Woche, in der `date` liegt (Samstag/Sonntag: dieselbe Woche). */
export function schoolWeek(date: string): string[] {
	const monday = mondayOf(date);
	return [0, 1, 2, 3, 4].map((i) => addDays(monday, i));
}

/** Voriger (`-1`) bzw. nächster (`1`) Werktag Mo–Fr; Wochenenden werden übersprungen. */
export function stepWeekday(date: string, direction: 1 | -1): string {
	let d = addDays(date, direction);
	while (weekdayMon(d) >= 5) d = addDays(d, direction);
	return d;
}

/** "07:45" → "7:45". */
export function shortTime(time: string): string {
	return time.startsWith('0') ? time.slice(1) : time;
}

/** "07:45" und "08:30" → "7:45–8:30". */
export function timeRange(start: string, end: string): string {
	return `${shortTime(start)}–${shortTime(end)}`;
}

/** "2027-01-09" → "9.1." (kurz, für „Ferien bis …“). */
export function dayMonthShort(date: string): string {
	return `${Number(date.slice(8, 10))}.${Number(date.slice(5, 7))}.`;
}

/** "2026-09-14" → "14.09.2026". */
export function fullDate(date: string): string {
	return `${date.slice(8, 10)}.${date.slice(5, 7)}.${date.slice(0, 4)}`;
}

/**
 * Kurzer Hinweis für einen Tag ohne Unterricht, sonst null: „Wochenende“, „Weihnachtsferien
 * bis 9.1.“, Feiertagsname, Grund für „schulfrei“ oder „Kein Plan“.
 */
export function dayNotice(day: SchoolDay): string | null {
	switch (day.status) {
		case 'weekend':
			return 'Wochenende';
		case 'school_holiday':
			return `${day.label}${day.holidayUntil ? ` bis ${dayMonthShort(day.holidayUntil)}` : ''}`;
		case 'public_holiday':
			return `Feiertag: ${day.label}`;
		case 'off':
			return day.label ?? 'Schulfrei';
		case 'no_plan':
			return 'Kein Plan';
		default:
			return null;
	}
}

/** Gültigkeit eines Plans: „ab 14.09.2026“ oder „14.09.2026 – 31.01.2027“. */
export function validityLabel(validFrom: string, validTo: string | null): string {
	return validTo ? `${fullDate(validFrom)} – ${fullDate(validTo)}` : `ab ${fullDate(validFrom)}`;
}

/** Zustand eines Plans am Tag `today`: gilt jetzt, künftig oder abgelöst. */
export function planState(
	validFrom: string,
	validTo: string | null,
	today: string
): 'current' | 'future' | 'past' {
	if (validFrom > today) return 'future';
	if (validTo && validTo < today) return 'past';
	return 'current';
}

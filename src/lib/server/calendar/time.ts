/**
 * Zeitumrechnung für Google-Termine nach Europe/Berlin – ohne Bibliothek, nur Intl.
 */
import { TIME_ZONE } from '../todos/dates.ts';

export { TIME_ZONE };

/** Zeitangabe wie in der Google Calendar API (`start` / `end` eines Termins). */
export interface GoogleTime {
	/** Ganztägig: "YYYY-MM-DD" (bei `end` exklusiv). */
	date?: string;
	/** Mit Uhrzeit: RFC 3339, normalerweise mit Offset. */
	dateTime?: string;
	/** IANA-Zeitzone; nur nötig, wenn `dateTime` keinen Offset hat. */
	timeZone?: string;
}

/** Lage eines Termins in Berlin, wie sie die Oberfläche braucht. */
export interface LocalSpan {
	allDay: boolean;
	startDate: string;
	/** Letzter Tag, inklusive. */
	endDate: string;
	startTime: string | null;
	endTime: string | null;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const OFFSET_RE = /(Z|[+-]\d{2}:?\d{2})$/i;
const LOCAL_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/;

const formatters = new Map<string, Intl.DateTimeFormat>();
function formatter(timeZone: string): Intl.DateTimeFormat {
	let f = formatters.get(timeZone);
	if (!f) {
		f = new Intl.DateTimeFormat('en-CA', {
			timeZone,
			year: 'numeric',
			month: '2-digit',
			day: '2-digit',
			hour: '2-digit',
			minute: '2-digit',
			second: '2-digit',
			hourCycle: 'h23'
		});
		formatters.set(timeZone, f);
	}
	return f;
}

function wallParts(instant: Date, timeZone: string) {
	const p = Object.fromEntries(
		formatter(timeZone)
			.formatToParts(instant)
			.map((x) => [x.type, x.value])
	);
	return {
		date: `${p.year}-${p.month}-${p.day}`,
		time: `${p.hour}:${p.minute}`,
		// Wandzeit als „UTC-Millisekunden“ (für Offset-Berechnung)
		wallMs: Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second)
	};
}

/** Datum ("YYYY-MM-DD") und Uhrzeit ("HH:MM") eines Zeitpunkts in Berlin. */
export function berlinDateTime(instant: Date): { date: string; time: string } {
	const { date, time } = wallParts(instant, TIME_ZONE);
	return { date, time };
}

/** "YYYY-MM-DD" ± n Tage. */
export function addDays(date: string, days: number): string {
	const [y, m, d] = date.split('-').map(Number);
	return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/**
 * Zeitpunkt einer Wandzeit ("YYYY-MM-DDTHH:MM[:SS]") in einer Zeitzone.
 * Zwei Durchläufe, damit auch Tage mit Zeitumstellung stimmen.
 */
export function zonedTimeToInstant(local: string, timeZone: string = TIME_ZONE): Date {
	const m = LOCAL_RE.exec(local);
	if (!m) throw new Error(`Ungültige Zeitangabe: ${local}`);
	const wall = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] ?? 0));
	let guess = wall;
	for (let i = 0; i < 2; i++) {
		const offset = wallParts(new Date(guess), timeZone).wallMs - guess;
		guess = wall - offset;
	}
	return new Date(guess);
}

/** Zeitpunkt eines `dateTime` von Google (mit Offset oder Wandzeit in `timeZone`). */
function toInstant(t: GoogleTime): Date | null {
	if (!t.dateTime) return null;
	if (OFFSET_RE.test(t.dateTime)) {
		const d = new Date(t.dateTime);
		return Number.isNaN(d.getTime()) ? null : d;
	}
	try {
		return zonedTimeToInstant(t.dateTime, t.timeZone || TIME_ZONE);
	} catch {
		return null;
	}
}

/**
 * Rechnet Beginn/Ende eines Google-Termins in Berliner Kalendertage um.
 * - Ganztägig: Googles `end.date` ist exklusiv → letzter Tag = Vortag.
 * - Mit Uhrzeit: letzter Tag = Tag des Endes; endet der Termin genau um 00:00,
 *   zählt der neue Tag nicht mehr mit (Ende „00:00“ am Vortag).
 * Liefert null bei unbrauchbaren Angaben.
 */
export function toLocalSpan(start: GoogleTime, end: GoogleTime | undefined): LocalSpan | null {
	if (start.date) {
		if (!DATE_RE.test(start.date)) return null;
		const endExclusive = end?.date && DATE_RE.test(end.date) ? end.date : addDays(start.date, 1);
		const last = addDays(endExclusive, -1);
		return {
			allDay: true,
			startDate: start.date,
			endDate: last < start.date ? start.date : last,
			startTime: null,
			endTime: null
		};
	}
	const s = toInstant(start);
	if (!s) return null;
	const e = (end && toInstant(end)) || s;
	const from = berlinDateTime(s);
	const to = berlinDateTime(e < s ? s : e);
	let endDate = to.date;
	if (to.time === '00:00' && e > s) endDate = addDays(to.date, -1);
	if (endDate < from.date) endDate = from.date;
	return {
		allDay: false,
		startDate: from.date,
		endDate,
		startTime: from.time,
		endTime: to.time
	};
}

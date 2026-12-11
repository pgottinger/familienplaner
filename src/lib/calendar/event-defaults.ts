/**
 * Vorbelegung und Mitführen von Datum/Uhrzeit im Formular „Neuer Termin“.
 * Reine Funktionen (laufen auf Server und im Browser).
 */
import type { NewCalendarEvent } from './types.ts';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

function dateMs(date: string): number {
	return Date.UTC(
		Number(date.slice(0, 4)),
		Number(date.slice(5, 7)) - 1,
		Number(date.slice(8, 10))
	);
}

/** Gültiges Datum "YYYY-MM-DD"? */
export function isDate(value: string | null | undefined): value is string {
	if (!value || !DATE_RE.test(value)) return false;
	return new Date(dateMs(value)).toISOString().slice(0, 10) === value;
}

/** Gültige Uhrzeit "HH:MM"? */
export function isTime(value: string | null | undefined): value is string {
	return !!value && TIME_RE.test(value);
}

export function addDaysTo(date: string, days: number): string {
	return new Date(dateMs(date) + days * 86_400_000).toISOString().slice(0, 10);
}

export function daysFrom(from: string, to: string): number {
	return Math.round((dateMs(to) - dateMs(from)) / 86_400_000);
}

function minutes(time: string): number {
	return Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
}

function formatMinutes(total: number): string {
	const m = Math.max(0, Math.min(total, 23 * 60 + 59));
	return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

const berlinHour = new Intl.DateTimeFormat('en-GB', {
	timeZone: 'Europe/Berlin',
	hour: '2-digit',
	hourCycle: 'h23'
});

/** Nächste volle Stunde in Berlin ("HH:00"), höchstens 23:00. */
export function nextFullHour(now: Date): string {
	const hour = Number(berlinHour.format(now));
	return `${String(Math.min(hour + 1, 23)).padStart(2, '0')}:00`;
}

/** Ende eine Stunde nach `start`, höchstens 23:59. */
export function oneHourLater(start: string): string {
	return formatMinutes(minutes(start) + 60);
}

/**
 * Neue Endzeit, wenn sich die Startzeit ändert: die bisherige Dauer bleibt erhalten
 * (am selben Tag, höchstens bis 23:59). Ungültige Eingaben → Ende unverändert.
 */
export function shiftEndTime(oldStart: string, oldEnd: string, newStart: string): string {
	if (!isTime(oldStart) || !isTime(oldEnd) || !isTime(newStart)) return oldEnd;
	const duration = Math.max(0, minutes(oldEnd) - minutes(oldStart));
	return formatMinutes(minutes(newStart) + duration);
}

/** Neues Enddatum, wenn sich das Startdatum ändert: Anzahl Tage bleibt erhalten. */
export function shiftEndDate(oldStart: string, oldEnd: string, newStart: string): string {
	if (!isDate(oldStart) || !isDate(oldEnd) || !isDate(newStart)) return oldEnd;
	return addDaysTo(newStart, Math.max(0, daysFrom(oldStart, oldEnd)));
}

export type EventFormValues = Record<string, string | string[]>;

/** Vorbelegung: `datum` (sonst heute), optional eine Person, Start nächste volle Stunde. */
export function defaultEventValues(
	today: string,
	datum: string | null,
	personId: string | null,
	now: Date
): EventFormValues {
	const date = isDate(datum) ? datum : today;
	const start = nextFullHour(now);
	return {
		title: '',
		personIds: personId ? [personId] : [],
		startDate: date,
		endDate: date,
		startTime: start,
		endTime: oneHourLater(start),
		location: '',
		description: '',
		frequency: 'none',
		endType: 'never',
		untilDate: '',
		count: '10'
	};
}

/** Formularwerte (für das erneute Befüllen nach einem Fehler). */
export function formValues(form: FormData): EventFormValues {
	const values: EventFormValues = {};
	for (const key of new Set(form.keys())) {
		const all = form.getAll(key).filter((v): v is string => typeof v === 'string');
		values[key] = key === 'personIds' ? all : (all[0] ?? '');
	}
	values.personIds ??= [];
	return values;
}

/** Formularwerte aus einem vorhandenen Termin (zum Bearbeiten). */
export function eventToFormValues(event: NewCalendarEvent): EventFormValues {
	const { end } = event.recurrence;
	return {
		title: event.title,
		personIds: [...event.personIds],
		...(event.allDay ? { allDay: 'on' } : {}),
		startDate: event.startDate,
		endDate: event.endDate,
		startTime: event.startTime ?? '',
		endTime: event.endTime ?? '',
		location: event.location ?? '',
		description: event.description ?? '',
		frequency: event.recurrence.frequency,
		endType: end.type,
		untilDate: end.type === 'until' ? end.date : '',
		count: end.type === 'count' ? String(end.count) : '10'
	};
}

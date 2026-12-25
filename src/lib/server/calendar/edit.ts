/**
 * Bearbeiten von Terminen (reine Funktionen):
 * - Google-Termin → Formularwerte (`NewCalendarEvent`), inkl. RRULE → Wiederholung;
 * - Formularwerte → Body für `events.patch`.
 */
import type {
	NewCalendarEvent,
	NewEventRecurrence,
	RecurrenceFrequency
} from '../../calendar/types.ts';
import { assignPersons, parseTitlePrefix, type CalendarPerson } from './assign.ts';
import type { GoogleEvent, GoogleEventPatch } from './google.ts';
import { attendeeEmails } from './sync.ts';
import { TIME_ZONE, addDays, berlinDateTime } from '../../dates.ts';
import { toLocalSpan, zonedTimeToInstant } from './time.ts';
import { buildRecurrence, buildSummary } from './write.ts';

export const UNSUPPORTED_RECURRENCE =
	'Diese Wiederholung kann nur in Google Kalender geändert werden.';

const WEEKDAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const COUNT_MAX = 500;

function weekday(date: string): string {
	const [y, m, d] = date.split('-').map(Number);
	return WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

/** Zeilen außer RRULE (EXDATE, RDATE) bleiben beim Ändern der Serie erhalten. */
export function extraRecurrenceLines(recurrence: string[] | undefined): string[] {
	return (recurrence ?? []).filter((l) => !/^(RRULE|EXRULE):/i.test(l.trim()));
}

/**
 * Übersetzt die Wiederholung einer Serie in die Formen, die die App anbietet.
 * null = nicht darstellbar (z. B. mehrere Wochentage, INTERVAL=3, „3. Mittwoch“).
 * Regeln, die nur den Starttag wiederholen (Google setzt gern BYDAY=WE bei
 * wöchentlich), gelten als gleichwertig.
 *
 * `start` = Starttag und -zeit der Serie (Berlin), für BYDAY/BYMONTHDAY und UNTIL.
 */
export function parseRecurrence(
	recurrence: string[] | undefined,
	start: { date: string; time: string | null }
): NewEventRecurrence | null {
	const rules = (recurrence ?? []).filter((l) => /^(RRULE|EXRULE):/i.test(l.trim()));
	if (rules.length === 0) return { frequency: 'none', end: { type: 'never' } };
	if (rules.length > 1 || !/^RRULE:/i.test(rules[0].trim())) return null;

	const parts = new Map<string, string>();
	for (const p of rules[0].trim().slice(6).split(';')) {
		const [k, v] = p.split('=');
		if (!k || v === undefined) return null;
		parts.set(k.toUpperCase(), v.toUpperCase());
	}
	const freq = parts.get('FREQ');
	const interval = parts.get('INTERVAL') ?? '1';
	parts.delete('FREQ');
	parts.delete('INTERVAL');
	parts.delete('WKST'); // ohne Wirkung bei unseren Formen

	let frequency: RecurrenceFrequency;
	if (freq === 'DAILY' && interval === '1') frequency = 'daily';
	else if (freq === 'WEEKLY' && interval === '1') frequency = 'weekly';
	else if (freq === 'WEEKLY' && interval === '2') frequency = 'biweekly';
	else if (freq === 'MONTHLY' && interval === '1') frequency = 'monthly';
	else if (freq === 'YEARLY' && interval === '1') frequency = 'yearly';
	else return null;

	const [, month, day] = start.date.split('-');
	const byDay = parts.get('BYDAY');
	if (byDay !== undefined) {
		if ((frequency !== 'weekly' && frequency !== 'biweekly') || byDay !== weekday(start.date))
			return null;
		parts.delete('BYDAY');
	}
	const byMonthDay = parts.get('BYMONTHDAY');
	if (byMonthDay !== undefined) {
		if ((frequency !== 'monthly' && frequency !== 'yearly') || Number(byMonthDay) !== Number(day))
			return null;
		parts.delete('BYMONTHDAY');
	}
	const byMonth = parts.get('BYMONTH');
	if (byMonth !== undefined) {
		if (frequency !== 'yearly' || Number(byMonth) !== Number(month)) return null;
		parts.delete('BYMONTH');
	}

	const count = parts.get('COUNT');
	const until = parts.get('UNTIL');
	parts.delete('COUNT');
	parts.delete('UNTIL');
	if (parts.size > 0 || (count && until)) return null;

	if (count !== undefined) {
		const n = /^\d+$/.test(count) ? Number(count) : NaN;
		if (!(n >= 1 && n <= COUNT_MAX)) return null;
		return { frequency, end: { type: 'count', count: n } };
	}
	if (until !== undefined) {
		const date = parseUntil(until, start.time);
		if (!date || date < start.date) return null;
		return { frequency, end: { type: 'until', date } };
	}
	return { frequency, end: { type: 'never' } };
}

/**
 * UNTIL → letzter Tag (Berlin). Bei Terminen mit Uhrzeit: liegt der UNTIL-Zeitpunkt
 * an seinem Tag vor der Startzeit, zählt dieser Tag nicht mehr mit.
 */
function parseUntil(value: string, startTime: string | null): string | null {
	const d = /^(\d{4})(\d{2})(\d{2})$/.exec(value);
	if (d) return `${d[1]}-${d[2]}-${d[3]}`;
	const t = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/.exec(value);
	if (!t) return null;
	const local = `${t[1]}-${t[2]}-${t[3]}T${t[4]}:${t[5]}:${t[6]}`;
	const instant = t[7] ? new Date(`${local}Z`) : zonedTimeToInstant(local, TIME_ZONE);
	if (Number.isNaN(instant.getTime())) return null;
	const { date, time } = berlinDateTime(instant);
	return startTime && time < startTime ? addDays(date, -1) : date;
}

/**
 * Google-Termin → Formularwerte. Personen wie beim Lesen (Präfix, sonst Gäste).
 * Bei Terminen mit Uhrzeit ist `endDate` der Kalendertag des Endes (auch wenn es
 * genau 00:00 ist), damit das Formular den Termin unverändert wieder speichern kann.
 * `recurrence` null = Wiederholung nicht darstellbar.
 */
export function toEditable(
	event: GoogleEvent,
	persons: CalendarPerson[]
): { event: NewCalendarEvent; recurrence: NewEventRecurrence | null } | null {
	if (!event.start) return null;
	const span = toLocalSpan(event.start, event.end);
	if (!span) return null;
	const summary = event.summary ?? '';
	const { personIds } = assignPersons(summary, attendeeEmails(event), persons);
	// Titel ohne Präfix; leer bleibt leer (kein „(ohne Titel)“ im Formular).
	const title = parseTitlePrefix(summary, persons)?.title ?? summary.trim();
	let endDate = span.endDate;
	if (!span.allDay && event.end?.dateTime) {
		const end = toLocalSpan(event.end, event.end);
		if (end) endDate = end.startDate;
	}
	const recurrence = parseRecurrence(event.recurrence, {
		date: span.startDate,
		time: span.startTime
	});
	return {
		event: {
			title,
			personIds,
			allDay: span.allDay,
			startDate: span.startDate,
			endDate,
			startTime: span.startTime,
			endTime: span.endTime,
			location: event.location?.trim() || null,
			description: event.description?.trim() || null,
			recurrence: recurrence ?? { frequency: 'none', end: { type: 'never' } }
		},
		recurrence
	};
}

function sameSet(a: string[], b: string[]): boolean {
	return a.length === b.length && a.every((x) => b.includes(x));
}

/**
 * Neuer Titel beim Ändern:
 * - Personen und Titel unverändert → Originaltitel bleibt exakt (auch „[Anna, Ben] …“);
 * - Original ohne Präfix und Personen = bisherige Zuordnung (über Gäste oder „Familie“)
 *   → kein Präfix hinzufügen, nur den Titel ersetzen;
 * - sonst Präfix aus den Kürzeln neu bauen (wie beim Anlegen).
 * null = Personen lassen sich nicht eindeutig codieren.
 */
export function buildUpdatedSummary(
	original: GoogleEvent,
	input: NewCalendarEvent,
	persons: CalendarPerson[]
): string | null {
	const originalSummary = original.summary ?? '';
	const before = assignPersons(originalSummary, attendeeEmails(original), persons);
	const title = input.title.trim();
	const samePersons = sameSet(input.personIds, before.personIds);
	if (samePersons && title === before.title) return originalSummary;
	const hadPrefix = parseTitlePrefix(originalSummary, persons) !== null;
	if (samePersons && !hadPrefix) {
		// Der neue Titel darf nicht selbst wie ein Präfix gelesen werden.
		const parsed = parseTitlePrefix(title, persons);
		if (!parsed) return title;
	}
	return buildSummary(title, input.personIds, persons);
}

/**
 * PATCH-Body. `withRecurrence`: Serie (Master) oder Einzeltermin – dann wird die
 * Wiederholung gesetzt; bei einer Instanz einer Serie nie.
 * Beim Wechsel ganztägig ↔ Uhrzeit wird das jeweils andere Feld mit null gelöscht.
 */
export function buildPatch(
	original: GoogleEvent,
	input: NewCalendarEvent,
	persons: CalendarPerson[],
	withRecurrence: boolean
): GoogleEventPatch | null {
	const summary = buildUpdatedSummary(original, input, persons);
	if (summary === null) return null;
	const patch: GoogleEventPatch = input.allDay
		? {
				summary,
				start: { date: input.startDate, dateTime: null, timeZone: null },
				end: { date: addDays(input.endDate, 1), dateTime: null, timeZone: null }
			}
		: {
				summary,
				start: {
					date: null,
					dateTime: `${input.startDate}T${input.startTime}:00`,
					timeZone: TIME_ZONE
				},
				end: { date: null, dateTime: `${input.endDate}T${input.endTime}:00`, timeZone: TIME_ZONE }
			};
	patch.location = input.location || null;
	patch.description = input.description || null;
	if (withRecurrence) {
		const rule = buildRecurrence(input.recurrence, input.allDay) ?? [];
		// EXDATE/RDATE beziehen sich auf Tag bzw. Tag+Uhrzeit der Instanzen: nur behalten,
		// wenn Art (ganztägig/Uhrzeit) und Startzeit gleich bleiben.
		const before = original.start ? toLocalSpan(original.start, original.end) : null;
		const keepExtra =
			before !== null &&
			before.allDay === input.allDay &&
			(input.allDay || before.startTime === input.startTime);
		const extra = rule.length > 0 && keepExtra ? extraRecurrenceLines(original.recurrence) : [];
		// Nur senden, wenn es vorher eine Serie war oder jetzt eine wird.
		if (rule.length > 0 || (original.recurrence?.length ?? 0) > 0) {
			patch.recurrence = [...rule, ...extra];
		}
	}
	return patch;
}

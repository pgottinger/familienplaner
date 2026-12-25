/**
 * Neue Termine → Body für Google `events.insert` (reine Funktionen, gut testbar).
 * Personen werden als Titel-Präfix codiert („PG+CG: Zahnarzt“), genau so, wie
 * assign.ts es beim Lesen wieder erkennt. Gäste werden bewusst nicht gesetzt:
 * Dienstkonten ohne Domain-Wide Delegation dürfen keine Teilnehmer einladen.
 */
import type { NewCalendarEvent, NewEventRecurrence } from '../../calendar/types.ts';
import { parseTitlePrefix, type CalendarPerson } from './assign.ts';
import type { GoogleEventInput } from './google.ts';
import { TIME_ZONE, addDays } from '../../dates.ts';
import { zonedTimeToInstant } from './time.ts';

/** Zeichen, die der Präfix-Parser als Trenner liest (dürfen in keinem Teil vorkommen). */
const UNSAFE = /[+,:[\]]/;

function safeToken(value: string): string | null {
	const v = value.trim();
	return v && !UNSAFE.test(v) ? v : null;
}

/**
 * Titel mit Personen-Präfix, z. B. "PG+CG: Zahnarzt" (Reihenfolge wie `persons`,
 * also wie die Personenliste). Bevorzugt Kürzel, sonst Namen. Liefert null, wenn
 * sich die Personen nicht eindeutig codieren lassen (Roundtrip mit parseTitlePrefix
 * schlägt fehl) – dann wird kein Termin angelegt statt einer falschen Zuordnung.
 */
export function buildSummary(
	title: string,
	personIds: string[],
	persons: CalendarPerson[]
): string | null {
	const clean = title.trim();
	const selected = persons.filter((p) => personIds.includes(p.id));
	if (selected.length !== new Set(personIds).size) return null; // unbekannte ID
	if (selected.length === 0) return clean;

	for (const pick of [(p: CalendarPerson) => p.kuerzel, (p: CalendarPerson) => p.name]) {
		const tokens = selected.map((p) => safeToken(pick(p)));
		if (tokens.some((t) => t === null)) continue;
		const summary = `${tokens.join('+')}: ${clean}`;
		const parsed = parseTitlePrefix(summary, persons);
		const ids = selected.map((p) => p.id);
		if (
			parsed &&
			parsed.title === clean &&
			parsed.personIds.length === ids.length &&
			parsed.personIds.every((id, i) => id === ids[i])
		) {
			return summary;
		}
	}
	return null;
}

const compact = (date: string) => date.replaceAll('-', '');

/** "20261231T225959Z" */
function utcStamp(d: Date): string {
	return d
		.toISOString()
		.replace(/[-:]/g, '')
		.replace(/\.\d{3}/, '');
}

const FREQ: Record<Exclude<NewEventRecurrence['frequency'], 'none'>, string> = {
	daily: 'FREQ=DAILY',
	weekly: 'FREQ=WEEKLY',
	biweekly: 'FREQ=WEEKLY;INTERVAL=2',
	monthly: 'FREQ=MONTHLY',
	yearly: 'FREQ=YEARLY'
};

/**
 * RRULE nach RFC 5545 bzw. Google:
 * - ganztägig: UNTIL als Datum (YYYYMMDD, inklusive);
 * - mit Uhrzeit: UNTIL als UTC-Zeitpunkt, und zwar das Ende des Until-Tages in Berlin
 *   (23:59:59 Ortszeit), damit ein Termin an diesem Tag noch mitzählt.
 */
export function buildRecurrence(
	recurrence: NewEventRecurrence,
	allDay: boolean
): string[] | undefined {
	if (recurrence.frequency === 'none') return undefined;
	let rule = `RRULE:${FREQ[recurrence.frequency]}`;
	const end = recurrence.end;
	if (end.type === 'count') rule += `;COUNT=${end.count}`;
	else if (end.type === 'until') {
		if (allDay) rule += `;UNTIL=${compact(end.date)}`;
		else {
			const nextMidnight = zonedTimeToInstant(`${addDays(end.date, 1)}T00:00`, TIME_ZONE);
			rule += `;UNTIL=${utcStamp(new Date(nextMidnight.getTime() - 1000))}`;
		}
	}
	return [rule];
}

/** Body für events.insert; null, wenn sich die Personen nicht codieren lassen. */
export function buildInsertBody(
	input: NewCalendarEvent,
	persons: CalendarPerson[]
): GoogleEventInput | null {
	const summary = buildSummary(input.title, input.personIds, persons);
	if (summary === null) return null;
	const body: GoogleEventInput = input.allDay
		? {
				summary,
				// Googles Ende ist bei ganztägigen Terminen exklusiv.
				start: { date: input.startDate },
				end: { date: addDays(input.endDate, 1) }
			}
		: {
				summary,
				// Wandzeit + Zeitzone: Google rechnet Sommer-/Winterzeit selbst (auch für Serien).
				start: { dateTime: `${input.startDate}T${input.startTime}:00`, timeZone: TIME_ZONE },
				end: { dateTime: `${input.endDate}T${input.endTime}:00`, timeZone: TIME_ZONE }
			};
	if (input.location) body.location = input.location;
	if (input.description) body.description = input.description;
	const recurrence = buildRecurrence(input.recurrence, input.allDay);
	if (recurrence) body.recurrence = recurrence;
	return body;
}

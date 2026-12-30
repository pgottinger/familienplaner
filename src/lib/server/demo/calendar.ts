/**
 * Kalender der Demo (Issue #222): derselbe Dienst wie in echt, aber mit einem Ersatz für
 * Google im Arbeitsspeicher. Termine lassen sich anlegen, ändern und löschen, auch als
 * Serie; es geht nie eine Anfrage ins Netz.
 */
import { addDays, berlinDateTime, daysBetween, isValidDate, todayInBerlin } from '../../dates.ts';
import { addMonths } from '../../finance/months.ts';
import type { Db } from '../auth/db-type.ts';
import { parseRecurrence } from '../calendar/edit.ts';
import {
	CalendarApiError,
	EVENT_GONE,
	type GoogleClient,
	type GoogleEvent,
	type GoogleTimePatch
} from '../calendar/google.ts';
import { createCalendarService, type CalendarService } from '../calendar/index.ts';
import { FUTURE_DAYS } from '../calendar/sync.ts';
import { toLocalSpan, type GoogleTime } from '../calendar/time.ts';
import { demoEvents } from './events.ts';

/** Zeitangabe um ganze Tage verschieben (Wandzeit bleibt). */
function shiftTime(time: GoogleTime, days: number): GoogleTime {
	if (time.date) return { date: addDays(time.date, days) };
	const dateTime = time.dateTime!;
	return { ...time, dateTime: addDays(dateTime.slice(0, 10), days) + dateTime.slice(10) };
}

/** `n`-te Wiederholung ab `date`; null, wenn es den Tag nicht gibt (31. Februar). */
function occurrence(date: string, frequency: string, n: number): string | null {
	if (frequency === 'daily') return addDays(date, n);
	if (frequency === 'weekly') return addDays(date, 7 * n);
	if (frequency === 'biweekly') return addDays(date, 14 * n);
	const month = addMonths(date.slice(0, 7), frequency === 'yearly' ? 12 * n : n);
	const day = `${month}-${date.slice(8)}`;
	return isValidDate(day) ? day : null;
}

/** Einzelne Termine einer Serie bis zum Tag `horizon`, wie Google sie mit `singleEvents` liefert. */
export function expandSeries(series: GoogleEvent, horizon: string): GoogleEvent[] {
	const span = series.start && toLocalSpan(series.start, series.end);
	if (!span) return [];
	const rule = parseRecurrence(series.recurrence, { date: span.startDate, time: span.startTime });
	if (!rule || rule.frequency === 'none') return [];
	const { frequency, end } = rule;
	const last = end.type === 'until' && end.date < horizon ? end.date : horizon;
	const out: GoogleEvent[] = [];
	for (let n = 0; end.type !== 'count' || out.length < end.count; n++) {
		const date = occurrence(span.startDate, frequency, n);
		if (date === null) continue;
		if (date > last) break;
		const days = daysBetween(span.startDate, date);
		const single: GoogleEvent = {
			...series,
			id: `${series.id}_${date.replaceAll('-', '')}`,
			recurringEventId: series.id,
			start: shiftTime(series.start!, days),
			end: shiftTime(series.end ?? series.start!, days)
		};
		delete single.recurrence;
		out.push(single);
	}
	return out;
}

/** PATCH auf eine Zeitangabe: null löscht ein Feld. */
function patchTime(time: GoogleTime | undefined, patch: GoogleTimePatch): GoogleTime {
	const merged = Object.entries({ ...time, ...patch }).filter(([, value]) => value !== null);
	return Object.fromEntries(merged);
}

/** Ersatz für Google mit den Terminen `initial`. */
export function createDemoGoogle(
	initial: GoogleEvent[],
	now: () => Date = () => new Date()
): GoogleClient {
	/** Einzelne Termine, Serien und einzeln geänderte Termine einer Serie. */
	const events = new Map(initial.map((e) => [e.id, e]));
	/** Einzeln gelöschte Termine einer Serie. */
	const removed = new Set<string>();
	let revision = 0;
	const stamp = () => `${now().toISOString()}#${++revision}`;

	/** Alle Termine, Serien aufgelöst. */
	function all(): GoogleEvent[] {
		const horizon = addDays(todayInBerlin(now()), FUTURE_DAYS);
		return [...events.values()].flatMap((e) =>
			e.recurrence?.length
				? expandSeries(e, horizon).filter((i) => !removed.has(i.id) && !events.has(i.id))
				: [e]
		);
	}

	const find = (id: string) => events.get(id) ?? all().find((e) => e.id === id);

	function getEvent(id: string): Promise<GoogleEvent> {
		const event = find(id);
		return event ? Promise.resolve(event) : Promise.reject(new CalendarApiError(EVENT_GONE, 404));
	}

	/** Einzeln geänderte Termine einer Serie verwerfen. */
	function dropOverrides(seriesId: string) {
		for (const [id, e] of events) if (e.recurringEventId === seriesId) events.delete(id);
	}

	return {
		// Ohne `nextSyncToken`: Jeder Abgleich liest alles, Änderungen erkennt er selbst.
		listEvents: () => Promise.resolve({ items: all() }),
		getEvent,
		insertEvent: (input) => {
			const event: GoogleEvent = {
				...input,
				id: `demo${crypto.randomUUID().replaceAll('-', '')}`,
				status: 'confirmed',
				updated: stamp()
			};
			events.set(event.id, event);
			return Promise.resolve(event);
		},
		patchEvent: async (id, patch) => {
			const event = { ...(await getEvent(id)), updated: stamp() };
			if (patch.summary !== undefined) event.summary = patch.summary;
			if (patch.location !== undefined) event.location = patch.location ?? undefined;
			if (patch.description !== undefined) event.description = patch.description ?? undefined;
			if (patch.start) event.start = patchTime(event.start, patch.start);
			if (patch.end) event.end = patchTime(event.end, patch.end);
			if (patch.recurrence) event.recurrence = patch.recurrence;
			if (!event.recurringEventId) dropOverrides(id);
			events.set(id, event);
			return event;
		},
		deleteEvent: (id) => {
			const event = find(id);
			events.delete(id);
			if (event?.recurringEventId) removed.add(id);
			else if (event) dropOverrides(id);
			return Promise.resolve();
		}
	};
}

/** Kalenderdienst der Demo: gilt als eingerichtet, ohne Zugangsdaten zu kennen. */
export function createDemoCalendar(db: Db, now: () => Date = () => new Date()): CalendarService {
	const google = createDemoGoogle(demoEvents(berlinDateTime(now()).date), now);
	return createCalendarService({
		db,
		now,
		readConfig: () => ({ calendarId: 'demo', key: { client_email: '', private_key: '' } }),
		createClient: () => google
	});
}

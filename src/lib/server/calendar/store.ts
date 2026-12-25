/** Lesen aus dem Termin-Cache, inklusive Personenzuordnung (siehe assign.ts). */
import { and, asc, desc, eq, gte, lte, or, sql } from 'drizzle-orm';
import type { CalendarEvent } from '../../calendar/types.ts';
import type { Db } from '../auth/db-type.ts';
import { calendarEvent, person, type CalendarEventRow } from '../db/schema.ts';
import { assignPersons, type CalendarPerson } from './assign.ts';
import { addDays } from '../../dates.ts';

export function loadCalendarPersons(db: Db): CalendarPerson[] {
	return db
		.select({
			id: person.id,
			name: person.name,
			kuerzel: person.kuerzel,
			googleEmail: person.googleEmail
		})
		.from(person)
		.orderBy(asc(person.createdAt), asc(person.name))
		.all();
}

function parseAttendees(json: string): string[] {
	try {
		const v: unknown = JSON.parse(json);
		return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
	} catch {
		return [];
	}
}

export function toCalendarEvent(row: CalendarEventRow, persons: CalendarPerson[]): CalendarEvent {
	const { title, personIds } = assignPersons(row.summary, parseAttendees(row.attendees), persons);
	return {
		id: row.id,
		title,
		rawTitle: row.summary,
		allDay: row.allDay,
		startDate: row.startDate,
		endDate: row.endDate,
		startTime: row.startTime,
		endTime: row.endTime,
		location: row.location,
		description: row.description,
		htmlLink: row.htmlLink,
		personIds,
		recurringEventId: row.recurringEventId ?? null
	};
}

/**
 * Termine, die [fromDate, toDate] (inklusive) berühren. Sortierung: Beginn-Tag,
 * ganztägige zuerst (längere vor kürzeren), dann Uhrzeit, dann Titel.
 */
export function queryEvents(db: Db, fromDate: string, toDate: string): CalendarEvent[] {
	if (toDate < fromDate) return [];
	const rows = db
		.select()
		.from(calendarEvent)
		.where(and(lte(calendarEvent.startDate, toDate), gte(calendarEvent.endDate, fromDate)))
		.orderBy(
			asc(calendarEvent.startDate),
			desc(calendarEvent.allDay),
			asc(calendarEvent.startTime),
			desc(calendarEvent.endDate),
			asc(calendarEvent.summary),
			asc(calendarEvent.id)
		)
		.all();
	if (rows.length === 0) return [];
	const persons = loadCalendarPersons(db);
	return rows.map((r) => toCalendarEvent(r, persons));
}

export function queryEventsForPerson(
	db: Db,
	personId: string,
	fromDate: string,
	days: number
): CalendarEvent[] {
	if (days < 1) return [];
	return queryEvents(db, fromDate, addDays(fromDate, days - 1)).filter((e) =>
		e.personIds.includes(personId)
	);
}

/**
 * ID des Termins im Cache zu einer gerade bei Google angelegten ID: der Termin selbst
 * oder – bei einer Serie – ihre erste Instanz (`<id>_<Beginn>`, `singleEvents=true`).
 * Null, wenn der Abgleich ihn (noch) nicht geholt hat. Für Fotos beim Anlegen.
 */
export function findCachedEventId(db: Db, googleId: string): string | null {
	if (!googleId) return null;
	const row = db
		.select({ id: calendarEvent.id })
		.from(calendarEvent)
		.where(
			or(
				eq(calendarEvent.id, googleId),
				sql`substr(${calendarEvent.id}, 1, ${googleId.length + 1}) = ${googleId + '_'}`
			)
		)
		.orderBy(
			sql`${calendarEvent.id} = ${googleId} desc`,
			asc(calendarEvent.startDate),
			asc(calendarEvent.startTime)
		)
		.limit(1)
		.get();
	return row?.id ?? null;
}

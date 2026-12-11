/** Lesen aus dem Termin-Cache, inklusive Personenzuordnung (siehe assign.ts). */
import { and, asc, desc, gte, lte } from 'drizzle-orm';
import type { CalendarEvent } from '../../calendar/types.ts';
import type { Db } from '../auth/db-type.ts';
import { calendarEvent, person, type CalendarEventRow } from '../db/schema.ts';
import { assignPersons, type PersonRef } from './assign.ts';
import { addDays } from './time.ts';

export function loadPersonRefs(db: Db): PersonRef[] {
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

export function toCalendarEvent(row: CalendarEventRow, persons: PersonRef[]): CalendarEvent {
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
	const persons = loadPersonRefs(db);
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

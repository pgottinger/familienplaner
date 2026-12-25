import { describe, expect, it } from 'vitest';
import type { NewCalendarEvent } from '../../calendar/types.ts';
import type { CalendarPerson } from './assign.ts';
import { buildPatch, buildUpdatedSummary, parseRecurrence, toEditable } from './edit.ts';
import type { GoogleEvent } from './google.ts';
import { assignPersons, parseTitlePrefix } from './assign.ts';

const persons: CalendarPerson[] = [
	{ id: 'p', name: 'Peter', kuerzel: 'PG', googleEmail: 'peter@gmail.com' },
	{ id: 'c', name: 'Christina', kuerzel: 'CG', googleEmail: 'christina@gmail.com' },
	{ id: 'n', name: 'Neela', kuerzel: 'NG', googleEmail: null }
];

const timed = { date: '2027-01-13', time: '16:00' };
const allDay = { date: '2027-01-13', time: null };
const rec = (...lines: string[]) => lines;

describe('RRULE → Wiederholung', () => {
	it.each([
		[[], timed, { frequency: 'none', end: { type: 'never' } }],
		[rec('RRULE:FREQ=DAILY'), timed, { frequency: 'daily', end: { type: 'never' } }],
		[rec('RRULE:FREQ=WEEKLY'), timed, { frequency: 'weekly', end: { type: 'never' } }],
		// Google setzt bei „wöchentlich am Mittwoch“ BYDAY=WE (13.1.2027 ist ein Mittwoch)
		[rec('RRULE:FREQ=WEEKLY;BYDAY=WE'), timed, { frequency: 'weekly', end: { type: 'never' } }],
		[
			rec('RRULE:FREQ=WEEKLY;WKST=MO;INTERVAL=2;BYDAY=WE'),
			timed,
			{ frequency: 'biweekly', end: { type: 'never' } }
		],
		[
			rec('RRULE:FREQ=MONTHLY;BYMONTHDAY=13'),
			timed,
			{ frequency: 'monthly', end: { type: 'never' } }
		],
		[
			rec('RRULE:FREQ=YEARLY;BYMONTH=1;BYMONTHDAY=13'),
			allDay,
			{ frequency: 'yearly', end: { type: 'never' } }
		],
		[
			rec('RRULE:FREQ=MONTHLY;COUNT=3'),
			timed,
			{ frequency: 'monthly', end: { type: 'count', count: 3 } }
		],
		[
			rec('RRULE:FREQ=WEEKLY;UNTIL=20270203'),
			allDay,
			{ frequency: 'weekly', end: { type: 'until', date: '2027-02-03' } }
		],
		// UNTIL = Ende des Berliner Tages (so schreibt es die App)
		[
			rec('RRULE:FREQ=WEEKLY;UNTIL=20270203T225959Z'),
			timed,
			{ frequency: 'weekly', end: { type: 'until', date: '2027-02-03' } }
		],
		// UNTIL vor der Startzeit am 3.2. (01:00 Berlin < 16:00) → letzter Termin am 27.1.
		[
			rec('RRULE:FREQ=WEEKLY;UNTIL=20270203T000000Z'),
			timed,
			{ frequency: 'weekly', end: { type: 'until', date: '2027-02-02' } }
		],
		// UNTIL im Sommer (UTC+2)
		[
			rec('RRULE:FREQ=WEEKLY;UNTIL=20270707T215959Z'),
			timed,
			{ frequency: 'weekly', end: { type: 'until', date: '2027-07-07' } }
		],
		// EXDATE bleibt unberücksichtigt
		[
			rec('EXDATE;TZID=Europe/Berlin:20270120T160000', 'RRULE:FREQ=WEEKLY'),
			timed,
			{ frequency: 'weekly', end: { type: 'never' } }
		]
	])('%j', (lines, start, expected) => {
		expect(parseRecurrence(lines, start)).toEqual(expected);
	});

	it.each([
		'RRULE:FREQ=WEEKLY;BYDAY=MO,WE',
		'RRULE:FREQ=WEEKLY;BYDAY=TH',
		'RRULE:FREQ=DAILY;INTERVAL=3',
		'RRULE:FREQ=MONTHLY;BYDAY=2WE',
		'RRULE:FREQ=MONTHLY;BYMONTHDAY=1',
		'RRULE:FREQ=HOURLY',
		'RRULE:FREQ=WEEKLY;COUNT=600',
		'RRULE:FREQ=WEEKLY;COUNT=3;UNTIL=20270203',
		'RRULE:FREQ=WEEKLY;BYSETPOS=1',
		'RRULE:FREQ=WEEKLY;UNTIL=20260101'
	])('nicht darstellbar: %s', (line) => {
		expect(parseRecurrence([line], timed)).toBeNull();
	});

	it('mehrere Regeln oder EXRULE: nicht darstellbar', () => {
		expect(parseRecurrence(['RRULE:FREQ=DAILY', 'RRULE:FREQ=WEEKLY'], timed)).toBeNull();
		expect(parseRecurrence(['EXRULE:FREQ=DAILY'], timed)).toBeNull();
	});
});

describe('Google-Termin → Formularwerte', () => {
	it('mit Uhrzeit, Präfix, Ort, Serie', () => {
		const r = toEditable(
			{
				id: 's',
				summary: 'PG+CG: Turnen',
				location: ' Halle ',
				start: { dateTime: '2027-01-13T16:00:00+01:00', timeZone: 'Europe/Berlin' },
				end: { dateTime: '2027-01-13T17:30:00+01:00', timeZone: 'Europe/Berlin' },
				recurrence: ['RRULE:FREQ=WEEKLY;BYDAY=WE;COUNT=10']
			},
			persons
		);
		expect(r).toEqual({
			event: {
				title: 'Turnen',
				personIds: ['p', 'c'],
				allDay: false,
				startDate: '2027-01-13',
				endDate: '2027-01-13',
				startTime: '16:00',
				endTime: '17:30',
				location: 'Halle',
				description: null,
				recurrence: { frequency: 'weekly', end: { type: 'count', count: 10 } }
			},
			recurrence: { frequency: 'weekly', end: { type: 'count', count: 10 } }
		});
	});

	it('ganztägig mehrtägig: Ende exklusiv → letzter Tag', () => {
		const r = toEditable(
			{ id: 'u', summary: 'Urlaub', start: { date: '2027-03-26' }, end: { date: '2027-04-03' } },
			persons
		)!;
		expect(r.event).toMatchObject({
			allDay: true,
			startDate: '2027-03-26',
			endDate: '2027-04-02',
			startTime: null,
			endTime: null,
			personIds: []
		});
	});

	it('Zeitumstellung und Ende um 00:00 (Enddatum = Tag des Endes)', () => {
		const dst = toEditable(
			{
				id: 'x',
				summary: 'Nacht',
				start: { dateTime: '2027-03-28T01:30:00+01:00' },
				end: { dateTime: '2027-03-28T03:30:00+02:00' }
			},
			persons
		)!;
		expect(dst.event).toMatchObject({ startTime: '01:30', endTime: '03:30' });
		const midnight = toEditable(
			{
				id: 'y',
				summary: 'Feier',
				start: { dateTime: '2027-10-30T20:00:00+02:00' },
				end: { dateTime: '2027-10-31T00:00:00+02:00' }
			},
			persons
		)!;
		expect(midnight.event).toMatchObject({
			startDate: '2027-10-30',
			endDate: '2027-10-31',
			endTime: '00:00'
		});
	});

	it('Zuordnung über Gäste, Titel bleibt unverändert; leerer Titel bleibt leer', () => {
		const r = toEditable(
			{
				id: 'g',
				summary: 'Info: Elternabend',
				start: { date: '2027-01-13' },
				end: { date: '2027-01-14' },
				attendees: [
					{ email: 'Christina@gmail.com' },
					{ email: 'peter@gmail.com', responseStatus: 'declined' }
				]
			},
			persons
		)!;
		expect(r.event).toMatchObject({ title: 'Info: Elternabend', personIds: ['c'] });
		expect(
			toEditable({ id: 'e', start: { date: '2027-01-13' }, end: { date: '2027-01-14' } }, persons)!
				.event.title
		).toBe('');
	});

	it('unbrauchbar → null; nicht darstellbare Wiederholung → recurrence null, Formular none', () => {
		expect(toEditable({ id: 'z' }, persons)).toBeNull();
		const r = toEditable(
			{
				id: 's',
				summary: 'Sport',
				start: { date: '2027-01-13' },
				end: { date: '2027-01-14' },
				recurrence: ['RRULE:FREQ=WEEKLY;BYDAY=MO,WE']
			},
			persons
		)!;
		expect(r.recurrence).toBeNull();
		expect(r.event.recurrence.frequency).toBe('none');
	});
});

function input(extra: Partial<NewCalendarEvent> = {}): NewCalendarEvent {
	return {
		title: 'Zahnarzt',
		personIds: [],
		allDay: false,
		startDate: '2027-01-13',
		endDate: '2027-01-13',
		startTime: '16:00',
		endTime: '17:00',
		location: null,
		description: null,
		recurrence: { frequency: 'none', end: { type: 'never' } },
		...extra
	};
}

const reread = (summary: string, original: GoogleEvent) =>
	assignPersons(
		summary,
		(original.attendees ?? []).map((a) => a.email!.toLowerCase()),
		persons
	);

describe('Titel beim Ändern', () => {
	const prefixed: GoogleEvent = { id: '1', summary: '[Peter, Christina] Zahnarzt' };
	const guests: GoogleEvent = {
		id: '2',
		summary: 'Elternabend',
		attendees: [{ email: 'christina@gmail.com' }]
	};
	const family: GoogleEvent = { id: '3', summary: 'Info: Markt' };

	it('nichts geändert → Originaltitel exakt', () => {
		expect(buildUpdatedSummary(prefixed, input({ personIds: ['c', 'p'] }), persons)).toBe(
			'[Peter, Christina] Zahnarzt'
		);
		expect(
			buildUpdatedSummary(guests, input({ title: 'Elternabend', personIds: ['c'] }), persons)
		).toBe('Elternabend');
	});

	it('Präfix wird bei geänderten Personen oder Titel neu gebaut', () => {
		expect(buildUpdatedSummary(prefixed, input({ personIds: ['p'] }), persons)).toBe(
			'PG: Zahnarzt'
		);
		expect(
			buildUpdatedSummary(prefixed, input({ title: 'Arzt', personIds: ['p', 'c'] }), persons)
		).toBe('PG+CG: Arzt');
	});

	it('Gäste-Zuordnung: gleiche Personen → kein Präfix; andere → Präfix', () => {
		const same = buildUpdatedSummary(
			guests,
			input({ title: 'Elternabend 2', personIds: ['c'] }),
			persons
		)!;
		expect(same).toBe('Elternabend 2');
		expect(reread(same, guests).personIds).toEqual(['c']);
		const other = buildUpdatedSummary(
			guests,
			input({ title: 'Elternabend', personIds: ['p', 'c'] }),
			persons
		)!;
		expect(other).toBe('PG+CG: Elternabend');
		expect(reread(other, guests).personIds).toEqual(['p', 'c']);
		// Leere Auswahl: kein Präfix; die Gäste-Zuordnung bleibt (Gäste ändert die App nicht).
		expect(
			buildUpdatedSummary(guests, input({ title: 'Elternabend', personIds: [] }), persons)
		).toBe('Elternabend');
	});

	it('Familie bleibt ohne Präfix; Titel, der wie ein Präfix aussieht, wird nicht übernommen', () => {
		expect(buildUpdatedSummary(family, input({ title: 'Info: Markt 2' }), persons)).toBe(
			'Info: Markt 2'
		);
		expect(
			parseTitlePrefix(buildUpdatedSummary(family, input({ title: 'PG: x' }), persons)!, persons)
				?.personIds
		).toEqual(['p']);
	});
});

describe('PATCH-Body', () => {
	const timedOriginal: GoogleEvent = {
		id: 't',
		summary: 'PG: Zahnarzt',
		start: { dateTime: '2027-01-13T16:00:00+01:00', timeZone: 'Europe/Berlin' },
		end: { dateTime: '2027-01-13T17:00:00+01:00', timeZone: 'Europe/Berlin' }
	};
	const allDayOriginal: GoogleEvent = {
		id: 'a',
		summary: 'Urlaub',
		start: { date: '2027-01-13' },
		end: { date: '2027-01-14' }
	};

	it('Uhrzeit → ganztägig: dateTime/timeZone werden gelöscht, Ort/Beschreibung geleert', () => {
		expect(
			buildPatch(
				timedOriginal,
				input({
					personIds: ['p'],
					allDay: true,
					endDate: '2027-01-15',
					startTime: null,
					endTime: null
				}),
				persons,
				true
			)
		).toEqual({
			summary: 'PG: Zahnarzt',
			start: { date: '2027-01-13', dateTime: null, timeZone: null },
			end: { date: '2027-01-16', dateTime: null, timeZone: null },
			location: null,
			description: null
		});
	});

	it('ganztägig → Uhrzeit: date wird gelöscht; Wandzeit am DST-Tag', () => {
		expect(
			buildPatch(
				allDayOriginal,
				input({
					title: 'Urlaub',
					startDate: '2027-03-28',
					endDate: '2027-03-28',
					startTime: '01:30',
					endTime: '03:30',
					location: 'Strand',
					description: 'x'
				}),
				persons,
				true
			)
		).toEqual({
			summary: 'Urlaub',
			start: { date: null, dateTime: '2027-03-28T01:30:00', timeZone: 'Europe/Berlin' },
			end: { date: null, dateTime: '2027-03-28T03:30:00', timeZone: 'Europe/Berlin' },
			location: 'Strand',
			description: 'x'
		});
	});

	it('Instanz einer Serie: keine recurrence', () => {
		const instance = { ...timedOriginal, recurringEventId: 's' };
		const patch = buildPatch(
			instance,
			input({ personIds: ['p'], recurrence: { frequency: 'daily', end: { type: 'never' } } }),
			persons,
			false
		)!;
		expect(patch).not.toHaveProperty('recurrence');
	});

	it('Einzeltermin wird zur Serie; ohne Wiederholung bleibt recurrence weg', () => {
		expect(
			buildPatch(
				timedOriginal,
				input({
					personIds: ['p'],
					recurrence: { frequency: 'weekly', end: { type: 'until', date: '2027-02-03' } }
				}),
				persons,
				true
			)!.recurrence
		).toEqual(['RRULE:FREQ=WEEKLY;UNTIL=20270203T225959Z']);
		expect(
			buildPatch(timedOriginal, input({ personIds: ['p'] }), persons, true)
		).not.toHaveProperty('recurrence');
	});

	it('Serie: EXDATE bleibt bei gleicher Startzeit, entfällt bei neuer Zeit bzw. Art; Serie → einzeln', () => {
		const series: GoogleEvent = {
			...timedOriginal,
			recurrence: ['RRULE:FREQ=WEEKLY;BYDAY=WE', 'EXDATE;TZID=Europe/Berlin:20270120T160000']
		};
		const weekly = { frequency: 'weekly', end: { type: 'count', count: 5 } } as const;
		expect(
			buildPatch(series, input({ personIds: ['p'], recurrence: weekly }), persons, true)!.recurrence
		).toEqual(['RRULE:FREQ=WEEKLY;COUNT=5', 'EXDATE;TZID=Europe/Berlin:20270120T160000']);
		expect(
			buildPatch(
				series,
				input({ personIds: ['p'], startTime: '17:00', endTime: '18:00', recurrence: weekly }),
				persons,
				true
			)!.recurrence
		).toEqual(['RRULE:FREQ=WEEKLY;COUNT=5']);
		expect(
			buildPatch(
				series,
				input({
					personIds: ['p'],
					allDay: true,
					startTime: null,
					endTime: null,
					recurrence: weekly
				}),
				persons,
				true
			)!.recurrence
		).toEqual(['RRULE:FREQ=WEEKLY;COUNT=5']);
		expect(buildPatch(series, input({ personIds: ['p'] }), persons, true)!.recurrence).toEqual([]);
	});

	it('null, wenn Personen nicht codierbar', () => {
		expect(buildPatch(timedOriginal, input({ personIds: ['fremd'] }), persons, true)).toBeNull();
	});
});

import { describe, expect, it } from 'vitest';
import type { NewCalendarEvent } from '../../calendar/types.ts';
import { parseTitlePrefix, type CalendarPerson } from './assign.ts';
import { buildInsertBody, buildRecurrence, buildSummary } from './write.ts';

const persons: CalendarPerson[] = [
	{ id: 'p', name: 'Peter', kuerzel: 'PG', googleEmail: null },
	{ id: 'c', name: 'Christina', kuerzel: 'CG', googleEmail: null },
	{ id: 'n', name: 'Neela', kuerzel: 'NG', googleEmail: null },
	{ id: 'j', name: 'Jaro', kuerzel: 'JG', googleEmail: null }
];

function input(extra: Partial<NewCalendarEvent> = {}): NewCalendarEvent {
	return {
		title: 'Zahnarzt',
		personIds: [],
		allDay: false,
		startDate: '2026-12-15',
		endDate: '2026-12-15',
		startTime: '09:00',
		endTime: '10:00',
		location: null,
		description: null,
		recurrence: { frequency: 'none', end: { type: 'never' } },
		...extra
	};
}

describe('Titel mit Personen-Präfix', () => {
	it('Kürzel in Reihenfolge der Personenliste', () => {
		expect(buildSummary('Zahnarzt', ['c', 'p'], persons)).toBe('PG+CG: Zahnarzt');
		expect(buildSummary(' Zahnarzt ', ['p'], persons)).toBe('PG: Zahnarzt');
		expect(buildSummary('Zahnarzt', [], persons)).toBe('Zahnarzt');
	});

	it.each([
		[['p', 'c', 'n', 'j'], 'Ausflug'],
		[['j'], 'CG: steht im Titel'],
		[['n', 'c'], '[Klammer] und Doppel:punkt'],
		[['p'], 'Info: Elternabend']
	])('Roundtrip mit dem Parser: %j %s', (ids, title) => {
		const summary = buildSummary(title, ids, persons)!;
		const parsed = parseTitlePrefix(summary, persons)!;
		expect(parsed.title).toBe(title);
		expect([...parsed.personIds].sort()).toEqual([...ids].sort());
	});

	it('weicht auf Namen aus, wenn ein Kürzel nicht eindeutig lesbar wäre', () => {
		const odd: CalendarPerson[] = [
			{ id: 'x', name: 'Xaver', kuerzel: 'X+', googleEmail: null },
			{ id: 'y', name: 'Yvonne', kuerzel: 'Y', googleEmail: null }
		];
		expect(buildSummary('Kino', ['x', 'y'], odd)).toBe('Xaver+Yvonne: Kino');
	});

	it('null, wenn weder Kürzel noch Name eindeutig sind oder die ID unbekannt ist', () => {
		const clash: CalendarPerson[] = [
			{ id: 'x', name: 'A,B', kuerzel: 'X:', googleEmail: null },
			{ id: 'y', name: 'Yvonne', kuerzel: 'Y', googleEmail: null }
		];
		expect(buildSummary('Kino', ['x'], clash)).toBeNull();
		// Name einer Person = Kürzel einer anderen → Parser würde falsch zuordnen
		const shadow: CalendarPerson[] = [
			{ id: 'x', name: 'Y', kuerzel: 'X:', googleEmail: null },
			{ id: 'y', name: 'Yvonne', kuerzel: 'Y', googleEmail: null }
		];
		expect(buildSummary('Kino', ['x'], shadow)).toBeNull();
		expect(buildSummary('Kino', ['zzz'], persons)).toBeNull();
	});
});

describe('Wiederholung (RRULE)', () => {
	it('Frequenzen', () => {
		const never = { type: 'never' } as const;
		expect(buildRecurrence({ frequency: 'none', end: never }, false)).toBeUndefined();
		expect(buildRecurrence({ frequency: 'daily', end: never }, false)).toEqual([
			'RRULE:FREQ=DAILY'
		]);
		expect(buildRecurrence({ frequency: 'weekly', end: never }, true)).toEqual([
			'RRULE:FREQ=WEEKLY'
		]);
		expect(buildRecurrence({ frequency: 'biweekly', end: never }, false)).toEqual([
			'RRULE:FREQ=WEEKLY;INTERVAL=2'
		]);
		expect(buildRecurrence({ frequency: 'monthly', end: never }, false)).toEqual([
			'RRULE:FREQ=MONTHLY'
		]);
		expect(buildRecurrence({ frequency: 'yearly', end: never }, true)).toEqual([
			'RRULE:FREQ=YEARLY'
		]);
	});

	it('COUNT', () => {
		expect(
			buildRecurrence({ frequency: 'monthly', end: { type: 'count', count: 6 } }, false)
		).toEqual(['RRULE:FREQ=MONTHLY;COUNT=6']);
	});

	it('UNTIL: Datum bei ganztägig, UTC-Ende des Berliner Tages bei Uhrzeit', () => {
		const until = (date: string, allDay: boolean) =>
			buildRecurrence({ frequency: 'weekly', end: { type: 'until', date } }, allDay);
		expect(until('2027-03-31', true)).toEqual(['RRULE:FREQ=WEEKLY;UNTIL=20270331']);
		expect(until('2027-01-31', false)).toEqual(['RRULE:FREQ=WEEKLY;UNTIL=20270131T225959Z']);
		expect(until('2027-07-31', false)).toEqual(['RRULE:FREQ=WEEKLY;UNTIL=20270731T215959Z']);
		// Tag der Umstellung auf Sommerzeit (Ende des Tages schon MESZ)
		expect(until('2027-03-28', false)).toEqual(['RRULE:FREQ=WEEKLY;UNTIL=20270328T215959Z']);
		// Tag der Umstellung auf Winterzeit
		expect(until('2027-10-31', false)).toEqual(['RRULE:FREQ=WEEKLY;UNTIL=20271031T225959Z']);
	});
});

describe('Body für events.insert', () => {
	it('mit Uhrzeit: Wandzeit + Europe/Berlin, Ort, Beschreibung, keine Gäste', () => {
		const body = buildInsertBody(
			input({
				personIds: ['p', 'c'],
				location: 'Praxis',
				description: 'Kontrolle',
				startDate: '2027-03-28',
				endDate: '2027-03-28',
				startTime: '01:30',
				endTime: '03:30'
			}),
			persons
		);
		expect(body).toEqual({
			summary: 'PG+CG: Zahnarzt',
			start: { dateTime: '2027-03-28T01:30:00', timeZone: 'Europe/Berlin' },
			end: { dateTime: '2027-03-28T03:30:00', timeZone: 'Europe/Berlin' },
			location: 'Praxis',
			description: 'Kontrolle'
		});
		expect(body).not.toHaveProperty('attendees');
	});

	it('über Mitternacht', () => {
		expect(
			buildInsertBody(
				input({ endDate: '2026-12-16', startTime: '22:00', endTime: '02:00' }),
				persons
			)?.end
		).toEqual({ dateTime: '2026-12-16T02:00:00', timeZone: 'Europe/Berlin' });
	});

	it('ganztägig mehrtägig: Ende exklusiv, mit Serie', () => {
		expect(
			buildInsertBody(
				input({
					allDay: true,
					startDate: '2026-12-31',
					endDate: '2027-01-02',
					startTime: null,
					endTime: null,
					recurrence: { frequency: 'yearly', end: { type: 'count', count: 3 } }
				}),
				persons
			)
		).toEqual({
			summary: 'Zahnarzt',
			start: { date: '2026-12-31' },
			end: { date: '2027-01-03' },
			recurrence: ['RRULE:FREQ=YEARLY;COUNT=3']
		});
	});

	it('null bei unbekannter Person', () => {
		expect(buildInsertBody(input({ personIds: ['zzz'] }), persons)).toBeNull();
	});
});

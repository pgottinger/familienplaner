import { describe, expect, it } from 'vitest';
import { addDays, berlinDateTime, toLocalSpan, zonedTimeToInstant } from './time.ts';

describe('Zeitumrechnung nach Europe/Berlin', () => {
	it('Winter- und Sommerzeit', () => {
		expect(berlinDateTime(new Date('2026-01-15T09:30:00Z'))).toEqual({
			date: '2026-01-15',
			time: '10:30'
		});
		expect(berlinDateTime(new Date('2026-07-15T09:30:00Z'))).toEqual({
			date: '2026-07-15',
			time: '11:30'
		});
		// UTC-Abend ist in Berlin schon der nächste Tag
		expect(berlinDateTime(new Date('2026-07-15T22:30:00Z'))).toEqual({
			date: '2026-07-16',
			time: '00:30'
		});
	});

	it('Wandzeit → Zeitpunkt, auch an Tagen der Zeitumstellung', () => {
		expect(zonedTimeToInstant('2026-01-15T00:00').toISOString()).toBe('2026-01-14T23:00:00.000Z');
		expect(zonedTimeToInstant('2026-07-15T00:00').toISOString()).toBe('2026-07-14T22:00:00.000Z');
		expect(zonedTimeToInstant('2026-03-29T12:00').toISOString()).toBe('2026-03-29T10:00:00.000Z');
		expect(zonedTimeToInstant('2026-10-25T12:00').toISOString()).toBe('2026-10-25T11:00:00.000Z');
		expect(zonedTimeToInstant('2026-01-15T09:00', 'America/New_York').toISOString()).toBe(
			'2026-01-15T14:00:00.000Z'
		);
	});

	it('addDays über Monats- und Jahresgrenzen', () => {
		expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
		expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
	});

	it('Termin mit Uhrzeit (Offset von Google)', () => {
		expect(
			toLocalSpan(
				{ dateTime: '2026-03-28T10:00:00+01:00' },
				{ dateTime: '2026-03-28T11:15:00+01:00' }
			)
		).toEqual({
			allDay: false,
			startDate: '2026-03-28',
			endDate: '2026-03-28',
			startTime: '10:00',
			endTime: '11:15'
		});
		// Sommerzeit, in UTC angegeben
		expect(
			toLocalSpan({ dateTime: '2026-06-01T16:00:00Z' }, { dateTime: '2026-06-01T17:00:00Z' })
		).toMatchObject({ startDate: '2026-06-01', startTime: '18:00', endTime: '19:00' });
	});

	it('Termin ohne Offset: Wandzeit in timeZone', () => {
		expect(
			toLocalSpan(
				{ dateTime: '2026-07-01T09:00:00', timeZone: 'Europe/London' },
				{ dateTime: '2026-07-01T10:00:00', timeZone: 'Europe/London' }
			)
		).toMatchObject({ startTime: '10:00', endTime: '11:00' });
	});

	it('über Mitternacht und Ende genau 00:00', () => {
		expect(
			toLocalSpan(
				{ dateTime: '2026-05-01T22:00:00+02:00' },
				{ dateTime: '2026-05-02T02:00:00+02:00' }
			)
		).toMatchObject({ startDate: '2026-05-01', endDate: '2026-05-02', endTime: '02:00' });
		expect(
			toLocalSpan(
				{ dateTime: '2026-05-01T20:00:00+02:00' },
				{ dateTime: '2026-05-02T00:00:00+02:00' }
			)
		).toMatchObject({ startDate: '2026-05-01', endDate: '2026-05-01', endTime: '00:00' });
		expect(
			toLocalSpan(
				{ dateTime: '2026-05-01T20:00:00+02:00' },
				{ dateTime: '2026-05-03T00:00:00+02:00' }
			)
		).toMatchObject({ endDate: '2026-05-02' });
		// Null-Dauer um Mitternacht bleibt eintägig
		expect(
			toLocalSpan(
				{ dateTime: '2026-05-02T00:00:00+02:00' },
				{ dateTime: '2026-05-02T00:00:00+02:00' }
			)
		).toMatchObject({ startDate: '2026-05-02', endDate: '2026-05-02' });
	});

	it('ganztägig: Ende exklusiv, auch mehrtägig und über die Zeitumstellung', () => {
		expect(toLocalSpan({ date: '2026-05-01' }, { date: '2026-05-02' })).toEqual({
			allDay: true,
			startDate: '2026-05-01',
			endDate: '2026-05-01',
			startTime: null,
			endTime: null
		});
		expect(toLocalSpan({ date: '2026-03-27' }, { date: '2026-04-03' })).toMatchObject({
			startDate: '2026-03-27',
			endDate: '2026-04-02'
		});
		expect(toLocalSpan({ date: '2026-12-31' }, undefined)).toMatchObject({ endDate: '2026-12-31' });
	});

	it('unbrauchbare Angaben → null', () => {
		expect(toLocalSpan({}, {})).toBeNull();
		expect(toLocalSpan({ dateTime: 'kaputt' }, {})).toBeNull();
		expect(toLocalSpan({ date: '1.5.2026' }, {})).toBeNull();
	});
});

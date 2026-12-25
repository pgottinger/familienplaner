import { describe, expect, it } from 'vitest';
import {
	addDays,
	berlinDateTime,
	berlinDay,
	daysBetween,
	isValidDate,
	mondayOf,
	todayInBerlin,
	weekdayMon
} from './dates.ts';

describe('todayInBerlin', () => {
	it('wechselt um Mitternacht Berliner Zeit (Winterzeit, UTC+1)', () => {
		expect(todayInBerlin(new Date('2026-12-10T22:59:59Z'))).toBe('2026-12-10');
		expect(todayInBerlin(new Date('2026-12-10T23:00:00Z'))).toBe('2026-12-11');
	});

	it('wechselt um Mitternacht Berliner Zeit (Sommerzeit, UTC+2)', () => {
		expect(todayInBerlin(new Date('2026-07-01T21:59:59Z'))).toBe('2026-07-01');
		expect(todayInBerlin(new Date('2026-07-01T22:00:00Z'))).toBe('2026-07-02');
	});
});

describe('berlinDay und berlinDateTime', () => {
	it('berlinDay nutzt die Berliner Zeitzone', () => {
		expect(berlinDay(new Date('2026-12-09T23:30:00Z'))).toBe('2026-12-10');
		expect(berlinDay(new Date('2026-12-09T22:59:00Z'))).toBe('2026-12-09');
	});

	it('berlinDateTime rechnet Winter- und Sommerzeit um', () => {
		expect(berlinDateTime(new Date('2026-01-15T09:30:00Z'))).toEqual({
			date: '2026-01-15',
			time: '10:30'
		});
		expect(berlinDateTime(new Date('2026-07-15T09:30:00Z'))).toEqual({
			date: '2026-07-15',
			time: '11:30'
		});
	});

	it('berlinDateTime liefert nach UTC-Abend schon den nächsten Tag', () => {
		expect(berlinDateTime(new Date('2026-12-17T23:30:00Z'))).toEqual({
			date: '2026-12-18',
			time: '00:30'
		});
		expect(berlinDateTime(new Date('2027-07-01T22:15:00Z'))).toEqual({
			date: '2027-07-02',
			time: '00:15'
		});
	});
});

describe('isValidDate', () => {
	it('akzeptiert nur existierende Tage im Format YYYY-MM-DD', () => {
		expect(isValidDate('2026-12-10')).toBe(true);
		expect(isValidDate('2028-02-29')).toBe(true);
		expect(isValidDate('2026-02-29')).toBe(false);
		expect(isValidDate('2026-02-30')).toBe(false);
		expect(isValidDate('2026-12-32')).toBe(false);
		expect(isValidDate('2026-13-01')).toBe(false);
		expect(isValidDate('2026-1-5')).toBe(false);
		expect(isValidDate('10.12.2026')).toBe(false);
		expect(isValidDate('')).toBe(false);
	});

	it('lehnt fehlende Werte ab', () => {
		expect(isValidDate(null)).toBe(false);
		expect(isValidDate(undefined)).toBe(false);
	});
});

describe('addDays und daysBetween', () => {
	it('addDays rechnet über Monats- und Jahresgrenzen', () => {
		expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
		expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
		expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
		expect(addDays('2028-03-01', -1)).toBe('2028-02-29');
	});

	it('addDays bleibt über die Zeitumstellung beim Kalendertag', () => {
		expect(addDays('2026-03-28', 1)).toBe('2026-03-29');
		expect(addDays('2026-10-25', 1)).toBe('2026-10-26');
	});

	it('daysBetween zählt Kalendertage auch über die Zeitumstellung', () => {
		expect(daysBetween('2026-03-28', '2026-03-30')).toBe(2);
		expect(daysBetween('2026-12-31', '2027-01-01')).toBe(1);
		expect(daysBetween('2026-12-10', '2026-12-08')).toBe(-2);
	});

	it('daysBetween lehnt ungültige Tage ab', () => {
		expect(() => daysBetween('2026-02-30', '2026-03-01')).toThrow('Ungültiges Datum');
	});
});

describe('Wochen', () => {
	it('weekdayMon zählt von Montag (0) bis Sonntag (6)', () => {
		expect(weekdayMon('2026-12-07')).toBe(0);
		expect(weekdayMon('2026-12-10')).toBe(3);
		expect(weekdayMon('2026-12-13')).toBe(6);
	});

	it('mondayOf liefert den Montag der Woche, auch über den Jahreswechsel', () => {
		expect(mondayOf('2026-12-13')).toBe('2026-12-07'); // Sonntag
		expect(mondayOf('2026-12-14')).toBe('2026-12-14');
		expect(mondayOf('2026-12-10')).toBe('2026-12-07');
		expect(mondayOf('2027-01-01')).toBe('2026-12-28');
	});
});

import { describe, expect, it } from 'vitest';
import { easterSunday, holidaysInMonth, holidaysInYear, shortHolidayName } from './holidays.ts';

describe('easterSunday', () => {
	it.each([
		[2024, 3, 31],
		[2025, 4, 20],
		[2026, 4, 5],
		[2027, 3, 28],
		[2019, 4, 21],
		[2038, 4, 25],
		[2285, 3, 22]
	])('%i → %i/%i', (year, month, day) => {
		expect(easterSunday(year)).toEqual({ month, day });
	});
});

describe('holidaysInYear (Baden-Württemberg)', () => {
	it('liefert die 12 Feiertage 2026', () => {
		expect([...holidaysInYear(2026)]).toEqual([
			['2026-01-01', 'Neujahr'],
			['2026-01-06', 'Heilige Drei Könige'],
			['2026-04-03', 'Karfreitag'],
			['2026-04-06', 'Ostermontag'],
			['2026-05-01', 'Tag der Arbeit'],
			['2026-05-14', 'Christi Himmelfahrt'],
			['2026-05-25', 'Pfingstmontag'],
			['2026-06-04', 'Fronleichnam'],
			['2026-10-03', 'Tag der Deutschen Einheit'],
			['2026-11-01', 'Allerheiligen'],
			['2026-12-25', '1. Weihnachtstag'],
			['2026-12-26', '2. Weihnachtstag']
		]);
	});

	it('kennt Mariä Himmelfahrt, Reformationstag und Buß- und Bettag nicht', () => {
		const h = holidaysInYear(2025);
		expect(h.has('2025-08-15')).toBe(false);
		expect(h.has('2025-10-31')).toBe(false);
		expect(h.has('2025-11-19')).toBe(false);
	});

	it('fasst zusammenfallende Feiertage zusammen (2008: 1. Mai = Himmelfahrt)', () => {
		expect(holidaysInYear(2008).get('2008-05-01')).toBe('Tag der Arbeit / Christi Himmelfahrt');
	});
});

describe('holidaysInMonth', () => {
	it('filtert auf den Monat', () => {
		expect([...holidaysInMonth(2026, 12).keys()]).toEqual(['2026-12-25', '2026-12-26']);
		expect(holidaysInMonth(2026, 2).size).toBe(0);
		expect([...holidaysInMonth(2025, 6)]).toEqual([
			['2025-06-09', 'Pfingstmontag'],
			['2025-06-19', 'Fronleichnam']
		]);
	});
});

describe('shortHolidayName', () => {
	it('kürzt alle Feiertage auf höchstens 11 Zeichen', () => {
		for (const name of holidaysInYear(2026).values()) {
			expect(shortHolidayName(name).length).toBeLessThanOrEqual(11);
		}
		expect(shortHolidayName('1. Weihnachtstag')).toBe('1. Weihn.');
		expect(shortHolidayName('Tag der Arbeit / Christi Himmelfahrt')).toBe('1. Mai/Himmelf.');
		expect(shortHolidayName('Unbekannt')).toBe('Unbekannt');
	});
});

import { describe, expect, it } from 'vitest';
import {
	SCHOOL_HOLIDAYS,
	schoolHolidayOn,
	schoolHolidayTitle,
	showsSchoolHolidayName
} from './school-holidays.ts';

const ORDER = ['Herbstferien', 'Weihnachtsferien', 'Osterferien', 'Pfingstferien', 'Sommerferien'];
const DATE_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

describe('SCHOOL_HOLIDAYS (Tabelle)', () => {
	it('enthält nur gültige Daten mit Beginn vor oder gleich Ende', () => {
		for (const h of SCHOOL_HOLIDAYS) {
			expect(h.from).toMatch(DATE_RE);
			expect(h.to).toMatch(DATE_RE);
			// Echte Kalendertage (kein 31.04.)
			for (const d of [h.from, h.to]) {
				expect(new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10)).toBe(d);
			}
			expect(h.from <= h.to).toBe(true);
		}
	});

	it('ist zeitlich sortiert und ohne Überschneidungen', () => {
		for (let i = 1; i < SCHOOL_HOLIDAYS.length; i++) {
			expect(SCHOOL_HOLIDAYS[i - 1].to < SCHOOL_HOLIDAYS[i].from).toBe(true);
		}
	});

	it('hat je Schuljahr Herbst-, Weihnachts-, Oster-, Pfingst- und Sommerferien in dieser Reihenfolge', () => {
		expect(SCHOOL_HOLIDAYS.length % ORDER.length).toBe(0);
		SCHOOL_HOLIDAYS.forEach((h, i) => expect(h.name).toBe(ORDER[i % ORDER.length]));
	});

	it('reicht vom Schuljahr 2025/26 bis zu den Sommerferien 2030', () => {
		expect(SCHOOL_HOLIDAYS[0]).toEqual({
			name: 'Herbstferien',
			from: '2025-10-27',
			to: '2025-10-31'
		});
		expect(SCHOOL_HOLIDAYS.at(-1)).toEqual({
			name: 'Sommerferien',
			from: '2030-07-25',
			to: '2030-09-07'
		});
	});

	it('Ferien dauern höchstens sieben Wochen (Schutz vor Tippfehlern im Jahr)', () => {
		for (const h of SCHOOL_HOLIDAYS) {
			const days = (Date.parse(h.to) - Date.parse(h.from)) / 86_400_000 + 1;
			expect(days).toBeLessThanOrEqual(49);
		}
	});
});

describe('schoolHolidayOn', () => {
	it('findet die Weihnachtsferien über den Jahreswechsel 2026/27', () => {
		expect(schoolHolidayOn('2026-12-23')?.name).toBe('Weihnachtsferien');
		expect(schoolHolidayOn('2027-01-01')?.name).toBe('Weihnachtsferien');
		expect(schoolHolidayOn('2027-01-09')?.name).toBe('Weihnachtsferien');
	});

	it('liefert null am Tag vor und nach den Ferien', () => {
		expect(schoolHolidayOn('2026-12-22')).toBeNull();
		expect(schoolHolidayOn('2027-01-10')).toBeNull();
	});

	it('kennt die Ferien der kommenden Jahre (2027 bis 2030)', () => {
		expect(schoolHolidayOn('2027-08-15')?.name).toBe('Sommerferien');
		expect(schoolHolidayOn('2028-06-06')?.name).toBe('Pfingstferien');
		expect(schoolHolidayOn('2029-11-02')?.name).toBe('Herbstferien');
		expect(schoolHolidayOn('2030-09-07')?.name).toBe('Sommerferien');
	});

	it('rechnet den schulfreien Gründonnerstag zu den Osterferien (2027, 2028)', () => {
		expect(schoolHolidayOn('2027-03-25')?.name).toBe('Osterferien');
		expect(schoolHolidayOn('2027-03-24')).toBeNull();
		expect(schoolHolidayOn('2028-04-13')?.name).toBe('Osterferien');
		expect(schoolHolidayOn('2028-04-12')).toBeNull();
	});

	it('liefert null außerhalb der hinterlegten Jahre', () => {
		expect(schoolHolidayOn('2024-08-01')).toBeNull();
		expect(schoolHolidayOn('2031-08-01')).toBeNull();
	});
});

describe('Anzeige', () => {
	it('Titel mit Zeitraum über den Jahreswechsel', () => {
		expect(
			schoolHolidayTitle({ name: 'Weihnachtsferien', from: '2026-12-23', to: '2027-01-09' })
		).toBe('Weihnachtsferien 23.12.2026 – 09.01.2027');
	});

	it('Name steht am ersten Ferientag und am ersten sichtbaren Tag laufender Ferien', () => {
		const weihnachten = schoolHolidayOn('2026-12-23');
		expect(showsSchoolHolidayName('2026-12-23', weihnachten, '2026-12-01')).toBe(true);
		expect(showsSchoolHolidayName('2026-12-24', weihnachten, '2026-12-01')).toBe(false);
		// Januar beginnt mitten in den Ferien
		expect(showsSchoolHolidayName('2027-01-01', weihnachten, '2027-01-01')).toBe(true);
		expect(showsSchoolHolidayName('2027-01-02', weihnachten, '2027-01-01')).toBe(false);
		expect(showsSchoolHolidayName('2026-12-01', null, '2026-12-01')).toBe(false);
	});
});

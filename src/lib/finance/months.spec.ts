import { describe, expect, it } from 'vitest';
import {
	addMonths,
	ALL_MONTHS,
	asOfLabel,
	asOfText,
	dayInMonth,
	dayLabel,
	daysInMonth,
	isMonth,
	maskHas,
	maskOf,
	monthLabel,
	monthOfDate,
	monthRange,
	monthShort,
	monthsOfMask,
	monthStart,
	previousDay
} from './months.ts';

describe('Monate (T-103)', () => {
	it('rechnet über Jahresgrenzen', () => {
		expect(addMonths('2026-12', 1)).toBe('2027-01');
		expect(addMonths('2024-01', -1)).toBe('2023-12');
		expect(addMonths('2026-05', -17)).toBe('2024-12');
		expect(addMonths('2026-05', 0)).toBe('2026-05');
	});

	it('erkennt gültige Monate zwischen 1990 und 2100', () => {
		expect(isMonth('2026-12')).toBe(true);
		expect(isMonth('1990-01')).toBe(true);
		expect(isMonth('2100-12')).toBe(true);
		for (const bad of ['2026-13', '2026-00', '1989-12', '2101-01', '2026-1', 'x', '', 202612]) {
			expect(isMonth(bad)).toBe(false);
		}
	});

	it('listet Monatsbereiche', () => {
		expect(monthRange('2026-11', '2027-02')).toEqual(['2026-11', '2026-12', '2027-01', '2027-02']);
		expect(monthRange('2026-03', '2026-02')).toEqual([]);
	});

	it('kennt Monatslängen und Schaltjahre', () => {
		expect(daysInMonth('2026-11')).toBe(30);
		expect(daysInMonth('2027-02')).toBe(28);
		expect(daysInMonth('2028-02')).toBe(29);
		expect(dayInMonth('2026-11', 31)).toBe('2026-11-30');
		expect(dayInMonth('2028-02', 30)).toBe('2028-02-29');
		expect(dayInMonth('2026-12', 5)).toBe('2026-12-05');
	});

	it('findet den Vortag, auch über Monats- und Jahresgrenzen', () => {
		expect(previousDay('2026-12-28')).toBe('2026-12-27');
		expect(previousDay('2027-01-01')).toBe('2026-12-31');
		expect(previousDay('2028-03-01')).toBe('2028-02-29');
	});

	it('liefert den Monat eines Zeitpunkts in Berlin', () => {
		expect(monthOfDate(new Date('2026-12-31T23:30:00Z'))).toBe('2027-01');
		expect(monthOfDate(new Date('2026-06-30T21:00:00Z'))).toBe('2026-06');
		expect(monthStart('2027-01').toISOString()).toBe('2027-01-01T00:00:00.000Z');
	});

	it('beschriftet Monate und Tage deutsch', () => {
		expect(monthLabel('2026-12')).toBe('Dezember 2026');
		expect(monthShort('2027-01')).toBe('01/2027');
		expect(dayLabel('2026-12-05')).toBe('5.12.');
	});

	it('Monatsmasken: monatlich, vierteljährlich ab Februar, jährlich im Januar', () => {
		expect(monthsOfMask(ALL_MONTHS)).toHaveLength(12);
		const quarterly = maskOf([2, 5, 8, 11]);
		expect(monthsOfMask(quarterly)).toEqual([2, 5, 8, 11]);
		expect(maskHas(quarterly, 1)).toBe(true);
		expect(maskHas(quarterly, 0)).toBe(false);
		expect(maskOf([1])).toBe(1);
	});
});

describe('Stichtag als Text (Issue #224)', () => {
	it('nennt den Tag nur, wenn er nicht der Monatsletzte ist', () => {
		expect(asOfLabel('2026-12-31')).toBe('12/2026');
		expect(asOfLabel('2028-02-28')).toBe('28.2.2028');
		expect(asOfLabel('2028-02-29')).toBe('02/2028');
		expect(asOfText('2026-11-30')).toBe('Ende November 2026');
		expect(asOfText('2026-12-05')).toBe('Stand 5.12.2026');
	});
});

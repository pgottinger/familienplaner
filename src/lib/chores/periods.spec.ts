import { describe, expect, it } from 'vitest';
import {
	addUnits,
	parsePeriod,
	periodEnd,
	periodStart,
	rotationIndex,
	sortByFrequency,
	startOfUnit
} from './periods.ts';

const day = { unit: 'day', count: 1 } as const;
const week = { unit: 'week', count: 1 } as const;
const twoWeeks = { unit: 'week', count: 2 } as const;
const month = { unit: 'month', count: 1 } as const;

describe('Zeiträume', () => {
	it('Beginn der Einheit', () => {
		expect(startOfUnit('week', '2026-12-13')).toBe('2026-12-07'); // Sonntag
		expect(startOfUnit('week', '2026-12-14')).toBe('2026-12-14');
		expect(startOfUnit('month', '2026-12-13')).toBe('2026-12-01');
		expect(startOfUnit('day', '2026-12-13')).toBe('2026-12-13');
	});

	it('Monate über den Jahreswechsel', () => {
		expect(addUnits('month', '2026-12-01', 1)).toBe('2027-01-01');
		expect(addUnits('month', '2027-01-01', -1)).toBe('2026-12-01');
		expect(addUnits('month', '2026-11-01', 14)).toBe('2028-01-01');
	});

	it('Zeitraum für ein Datum, auch vor dem Anker', () => {
		expect(periodStart(week, '2026-12-07', '2026-12-20')).toBe('2026-12-14');
		expect(periodStart(twoWeeks, '2026-12-07', '2026-12-20')).toBe('2026-12-07');
		expect(periodStart(twoWeeks, '2026-12-07', '2026-12-21')).toBe('2026-12-21');
		expect(periodStart(twoWeeks, '2026-12-07', '2026-12-06')).toBe('2026-11-23');
		expect(periodStart(month, '2026-12-01', '2027-02-28')).toBe('2027-02-01');
		expect(periodStart(day, '2026-12-01', '2026-12-05')).toBe('2026-12-05');
	});

	it('Ende eines Zeitraums', () => {
		expect(periodEnd(week, '2026-12-14')).toBe('2026-12-20');
		expect(periodEnd(twoWeeks, '2026-12-14')).toBe('2026-12-27');
		expect(periodEnd(month, '2027-02-01')).toBe('2027-02-28');
		expect(periodEnd(day, '2026-12-14')).toBe('2026-12-14');
	});
});

describe('Rotation', () => {
	it('geht je Zeitraum eine Person weiter, auch rückwärts', () => {
		const at = (date: string) => rotationIndex(week, '2026-12-14', 1, 3, date);
		expect(at('2026-12-14')).toBe(1);
		expect(at('2026-12-20')).toBe(1);
		expect(at('2026-12-21')).toBe(2);
		expect(at('2026-12-28')).toBe(0);
		expect(at('2026-12-07')).toBe(0);
		expect(at('2026-11-30')).toBe(2);
	});

	it('wechselt bei „alle 2 Wochen“ nur jede zweite Woche', () => {
		const at = (date: string) => rotationIndex(twoWeeks, '2026-12-14', 0, 2, date);
		expect([at('2026-12-14'), at('2026-12-21'), at('2026-12-28'), at('2027-01-04')]).toEqual([
			0, 0, 1, 1
		]);
	});

	it('monatlich und täglich', () => {
		expect(rotationIndex(month, '2026-12-01', 0, 3, '2027-02-15')).toBe(2);
		expect(rotationIndex(day, '2026-12-13', 0, 2, '2026-12-16')).toBe(1);
		expect(rotationIndex(day, '2026-12-13', 0, 0, '2026-12-16')).toBe(-1);
	});
});

describe('Formularwerte', () => {
	it('nimmt nur bekannte Zeiträume an', () => {
		expect(parsePeriod('week:2')).toEqual(twoWeeks);
		expect(parsePeriod('week:3')).toBeNull();
		expect(parsePeriod('')).toBeNull();
	});
});

describe('Sortieren nach Wiederholung', () => {
	it('stellt tägliche vor wöchentliche, zweiwöchentliche und monatliche Aufgaben', () => {
		const items = [
			{ name: 'Fenster', frequency: month },
			{ name: 'Bad', frequency: twoWeeks },
			{ name: 'Müll', frequency: week },
			{ name: 'Spülmaschine', frequency: day }
		];
		expect(sortByFrequency(items).map((i) => i.name)).toEqual([
			'Spülmaschine',
			'Müll',
			'Bad',
			'Fenster'
		]);
	});

	it('behält bei gleicher Wiederholung die eigene Reihenfolge und ändert die Eingabe nicht', () => {
		const items = [
			{ name: 'Staubsaugen', frequency: week },
			{ name: 'Tisch decken', frequency: day },
			{ name: 'Müll', frequency: week },
			{ name: 'Blumen', frequency: day }
		];
		expect(sortByFrequency(items).map((i) => i.name)).toEqual([
			'Tisch decken',
			'Blumen',
			'Staubsaugen',
			'Müll'
		]);
		expect(items[0].name).toBe('Staubsaugen');
	});
});

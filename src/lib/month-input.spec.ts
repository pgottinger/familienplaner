import { describe, expect, it } from 'vitest';
import {
	joinMonthValue,
	MONTH_OPTIONS,
	monthField,
	pickMonth,
	splitMonthValue
} from './month-input.ts';

const form = (entries: Record<string, string>) => {
	const f = new FormData();
	for (const [k, v] of Object.entries(entries)) f.set(k, v);
	return f;
};

describe('Monatsauswahl', () => {
	it('bietet zwölf Monate mit zweistelligen Werten', () => {
		expect(MONTH_OPTIONS).toHaveLength(12);
		expect(MONTH_OPTIONS[0]).toEqual({ value: '01', label: 'Jan' });
		expect(MONTH_OPTIONS[11]).toEqual({ value: '12', label: 'Dez' });
	});

	it.each(['2027-03', '2027-', '-03', ''])('zerlegt „%s“ und setzt es gleich zusammen', (v) => {
		const { year, month } = splitMonthValue(v);
		expect(joinMonthValue(year, month)).toBe(v);
	});

	it('ein Monat ohne Jahr bekommt das laufende Jahr, ein vorhandenes Jahr bleibt', () => {
		expect(pickMonth('', '03', 2026)).toBe('2026-03');
		expect(pickMonth('2031-12', '03', 2026)).toBe('2031-03');
	});

	it('„–“ leert das ganze Feld', () => {
		expect(pickMonth('2031-12', '', 2026)).toBe('');
	});

	it('liest Monat und Jahr aus dem Formular', () => {
		expect(monthField(form({ 'ab-monat': '03', 'ab-jahr': ' 2027 ' }), 'ab')).toBe('2027-03');
		expect(monthField(form({ 'ab-monat': '', 'ab-jahr': '' }), 'ab')).toBe('');
	});

	it('halb ausgefüllt bleibt unvollständig statt leer', () => {
		expect(monthField(form({ 'ab-monat': '03', 'ab-jahr': '' }), 'ab')).toBe('-03');
		expect(monthField(form({ 'ab-monat': '', 'ab-jahr': '2027' }), 'ab')).toBe('2027-');
	});

	it('nimmt sonst den Wert unter dem Namen selbst, fehlend = leer', () => {
		expect(monthField(form({ ab: '2027-03' }), 'ab')).toBe('2027-03');
		expect(monthField(form({}), 'ab')).toBe('');
	});
});

import { describe, expect, it } from 'vitest';
import { depositMonths, intervalLabel, nextDeposit } from './deposits.ts';

const once = { month: '2027-03', everyMonths: 0, toMonth: null };
const yearly = { month: '2027-03', everyMonths: 12, toMonth: null };

describe('Monate der Einmalzahlungen', () => {
	it('einmalig: nur der eine Monat, nicht nach dem Ende des Zeitraums', () => {
		expect(depositMonths(once, '2030-12')).toEqual(['2027-03']);
		expect(depositMonths(once, '2027-02')).toEqual([]);
	});

	it('jährlich: jedes Jahr im selben Monat bis zum Ende des Zeitraums', () => {
		expect(depositMonths(yearly, '2029-03')).toEqual(['2027-03', '2028-03', '2029-03']);
		expect(depositMonths(yearly, '2029-02')).toEqual(['2027-03', '2028-03']);
	});

	it('„bis“ zählt mit, auch wenn es zwischen zwei Zahlungen liegt', () => {
		expect(depositMonths({ ...yearly, toMonth: '2028-03' }, '2040-01')).toEqual([
			'2027-03',
			'2028-03'
		]);
		expect(depositMonths({ ...yearly, toMonth: '2029-01' }, '2040-01')).toHaveLength(2);
	});

	it('vierteljährlich über den Jahreswechsel', () => {
		expect(depositMonths({ month: '2026-11', everyMonths: 3, toMonth: null }, '2027-06')).toEqual([
			'2026-11',
			'2027-02',
			'2027-05'
		]);
	});

	it.each([
		[once, '2027-03', '2027-03'],
		[once, '2027-04', null],
		[yearly, '2026-01', '2027-03'],
		[yearly, '2028-04', '2029-03'],
		[{ ...yearly, toMonth: '2028-12' }, '2028-04', null]
	])('nächste Zahlung von %o ab %s ist %s', (d, from, expected) => {
		expect(nextDeposit(d, from)).toBe(expected);
	});

	it('nennt den Abstand als Text', () => {
		expect([0, 12, 6, 3, 4].map(intervalLabel)).toEqual([
			'einmalig',
			'jährlich',
			'halbjährlich',
			'vierteljährlich',
			'alle 4 Monate'
		]);
	});
});

import { describe, expect, it } from 'vitest';
import { berlinParts, fromMinutes, isDate, isTime, normalizeTime, toMinutes } from './time.ts';

describe('Uhrzeiten', () => {
	it.each([
		['7:45', '07:45'],
		['07:45', '07:45'],
		['7.45', '07:45'],
		[' 13:05 ', '13:05'],
		['23:59', '23:59'],
		['00:00', '00:00']
	])('normalizeTime(%s) ergibt %s', (input, expected) => {
		expect(normalizeTime(input)).toBe(expected);
	});

	it.each(['25:00', '24:00', '7:60', '745', '', 'abc', '7:5'])(
		'normalizeTime(%s) lehnt ab',
		(input) => {
			expect(normalizeTime(input)).toBeNull();
		}
	);

	it('isTime verlangt zwei Stellen für die Stunde', () => {
		expect(isTime('07:45')).toBe(true);
		expect(isTime('7:45')).toBe(false);
	});

	it('Minuten hin und zurück', () => {
		expect(toMinutes('13:05')).toBe(785);
		expect(fromMinutes(785)).toBe('13:05');
		expect(fromMinutes(-5)).toBe('00:00');
		expect(fromMinutes(5000)).toBe('23:59');
	});
});

describe('Tage', () => {
	it('29.02. gilt nur im Schaltjahr', () => {
		expect(isDate('2028-02-29')).toBe(true);
		expect(isDate('2027-02-29')).toBe(false);
	});

	it.each(['2026-13-01', '2026-12-32', '17.12.2026', '', '2026-1-01'])('%s ist kein Tag', (v) => {
		expect(isDate(v)).toBe(false);
	});

	it('berlinParts rechnet in Berliner Zeit (Winter und Sommer)', () => {
		expect(berlinParts(new Date('2026-12-17T23:30:00Z'))).toEqual({
			date: '2026-12-18',
			time: '00:30'
		});
		expect(berlinParts(new Date('2027-07-01T22:15:00Z'))).toEqual({
			date: '2027-07-02',
			time: '00:15'
		});
	});
});

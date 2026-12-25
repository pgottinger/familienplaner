import { describe, expect, it } from 'vitest';
import { fromMinutes, isTime, normalizeTime, toMinutes } from './time.ts';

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

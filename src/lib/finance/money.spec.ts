import { describe, expect, it } from 'vitest';
import { euroInput, formatEuro, MAX_CENTS, parseEuro, roundDiv } from './money.ts';

describe('parseEuro (T-100)', () => {
	it.each([
		['1.234,56', 123456],
		['1234,5', 123450],
		['0,01', 1],
		['-12,30', -1230],
		['−12,30', -1230],
		['+5', 500],
		['12.5', 1250],
		['12.50', 1250],
		['1.234', 123400],
		['1.234.567,89', 123456789],
		[' 1 234,00 € ', 123400],
		['0', 0],
		['-0', 0]
	])('„%s“ ergibt %i Cent', (input, cents) => {
		expect(parseEuro(input)).toEqual({ ok: true, cents });
	});

	it.each(['', ' ', 'abc', '1e5', '1,234', '1.23.4', '12,', ',5', '--5', '1,2,3'])(
		'„%s“ ist kein Betrag',
		(input) => {
			expect(parseEuro(input).ok).toBe(false);
		}
	);

	it('lehnt Beträge über 10 Mio. € ab, 10 Mio. € genau gehen', () => {
		expect(parseEuro('10.000.000,00')).toEqual({ ok: true, cents: MAX_CENTS });
		const over = parseEuro('10.000.000,01');
		expect(over.ok).toBe(false);
		expect(over.ok === false && over.error).toContain('10.000.000,00 €');
		expect(parseEuro('99999999999999999999').ok).toBe(false);
	});
});

describe('formatEuro (T-101)', () => {
	it.each([
		[123456, '1.234,56 €'],
		[-5, '−0,05 €'],
		[0, '0,00 €'],
		[100000000000, '1.000.000.000,00 €'],
		[1000000000, '10.000.000,00 €']
	])('%i Cent → %s', (cents, text) => {
		expect(formatEuro(cents)).toBe(text);
	});

	it('zeigt auf Wunsch ein Plus, ohne Symbol oder ganze Euro (U-2)', () => {
		expect(formatEuro(97500, { plus: true })).toBe('+975,00 €');
		expect(formatEuro(0, { plus: true })).toBe('0,00 €');
		expect(formatEuro(-245, { symbol: false })).toBe('−2,45');
		expect(formatEuro(608850, { whole: true })).toBe('6.089 €');
		expect(formatEuro(-50, { whole: true })).toBe('−1 €');
	});

	it('schreibt Beträge für Eingabefelder mit normalem Minus, die wieder lesbar sind', () => {
		expect(euroInput(-123456)).toBe('-1.234,56');
		expect(parseEuro(euroInput(-123456))).toEqual({ ok: true, cents: -123456 });
	});
});

describe('roundDiv (T-102)', () => {
	it.each([
		[1, 2, 1],
		[-1, 2, -1],
		[49999, 100000, 0],
		[-49999, 100000, 0],
		[31000, 12, 2583],
		[9500, 12, 792],
		[6, 12, 1],
		[5, 12, 0],
		[-10000, 12, -833],
		[1, -2, -1],
		[0, 7, 0]
	])('%i / %i = %i', (n, d, q) => {
		expect(roundDiv(n, d)).toBe(q);
	});

	it('rechnet große Zwischenwerte exakt (BigInt)', () => {
		const big = 2n ** 60n + 1n;
		expect(roundDiv(big * 3n, 3n * 2n ** 20n)).toBe(2 ** 40);
	});

	it('wirft bei Division durch 0', () => {
		expect(() => roundDiv(1, 0)).toThrow(RangeError);
	});
});

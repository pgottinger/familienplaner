import { describe, expect, it } from 'vitest';
import { rotationAllowed, rotationForFrequency, rotationOrder } from './form.ts';

const anna = { id: 'a', name: 'Anna' };
const ben = { id: 'b', name: 'Ben' };
const clara = { id: 'c', name: 'Clara' };

describe('rotationOrder', () => {
	it('stellt die gewählten Personen in ihrer Reihenfolge vor die übrigen', () => {
		expect(rotationOrder([anna, ben, clara], ['c', 'a']).map((p) => p.id)).toEqual(['c', 'a', 'b']);
	});

	it('übergeht gewählte Personen, die es nicht mehr gibt', () => {
		expect(rotationOrder([anna, ben], ['geloescht', 'b']).map((p) => p.id)).toEqual(['b', 'a']);
	});

	it('behält ohne Auswahl die Reihenfolge der Familie', () => {
		expect(rotationOrder([anna, ben, clara], []).map((p) => p.id)).toEqual(['a', 'b', 'c']);
	});
});

describe('rotationAllowed', () => {
	it('lässt nur Wechsel zu, die nicht öfter sind als die Aufgabe', () => {
		expect(rotationAllowed('week:1', 'day:1')).toBe(false);
		expect(rotationAllowed('week:1', 'week:1')).toBe(true);
		expect(rotationAllowed('week:1', 'month:1')).toBe(true);
	});

	it('behandelt eine ungültige Häufigkeit wie „täglich“', () => {
		expect(rotationAllowed('quatsch', 'day:1')).toBe(true);
	});
});

describe('rotationForFrequency', () => {
	it('setzt den Wechsel auf die Häufigkeit, wenn er sonst öfter wäre', () => {
		expect(rotationForFrequency('week:2', 'week:1')).toBe('week:2');
	});

	it('behält einen selteneren oder gleich häufigen Wechsel', () => {
		expect(rotationForFrequency('week:1', 'month:1')).toBe('month:1');
		expect(rotationForFrequency('week:1', 'week:1')).toBe('week:1');
	});

	it('ersetzt einen ungültigen Wechsel durch die Häufigkeit', () => {
		expect(rotationForFrequency('day:1', '')).toBe('day:1');
	});
});

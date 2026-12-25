import { describe, expect, it } from 'vitest';
import { FAMILY_COLOR, colorsFor, eventBackground, eventColors, stripe, tint } from './colors.ts';

describe('colors', () => {
	it('tint und Hintergrund', () => {
		expect(tint('#2563eb', 20)).toBe('color-mix(in srgb, #2563eb 20%, transparent)');
		expect(eventBackground([])).toBe(tint(FAMILY_COLOR, 20));
		expect(eventBackground(['#111111'])).toBe(tint('#111111', 20));
		expect(eventBackground(['#111111', '#222222'], 30)).toBe(
			`linear-gradient(to right, ${tint('#111111', 30)}, ${tint('#222222', 30)})`
		);
	});

	it('stripe mit harten Übergängen', () => {
		expect(stripe(['#111111'])).toBe('#111111');
		expect(stripe(['#111111', '#222222'])).toBe(
			'linear-gradient(to bottom, #111111 0.00% 50.00%, #222222 50.00% 100.00%)'
		);
	});

	it('colorsFor in Spaltenreihenfolge, unbekannte ignoriert', () => {
		const persons = [
			{ id: 'a', name: 'A', kuerzel: 'A', farbe: '#a' },
			{ id: 'b', name: 'B', kuerzel: 'B', farbe: '#b' }
		];
		expect(colorsFor(['b', 'x', 'a'], persons)).toEqual(['#a', '#b']);
	});
});

describe('eventColors', () => {
	const persons = [
		{ id: 'a', name: 'Anna', kuerzel: 'A', farbe: '#111111' },
		{ id: 'b', name: 'Ben', kuerzel: 'B', farbe: '#222222' }
	];

	it('nimmt die Farben der Personen in Spaltenreihenfolge', () => {
		expect(eventColors(['b', 'a'], persons)).toEqual(['#111111', '#222222']);
	});

	it('nimmt ohne bekannte Person die Farbe der Familie', () => {
		expect(eventColors([], persons)).toEqual([FAMILY_COLOR]);
		expect(eventColors(['geloescht'], persons)).toEqual([FAMILY_COLOR]);
	});
});

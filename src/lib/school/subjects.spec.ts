import { describe, expect, it } from 'vitest';
import { suggestKuerzel } from './subjects.ts';

describe('suggestKuerzel', () => {
	it('nimmt den Anfangsbuchstaben', () => {
		expect(suggestKuerzel('Mathe', [])).toBe('M');
	});

	it('weicht bei Konflikt auf mehr Buchstaben aus (ohne Groß-/Kleinschreibung)', () => {
		expect(suggestKuerzel('Musik', ['m'])).toBe('Mu');
		expect(suggestKuerzel('Musik', ['M', 'Mu'])).toBe('Mus');
	});

	it('nimmt bei mehreren Wörtern die Anfangsbuchstaben', () => {
		expect(suggestKuerzel('Bildende Kunst', [])).toBe('BK');
		expect(suggestKuerzel('Bildende Kunst', ['BK'])).toBe('B');
	});

	it('gibt leer zurück, wenn nichts passt oder keine Buchstaben da sind', () => {
		expect(suggestKuerzel('Ab', ['A', 'Ab'])).toBe('');
		expect(suggestKuerzel('  ', [])).toBe('');
	});

	it('kommt mit Umlauten zurecht', () => {
		expect(suggestKuerzel('ökologie', [])).toBe('Ö');
	});
});

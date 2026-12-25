import { describe, expect, it } from 'vitest';
import { moveId, neighboursAt } from './reorder.ts';

describe('moveId', () => {
	it('verschiebt einen Eintrag eine Stelle nach oben oder unten', () => {
		expect(moveId(['a', 'b', 'c'], 1, 0)).toEqual(['b', 'a', 'c']);
		expect(moveId(['a', 'b', 'c'], 1, 2)).toEqual(['a', 'c', 'b']);
	});

	it('lässt die Reihenfolge außerhalb der Liste unverändert', () => {
		expect(moveId(['a', 'b'], 0, -1)).toEqual(['a', 'b']);
		expect(moveId(['a', 'b'], 1, 2)).toEqual(['a', 'b']);
	});

	it('verändert die übergebene Liste nicht', () => {
		const ids = ['a', 'b'];
		moveId(ids, 0, 1);
		expect(ids).toEqual(['a', 'b']);
	});
});

describe('neighboursAt', () => {
	it('nennt den folgenden als beforeId und den vorigen als afterId', () => {
		expect(neighboursAt(['a', 'b', 'c'], 1)).toEqual({ beforeId: 'c', afterId: 'a' });
	});

	it('gibt am Anfang und Ende leere Nachbarn', () => {
		expect(neighboursAt(['a', 'b'], 0)).toEqual({ beforeId: 'b', afterId: '' });
		expect(neighboursAt(['a', 'b'], 1)).toEqual({ beforeId: '', afterId: 'a' });
	});
});

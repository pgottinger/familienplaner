import { describe, expect, it } from 'vitest';
import {
	feedDetail,
	kindCount,
	standingBreakdown,
	sundayOf,
	weekRangeShort,
	weeksWithPoints
} from './format.ts';

const none = { chore: 0, todo: 0, shopping: 0, rating: 0 };

describe('kindCount', () => {
	it.each([
		[1, 'chore', '1 Aufgabe'],
		[2, 'chore', '2 Aufgaben'],
		[0, 'todo', '0 Todos'],
		[1, 'shopping', '1 Einkauf'],
		[3, 'shopping', '3 Einkäufe'],
		[1, 'rating', '1 Bewertung']
	] as const)('schreibt %i × %s als „%s“', (n, kind, text) => {
		expect(kindCount(n, kind)).toBe(text);
	});
});

describe('standingBreakdown', () => {
	it('zählt nur Bereiche mit Erledigungen in fester Reihenfolge', () => {
		expect(standingBreakdown({ counts: { ...none, rating: 1, chore: 2 }, takenOver: 0 })).toBe(
			'2 Aufgaben · 1 Bewertung'
		);
	});

	it('nennt übernommene Aufgaben in Klammern', () => {
		expect(standingBreakdown({ counts: { ...none, chore: 2, shopping: 1 }, takenOver: 1 })).toBe(
			'2 Aufgaben (1 übernommen) · 1 Einkauf'
		);
	});

	it('ist ohne Erledigungen leer', () => {
		expect(standingBreakdown({ counts: none, takenOver: 0 })).toBe('');
	});
});

describe('feedDetail', () => {
	it('beschreibt jede Art von Erledigung', () => {
		expect(feedDetail({ kind: 'chore', takenOver: false, count: null })).toBe('Aufgabe');
		expect(feedDetail({ kind: 'chore', takenOver: true, count: null })).toBe('Aufgabe, übernommen');
		expect(feedDetail({ kind: 'todo', takenOver: false, count: null })).toBe('Todo');
		expect(feedDetail({ kind: 'shopping', takenOver: false, count: 12 })).toBe(
			'Einkauf, 12 Artikel'
		);
		expect(feedDetail({ kind: 'shopping', takenOver: false, count: null })).toBe(
			'Einkauf, 0 Artikel'
		);
		expect(feedDetail({ kind: 'rating', takenOver: false, count: null })).toBe('Gericht bewertet');
	});
});

describe('weeksWithPoints', () => {
	it('schneidet ältere Wochen ohne Sieger ab, behält aber Lücken dazwischen', () => {
		const history = [
			{ start: '2026-12-14', winners: ['Anna'] },
			{ start: '2026-12-07', winners: [] },
			{ start: '2026-11-30', winners: ['Ben'] },
			{ start: '2026-11-23', winners: [] }
		];
		expect(weeksWithPoints(history).map((w) => w.start)).toEqual([
			'2026-12-14',
			'2026-12-07',
			'2026-11-30'
		]);
	});

	it('gibt ohne Sieger keine Wochen zurück', () => {
		expect(weeksWithPoints([{ winners: [] }])).toEqual([]);
	});
});

describe('Wochenzeitraum', () => {
	it('findet den Sonntag auch über Monats- und Jahreswechsel', () => {
		expect(sundayOf('2026-12-28')).toBe('2027-01-03');
		expect(sundayOf('2028-02-28')).toBe('2028-03-05'); // Schaltjahr
	});

	it('schreibt die Woche kurz mit Tag und Monat', () => {
		expect(weekRangeShort('2026-12-28')).toBe('28.12.–3.1.');
		// Umstellung auf Sommerzeit am 28.03.2027 verschiebt nichts.
		expect(weekRangeShort('2027-03-22')).toBe('22.3.–28.3.');
	});
});

import { describe, expect, it } from 'vitest';
import type { Purchase } from '../db/schema.ts';
import { berlinDay, computeStats, parsePeriod, weekStart } from './stats.ts';

const NOW = new Date('2026-12-10T12:00:00Z'); // Donnerstag
const at = (day: string, hour = 10) => new Date(`${day}T${String(hour).padStart(2, '0')}:00:00Z`);
const persons = [
	{ id: 'p1', name: 'Peter', farbe: '#2563eb', kuerzel: 'P' },
	{ id: 'p2', name: 'Anna', farbe: '#dc2626', kuerzel: 'A' }
];
let n = 0;
function row(
	day: string,
	name: string,
	list = 'l1',
	personId: string | null = 'p1',
	hour = 10
): Purchase {
	return {
		id: `r${n++}`,
		articleId: `a-${name}`,
		name,
		quantity: null,
		listId: list,
		listName: list === 'l1' ? 'Rewe' : 'dm',
		personId,
		boughtAt: at(day, hour),
		source: 'manuell'
	};
}

describe('Hilfsfunktionen', () => {
	it('berlinDay nutzt die Berliner Zeitzone', () => {
		expect(berlinDay(new Date('2026-12-09T23:30:00Z'))).toBe('2026-12-10');
	});
	it('weekStart liefert den Montag', () => {
		expect(weekStart('2026-12-10')).toBe('2026-12-07');
		expect(weekStart('2026-12-07')).toBe('2026-12-07');
		expect(weekStart('2026-12-13')).toBe('2026-12-07');
	});
	it('parsePeriod fällt auf 3 Monate zurück', () => {
		expect(parsePeriod('30')).toBe('30');
		expect(parsePeriod('quatsch')).toBe('90');
		expect(parsePeriod(null)).toBe('90');
	});
});

describe('computeStats', () => {
	const rows = [
		row('2026-11-12', 'Milch'),
		row('2026-11-12', 'Brot'),
		row('2026-11-19', 'Milch', 'l1', 'p2'),
		row('2026-11-26', 'Milch'),
		row('2026-11-26', 'Zahnpasta', 'l2', 'p2'),
		row('2026-12-03', 'Milch'),
		row('2026-12-03', 'Brot', 'l1', 'p1', 18) // gleicher Tag, gleiche Liste = gleicher Einkauf
	];
	const s = computeStats(rows, persons, 90, NOW, at('2026-11-12'));

	it('zählt Artikel und Einkäufe (Liste × Tag)', () => {
		expect(s.totalItems).toBe(7);
		expect(s.totalTrips).toBe(5);
		expect(s.itemsPerTrip).toBe(1.4);
	});

	it('am meisten gekaufte Artikel mit Durchschnittsabstand', () => {
		expect(s.topArticles.map((a) => [a.name, a.count])).toEqual([
			['Milch', 4],
			['Brot', 2],
			['Zahnpasta', 1]
		]);
		expect(s.topArticles[0].avgIntervalDays).toBe(7);
		expect(s.topArticles[1].avgIntervalDays).toBe(21);
		expect(s.topArticles[2].avgIntervalDays).toBeNull();
	});

	it('Einkäufe pro Woche beziehen sich auf die Zeit seit dem ersten Kauf', () => {
		// 12.11. bis 10.12. = 29 Tage, 5 Einkäufe → 5 / 29 × 7 ≈ 1,2
		expect(s.tripsPerWeek).toBe(1.2);
	});

	it('mittelt mindestens über eine Woche (kein Hochrechnen eines einzelnen Tages)', () => {
		const today = [row('2026-12-10', 'Milch'), row('2026-12-10', 'Zahnpasta', 'l2')];
		const t = computeStats(today, persons, 90, NOW, at('2026-12-10'));
		expect(t.totalTrips).toBe(2);
		expect(t.tripsPerWeek).toBe(2);
		expect(t.shortHistory).toBe(true);
		expect(s.shortHistory).toBe(false);
	});

	it('Verlauf in lückenlosen Wochen', () => {
		expect(s.granularity).toBe('week');
		expect(s.buckets.map((b) => [b.start, b.trips])).toEqual([
			['2026-11-09', 1],
			['2026-11-16', 1],
			['2026-11-23', 2],
			['2026-11-30', 1],
			['2026-12-07', 0]
		]);
	});

	it('Aufteilung nach Liste und Person', () => {
		expect(s.byList.map((l) => [l.name, l.trips, l.items])).toEqual([
			['Rewe', 4, 6],
			['dm', 1, 1]
		]);
		expect(s.byPerson.map((p) => [p.name, p.trips, p.items])).toEqual([
			['Peter', 3, 5],
			['Anna', 2, 2]
		]);
	});

	it('Monatsverlauf ab 12 Monaten', () => {
		const m = computeStats(rows, persons, 365, NOW, at('2026-11-12'));
		expect(m.granularity).toBe('month');
		expect(m.buckets.map((b) => [b.start, b.trips])).toEqual([
			['2026-11-01', 4],
			['2026-12-01', 1]
		]);
	});

	it('gelöschte Liste und Person bleiben lesbar', () => {
		const r = { ...row('2026-12-01', 'Käse'), listId: null, listName: 'Markt', personId: 'weg' };
		const x = computeStats([r], persons, 30, NOW, r.boughtAt);
		expect(x.byList[0].name).toBe('Markt');
		expect(x.byPerson[0].name).toBe('Gelöschte Person');
	});

	it('leere Historie', () => {
		const e = computeStats([], persons, 90, NOW, null);
		expect(e.totalTrips).toBe(0);
		expect(e.itemsPerTrip).toBe(0);
		expect(e.topArticles).toEqual([]);
		expect(e.buckets).toHaveLength(1);
	});
});

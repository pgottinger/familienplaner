import { describe, expect, it } from 'vitest';
import { noteLines, occurrenceLabel, weekRangeLabel } from './format.ts';

describe('Notiz als Aufzählung', () => {
	it('macht aus jeder Zeile einen Punkt und entfernt eigene Aufzählungszeichen', () => {
		expect(noteLines('- Gelbe Tonne\r\n\n* Papier  \n• Glas\nBio')).toEqual([
			'Gelbe Tonne',
			'Papier',
			'Glas',
			'Bio'
		]);
	});

	it('leer bleibt leer; Bindestrich mitten im Wort bleibt', () => {
		expect(noteLines(null)).toEqual([]);
		expect(noteLines('  \n ')).toEqual([]);
		expect(noteLines('-20 °C Waschgang')).toEqual(['-20 °C Waschgang']);
	});
});

describe('Beschriftungen', () => {
	it('Mal einer Aufgabe', () => {
		const week = { unit: 'week', count: 1 } as const;
		expect(
			occurrenceLabel({ unit: 'day', count: 1 }, '2026-12-13', '2026-12-13', '2026-12-13')
		).toBe('heute');
		expect(occurrenceLabel(week, '2026-12-14', '2026-12-20', '2026-12-13')).toBe('bis So, 20.12.');
		expect(
			occurrenceLabel({ unit: 'month', count: 1 }, '2027-01-01', '2027-01-31', '2026-12-13')
		).toBe('Januar 2027');
	});

	it('Wochenbereich', () => {
		expect(weekRangeLabel('2026-12-07', '2026-12-13')).toBe('7.–13. Dezember');
		expect(weekRangeLabel('2026-12-28', '2027-01-03')).toBe('28. Dez. – 3. Jan.');
	});
});

import { describe, expect, it } from 'vitest';
import { focusDate, focusLabel, nextWeekday, weekdaysFrom } from './focus.ts';

describe('focusDate (Umschaltung um 15 Uhr, E-4)', () => {
	it.each([
		['2026-12-17T13:59:00Z', '2026-12-17', 'Do 14:59 MEZ ist noch heute'],
		['2026-12-17T14:00:00Z', '2026-12-18', 'Do 15:00 MEZ ist schon Freitag'],
		['2026-12-18T14:00:00Z', '2026-12-21', 'Fr 15:00 MEZ springt auf Montag'],
		['2026-12-18T13:00:00Z', '2026-12-18', 'Fr 14:00 MEZ bleibt Freitag'],
		['2027-03-29T12:59:00Z', '2027-03-29', 'Mo 14:59 MESZ (Tag nach der Sommerzeit) noch heute'],
		['2027-03-29T13:00:00Z', '2027-03-30', 'Mo 15:00 MESZ schaltet um'],
		['2026-10-26T13:59:00Z', '2026-10-26', 'Mo 14:59 MEZ (Tag nach der Winterzeit) noch heute'],
		['2026-10-26T14:00:00Z', '2026-10-27', 'Mo 15:00 MEZ schaltet um'],
		['2026-12-17T23:30:00Z', '2026-12-18', '23:30 UTC ist in Berlin schon Freitag'],
		['2026-12-19T08:00:00Z', '2026-12-21', 'Samstagvormittag zeigt Montag'],
		['2026-12-20T20:00:00Z', '2026-12-21', 'Sonntagabend zeigt Montag']
	])('%s → %s (%s)', (now, expected) => {
		expect(focusDate(new Date(now))).toBe(expected);
	});

	it('am letzten Schultag vor den Ferien nach 15 Uhr ist der erste Ferientag gemeint', () => {
		// Di 22.12.2026 16:00 MEZ → Mi 23.12. (Weihnachtsferien; die Karte zeigt den Hinweis)
		expect(focusDate(new Date('2026-12-22T15:00:00Z'))).toBe('2026-12-23');
	});
});

describe('Werktage', () => {
	it('nextWeekday lässt Werktage stehen und springt vom Wochenende auf Montag', () => {
		expect(nextWeekday('2026-12-17')).toBe('2026-12-17');
		expect(nextWeekday('2026-12-19')).toBe('2026-12-21');
		expect(nextWeekday('2026-12-20')).toBe('2026-12-21');
	});

	it('weekdaysFrom liefert die nächsten Werktage über Wochenende und Jahreswechsel', () => {
		expect(weekdaysFrom('2026-12-31', 3)).toEqual(['2026-12-31', '2027-01-01', '2027-01-04']);
		expect(weekdaysFrom('2026-12-19', 2)).toEqual(['2026-12-21', '2026-12-22']);
	});
});

describe('focusLabel', () => {
	it('nennt heute, morgen oder den Wochentag', () => {
		expect(focusLabel('2026-12-17', '2026-12-17')).toBe('heute');
		expect(focusLabel('2026-12-18', '2026-12-17')).toBe('morgen');
		expect(focusLabel('2026-12-21', '2026-12-18')).toBe('Montag');
	});
});

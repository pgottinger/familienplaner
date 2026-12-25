import { describe, expect, it } from 'vitest';
import { todayInBerlin } from '../../dates.ts';
import { dueInfo, formatShortDate } from './dates.ts';

describe('dueInfo', () => {
	const today = '2026-12-10'; // Donnerstag

	it('liefert relative Texte', () => {
		expect(dueInfo('2026-12-10', today)).toEqual({ label: 'heute', tone: 'today' });
		expect(dueInfo('2026-12-11', today)).toEqual({ label: 'morgen', tone: 'soon' });
		expect(dueInfo('2026-12-09', today)).toEqual({
			label: 'überfällig seit gestern',
			tone: 'overdue'
		});
		expect(dueInfo('2026-12-08', today)).toEqual({
			label: 'überfällig seit 2 Tagen',
			tone: 'overdue'
		});
		expect(dueInfo('2026-12-12', today)).toEqual({ label: 'Sa, 12.12.', tone: 'later' });
	});

	it('zeigt das Jahr nur bei anderem Jahr', () => {
		expect(formatShortDate('2027-01-08', today)).toBe('Fr, 08.01.2027');
		expect(formatShortDate('2026-12-18', today)).toBe('Fr, 18.12.');
	});

	it('„morgen“ wird nach Mitternacht in Berlin zu „heute“', () => {
		const due = '2026-12-11';
		const before = todayInBerlin(new Date('2026-12-10T22:30:00Z')); // 23:30 in Berlin
		const after = todayInBerlin(new Date('2026-12-10T23:30:00Z')); // 00:30 in Berlin
		expect(dueInfo(due, before).label).toBe('morgen');
		expect(dueInfo(due, after).label).toBe('heute');
		const nextDay = todayInBerlin(new Date('2026-12-11T23:00:00Z'));
		expect(dueInfo(due, nextDay).label).toBe('überfällig seit gestern');
	});
});

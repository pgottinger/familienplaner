import { describe, expect, it } from 'vitest';
import { planDayLabel, planWeekHeading } from './format.ts';

describe('planDayLabel', () => {
	it('nennt heute und morgen beim Namen, mit Jahr nur über den Jahreswechsel', () => {
		expect(planDayLabel('2026-12-30', '2026-12-30')).toBe('Heute, Mi, 30.12.');
		expect(planDayLabel('2027-01-01', '2026-12-31')).toBe('Morgen, Fr, 01.01.2027');
		expect(planDayLabel('2027-01-05', '2027-01-01')).toBe('Di, 05.01.');
	});
});

describe('planWeekHeading', () => {
	// 14 Tage ab Mittwoch, 23.12.2026 (KW 52); Montag 28.12. beginnt KW 53, 04.01. KW 1.
	const dates = Array.from({ length: 14 }, (_, i) => {
		const d = new Date(Date.UTC(2026, 11, 23 + i));
		return d.toISOString().slice(0, 10);
	});
	const today = '2026-12-23';

	it('setzt „Diese Woche“ vor den ersten Tag', () => {
		expect(planWeekHeading(dates, 0, today)).toBe('Diese Woche');
	});

	it('setzt Überschriften nur vor Montage', () => {
		expect(planWeekHeading(dates, 1, today)).toBeNull();
		expect(planWeekHeading(dates, 5, today)).toBe('Nächste Woche');
		expect(planWeekHeading(dates, 12, today)).toBe('KW 1');
	});

	it('nennt den ersten Tag mit Kalenderwoche, wenn der Plan in einer späteren Woche beginnt', () => {
		expect(planWeekHeading(['2027-01-06'], 0, today)).toBe('KW 1');
	});

	it('zählt die ISO-Woche 53 am Jahresende', () => {
		expect(planWeekHeading(['2026-12-28'], 0, '2026-12-20')).toBe('KW 53');
	});
});

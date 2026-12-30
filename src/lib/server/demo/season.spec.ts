import { describe, expect, it } from 'vitest';
import {
	currentSchoolYearStart,
	isSchoolDay,
	lastYearly,
	nearestSchoolDay,
	seasonTexts
} from './season.ts';

describe('Jahreszeit der Demo-Daten', () => {
	it('nennt den Urlaub passend zum Monat', () => {
		const vacation = (date: string) => seasonTexts(date).vacation;
		expect(vacation('2027-01-12')).toBe('Winterurlaub');
		expect(vacation('2026-12-01')).toBe('Winterurlaub');
		expect(vacation('2027-03-30')).toBe('Osterurlaub');
		expect(vacation('2027-05-20')).toBe('Pfingsturlaub');
		expect(vacation('2027-08-14')).toBe('Sommerurlaub');
		expect(vacation('2027-10-28')).toBe('Herbsturlaub');
	});

	it('findet den nächsten und den vorigen Schultag über Wochenende und Ferien', () => {
		expect(isSchoolDay('2027-03-16')).toBe(true);
		expect(isSchoolDay('2027-03-20')).toBe(false);
		expect(nearestSchoolDay('2027-03-20', 1)).toBe('2027-03-22');
		expect(nearestSchoolDay('2027-03-20', -1)).toBe('2027-03-19');
		expect(nearestSchoolDay('2026-12-30', 1) > '2027-01-05').toBe(true);
	});

	it('nimmt den Beginn des laufenden Schuljahrs, im Sommer den des vergangenen', () => {
		expect(currentSchoolYearStart('2026-12-30')).toBe('2026-09-14');
		expect(currentSchoolYearStart('2027-08-15')).toBe('2026-09-14');
		expect(currentSchoolYearStart('2027-09-13')).toBe('2027-09-13');
	});

	it('findet den letzten Jahrestag', () => {
		expect(lastYearly('2026-12-24', '12-24')).toBe('2026-12-24');
		expect(lastYearly('2026-12-23', '12-24')).toBe('2025-12-24');
		expect(lastYearly('2027-03-01', '04-20', 1)).toBe('2025-04-20');
	});
});

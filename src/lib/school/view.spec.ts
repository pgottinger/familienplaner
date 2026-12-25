import { describe, expect, it } from 'vitest';
import { schoolDay, type DayChange, type PlanData } from './day.ts';
import {
	changeSummary,
	dayMonthShort,
	dayNotice,
	fullDate,
	periodOptions,
	planState,
	schoolWeek,
	shortTime,
	stepWeekday,
	timeRange,
	validityLabel
} from './view.ts';

const plan: PlanData = {
	id: 'p',
	personId: 'tom',
	validFrom: '2026-09-14',
	periods: [{ number: 1, start: '07:45', end: '08:30' }],
	subjects: [{ id: 's', name: 'Mathe', kuerzel: 'M', farbe: 'blue', bring: null }],
	lessons: [{ weekday: 4, period: 1, subjectId: 's' }],
	blocks: []
};

describe('Schulwoche und Blättern', () => {
	it('schoolWeek liefert Montag bis Freitag, auch für einen Sonntag', () => {
		expect(schoolWeek('2026-12-17')).toEqual([
			'2026-12-14',
			'2026-12-15',
			'2026-12-16',
			'2026-12-17',
			'2026-12-18'
		]);
		expect(schoolWeek('2026-12-20')[0]).toBe('2026-12-14');
	});

	it('stepWeekday überspringt das Wochenende in beide Richtungen', () => {
		expect(stepWeekday('2026-12-18', 1)).toBe('2026-12-21');
		expect(stepWeekday('2026-12-21', -1)).toBe('2026-12-18');
		expect(stepWeekday('2026-12-16', 1)).toBe('2026-12-17');
		expect(stepWeekday('2026-12-19', -1)).toBe('2026-12-18');
	});
});

describe('Texte', () => {
	it('kürzt Uhrzeiten und Daten', () => {
		expect(shortTime('07:45')).toBe('7:45');
		expect(shortTime('13:05')).toBe('13:05');
		expect(timeRange('07:45', '08:30')).toBe('7:45–8:30');
		expect(dayMonthShort('2027-01-09')).toBe('9.1.');
		expect(fullDate('2026-09-14')).toBe('14.09.2026');
	});

	it('nennt den Grund, wenn kein Unterricht ist', () => {
		expect(dayNotice(schoolDay('2026-12-19', plan, null))).toBe('Wochenende');
		expect(dayNotice(schoolDay('2026-12-23', plan, null))).toBe('Weihnachtsferien bis 9.1.');
		expect(dayNotice(schoolDay('2027-05-06', plan, null))).toBe('Feiertag: Christi Himmelfahrt');
		expect(dayNotice(schoolDay('2026-09-10', null, null))).toBe('Kein Plan');
		const off = {
			id: 'c',
			date: '2026-12-17',
			kind: 'off' as const,
			periods: [],
			endTime: null,
			reason: 'Pädagogischer Tag',
			bring: null,
			note: null
		};
		expect(dayNotice(schoolDay('2026-12-17', plan, off))).toBe('Pädagogischer Tag');
		expect(dayNotice(schoolDay('2026-12-17', plan, { ...off, reason: null }))).toBe('Schulfrei');
		expect(dayNotice(schoolDay('2026-12-17', plan, null))).toBeNull();
	});

	it('beschreibt Gültigkeit und Zustand eines Plans', () => {
		expect(validityLabel('2026-09-14', null)).toBe('ab 14.09.2026');
		expect(validityLabel('2026-09-14', '2027-01-31')).toBe('14.09.2026 – 31.01.2027');
		expect(planState('2026-09-14', '2027-01-31', '2026-12-17')).toBe('current');
		expect(planState('2027-02-01', null, '2026-12-17')).toBe('future');
		expect(planState('2026-02-01', '2026-09-13', '2026-12-17')).toBe('past');
		expect(planState('2026-09-14', null, '2026-12-17')).toBe('current');
	});
});

describe('Änderungen für einen Tag', () => {
	const base: DayChange = {
		id: 'c',
		date: '2026-12-17',
		kind: 'info',
		periods: [],
		endTime: null,
		reason: null,
		bring: null,
		note: null
	};

	it('changeSummary nennt Art, Einzelheit und Notiz', () => {
		expect(changeSummary({ ...base, kind: 'cancel', periods: [5, 6] })).toBe(
			'Stunden fallen aus: 5., 6. Stunde'
		);
		expect(changeSummary({ ...base, kind: 'end_early', endTime: '09:05', note: 'Hitzefrei' })).toBe(
			'Schluss früher: um 9:05 · Hitzefrei'
		);
		expect(changeSummary({ ...base, kind: 'off', reason: 'Pädagogischer Tag' })).toBe(
			'Schulfrei: Pädagogischer Tag'
		);
		expect(changeSummary({ ...base, kind: 'off' })).toBe('Schulfrei');
		expect(changeSummary({ ...base, note: 'Elternbrief unterschreiben' })).toBe(
			'Nur Hinweis · Elternbrief unterschreiben'
		);
	});

	it('periodOptions zeigt das Zeitraster mit dem Fach des Wochentags', () => {
		const two: PlanData = {
			...plan,
			periods: [...plan.periods, { number: 2, start: '08:35', end: '09:20' }]
		};
		expect(periodOptions(two, '2026-12-17')).toEqual([
			{ number: 1, start: '07:45', end: '08:30', subject: 'Mathe' },
			{ number: 2, start: '08:35', end: '09:20', subject: null }
		]);
		// Mittwoch: dieselben Stunden, aber ohne Fach.
		expect(periodOptions(two, '2026-12-16').map((o) => o.subject)).toEqual([null, null]);
	});

	it('periodOptions bietet auch in den Ferien die Stunden an, ohne Plan keine', () => {
		expect(periodOptions(plan, '2026-12-24')).toHaveLength(1);
		expect(periodOptions(null, '2026-12-17')).toEqual([]);
	});
});

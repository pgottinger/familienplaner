import { describe, expect, it } from 'vitest';
import {
	addDaysTo,
	defaultEventValues,
	eventToFormValues,
	formValues,
	isDate,
	isTime,
	nextFullHour,
	oneHourLater,
	shiftEndDate,
	shiftEndTime
} from './event-defaults.ts';

describe('event-defaults', () => {
	it('prüft Datum und Uhrzeit', () => {
		expect(isDate('2026-12-11')).toBe(true);
		expect(isDate('2026-02-30')).toBe(false);
		expect(isDate('11.12.2026')).toBe(false);
		expect(isTime('09:30')).toBe(true);
		expect(isTime('24:00')).toBe(false);
		expect(addDaysTo('2026-12-31', 1)).toBe('2027-01-01');
	});

	it('nächste volle Stunde in Berlin (Winter- und Sommerzeit), höchstens 23:00', () => {
		expect(nextFullHour(new Date('2026-12-11T13:20:00Z'))).toBe('15:00'); // 14:20 MEZ
		expect(nextFullHour(new Date('2026-07-01T13:20:00Z'))).toBe('16:00'); // 15:20 MESZ
		expect(nextFullHour(new Date('2026-12-11T22:30:00Z'))).toBe('23:00'); // 23:30 MEZ
	});

	it('Ende eine Stunde später, Dauer beim Verschieben erhalten', () => {
		expect(oneHourLater('15:00')).toBe('16:00');
		expect(oneHourLater('23:00')).toBe('23:59');
		expect(shiftEndTime('10:00', '11:30', '14:15')).toBe('15:45');
		expect(shiftEndTime('10:00', '11:30', '23:00')).toBe('23:59');
		expect(shiftEndTime('10:00', '', '14:00')).toBe('');
		expect(shiftEndDate('2026-12-11', '2026-12-13', '2026-12-30')).toBe('2027-01-01');
		expect(shiftEndDate('2026-12-11', '2026-12-11', '2026-12-20')).toBe('2026-12-20');
	});

	it('Vorbelegung aus ?datum und ?person', () => {
		const now = new Date('2026-12-11T08:05:00Z'); // 09:05 MEZ
		expect(defaultEventValues('2026-12-11', '2026-12-24', 'p1', now)).toMatchObject({
			startDate: '2026-12-24',
			endDate: '2026-12-24',
			startTime: '10:00',
			endTime: '11:00',
			personIds: ['p1'],
			frequency: 'none',
			endType: 'never'
		});
		expect(defaultEventValues('2026-12-11', 'quatsch', null, now)).toMatchObject({
			startDate: '2026-12-11',
			personIds: []
		});
	});

	it('formValues sammelt Personen als Liste', () => {
		const form = new FormData();
		form.append('title', 'Zahnarzt');
		form.append('personIds', 'a');
		form.append('personIds', 'b');
		expect(formValues(form)).toEqual({ title: 'Zahnarzt', personIds: ['a', 'b'] });
		expect(formValues(new FormData())).toEqual({ personIds: [] });
	});

	it('eventToFormValues: Termin mit Uhrzeit und Serie', () => {
		expect(
			eventToFormValues({
				title: 'Schwimmkurs',
				personIds: ['a', 'b'],
				allDay: false,
				startDate: '2026-12-15',
				endDate: '2026-12-15',
				startTime: '16:00',
				endTime: '17:00',
				location: null,
				description: 'Badesachen',
				recurrence: { frequency: 'weekly', end: { type: 'count', count: 8 } }
			})
		).toEqual({
			title: 'Schwimmkurs',
			personIds: ['a', 'b'],
			startDate: '2026-12-15',
			endDate: '2026-12-15',
			startTime: '16:00',
			endTime: '17:00',
			location: '',
			description: 'Badesachen',
			frequency: 'weekly',
			endType: 'count',
			untilDate: '',
			count: '8'
		});
	});

	it('eventToFormValues: ganztägig, Ende am Datum', () => {
		const v = eventToFormValues({
			title: 'Urlaub',
			personIds: [],
			allDay: true,
			startDate: '2026-12-27',
			endDate: '2027-01-02',
			startTime: null,
			endTime: null,
			location: 'Allgäu',
			description: null,
			recurrence: { frequency: 'yearly', end: { type: 'until', date: '2030-01-01' } }
		});
		expect(v).toMatchObject({
			allDay: 'on',
			startTime: '',
			endType: 'until',
			untilDate: '2030-01-01'
		});
	});
});

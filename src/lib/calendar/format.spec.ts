import { describe, expect, it } from 'vitest';
import { chipTime, monthLabel, relativeDay, shortDate, untilLabel, whenLabel } from './format.ts';
import type { CalendarEvent } from './types.ts';

function ev(p: Partial<CalendarEvent>): CalendarEvent {
	return {
		id: 'x',
		title: 'T',
		rawTitle: 'T',
		allDay: true,
		startDate: '2026-12-11',
		endDate: '2026-12-11',
		startTime: null,
		endTime: null,
		location: null,
		description: null,
		htmlLink: null,
		personIds: [],
		recurringEventId: null,
		...p
	};
}

describe('format', () => {
	it('Monat und Datum', () => {
		expect(monthLabel('2026-03')).toBe('März 2026');
		expect(shortDate('2026-12-11')).toBe('Fr, 11.12.');
		expect(shortDate('2027-01-04', true)).toBe('Mo, 04.01.2027');
	});

	it('relativeDay', () => {
		expect(relativeDay('2026-12-11', '2026-12-11')).toBe('Heute');
		expect(relativeDay('2027-01-01', '2026-12-31')).toBe('Morgen');
		expect(relativeDay('2026-12-14', '2026-12-11')).toBe('Mo, 14.12.');
		expect(relativeDay('2027-01-04', '2026-12-11')).toBe('Mo, 04.01.2027');
	});

	it('chipTime', () => {
		const timed = ev({
			allDay: false,
			startTime: '20:00',
			endTime: '02:00',
			endDate: '2026-12-12'
		});
		expect(chipTime(timed, '2026-12-11')).toBe('20:00–02:00');
		expect(chipTime(timed, '2026-12-12')).toBe('bis 02:00');
		expect(chipTime(ev({}), '2026-12-11')).toBe('');
	});

	it('whenLabel', () => {
		expect(whenLabel(ev({}))).toBe('Fr, 11.12., ganztägig');
		expect(whenLabel(ev({ endDate: '2026-12-13' }))).toBe('Fr, 11.12. – So, 13.12.');
		expect(whenLabel(ev({ allDay: false, startTime: '08:30', endTime: '09:15' }))).toBe(
			'Fr, 11.12., 08:30–09:15 Uhr'
		);
		expect(
			whenLabel(ev({ allDay: false, startTime: '22:00', endTime: '01:00', endDate: '2026-12-12' }))
		).toBe('Fr, 11.12., 22:00 Uhr – Sa, 12.12., 01:00 Uhr');
		expect(whenLabel(ev({ endDate: '2027-01-02' }))).toBe('Fr, 11.12.2026 – Sa, 02.01.2027');
	});

	it('untilLabel', () => {
		expect(untilLabel(ev({}))).toBe('');
		expect(untilLabel(ev({ endDate: '2026-12-18' }))).toBe('bis Fr, 18.12.');
		expect(
			untilLabel(ev({ allDay: false, startTime: '22:00', endTime: '06:00', endDate: '2026-12-12' }))
		).toBe('');
	});
});

import { describe, expect, it } from 'vitest';
import {
	BOOKING_DAY_OPTIONS,
	bookingDayCell,
	bookingDayInMonth,
	dayText,
	isBookingDay,
	LAST_DAY,
	SECOND_LAST_DAY
} from './booking-day.ts';

describe('Buchungstag', () => {
	it.each([
		['2026-12', '2026-12-30', '2026-12-31'],
		['2026-11', '2026-11-29', '2026-11-30'],
		['2027-02', '2027-02-27', '2027-02-28'],
		['2028-02', '2028-02-28', '2028-02-29']
	])('vorletzter und letzter Tag wandern mit der Monatslänge (%s)', (month, secondLast, last) => {
		expect(bookingDayInMonth(month, SECOND_LAST_DAY)).toBe(secondLast);
		expect(bookingDayInMonth(month, LAST_DAY)).toBe(last);
	});

	it('feste Tage bleiben, in kürzeren Monaten gilt der Monatsletzte', () => {
		expect(bookingDayInMonth('2027-02', 5)).toBe('2027-02-05');
		expect(bookingDayInMonth('2027-02', 30)).toBe('2027-02-28');
	});

	it('zur Auswahl stehen 1 bis 30, dann vorletzter und letzter Tag', () => {
		expect(BOOKING_DAY_OPTIONS).toHaveLength(32);
		expect(BOOKING_DAY_OPTIONS.slice(29).map((o) => o.label)).toEqual([
			'30.',
			'vorletzter Tag im Monat',
			'letzter Tag im Monat'
		]);
		expect([0, 1, 31, 32, 33, 1.5].map(isBookingDay)).toEqual([
			false,
			true,
			true,
			true,
			false,
			false
		]);
	});

	it('nennt den Tag in Listen und im Export', () => {
		expect([null, 28, LAST_DAY, SECOND_LAST_DAY].map(dayText)).toEqual([
			'',
			'am 28.',
			'am letzten Tag',
			'am vorletzten Tag'
		]);
		expect([null, 28, LAST_DAY, SECOND_LAST_DAY].map(bookingDayCell)).toEqual([
			null,
			28,
			'letzter Tag',
			'vorletzter Tag'
		]);
	});
});

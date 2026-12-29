/**
 * Buchungstag eines Postens: 1–30 = fester Tag, dazu zwei Werte, die mit der Länge des
 * Monats wandern. 31 heißt seit jeher Monatsletzter, 32 ist der Tag davor.
 */
import { dayInMonth, previousDay } from './months.ts';

export const LAST_DAY = 31;
export const SECOND_LAST_DAY = 32;

/** Auswahl im Formular, in der Reihenfolge des Monats. */
export const BOOKING_DAY_OPTIONS: { value: number; label: string }[] = [
	...Array.from({ length: 30 }, (_, i) => ({ value: i + 1, label: `${i + 1}.` })),
	{ value: SECOND_LAST_DAY, label: 'vorletzter Tag im Monat' },
	{ value: LAST_DAY, label: 'letzter Tag im Monat' }
];

export const isBookingDay = (n: number) => BOOKING_DAY_OPTIONS.some((o) => o.value === n);

/** Datum des Buchungstags im Monat; Tag 29 und 30 in kürzeren Monaten = Monatsletzter. */
export function bookingDayInMonth(month: string, day: number): string {
	return day === SECOND_LAST_DAY
		? previousDay(dayInMonth(month, LAST_DAY))
		: dayInMonth(month, day);
}

/** „am 28.“, „am letzten Tag“, ohne Buchungstag leer. */
export function dayText(day: number | null): string {
	if (!day) return '';
	if (day === LAST_DAY) return 'am letzten Tag';
	if (day === SECOND_LAST_DAY) return 'am vorletzten Tag';
	return `am ${day}.`;
}

/** Zelle im Export: die Zahl, für die wandernden Tage der Text. */
export function bookingDayCell(day: number | null): number | string | null {
	if (day === LAST_DAY) return 'letzter Tag';
	if (day === SECOND_LAST_DAY) return 'vorletzter Tag';
	return day;
}

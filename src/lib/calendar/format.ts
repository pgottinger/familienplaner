/** Anzeigetexte für Termine (deutsch, Zeitzone Europe/Berlin). Läuft auch im Browser. */
import { TIME_ZONE } from '../dates.ts';
import { isOvernight } from './grid.ts';
import type { CalendarEvent } from './types.ts';

export const WEEKDAYS_SHORT = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'] as const;
const MONTHS = [
	'Januar',
	'Februar',
	'März',
	'April',
	'Mai',
	'Juni',
	'Juli',
	'August',
	'September',
	'Oktober',
	'November',
	'Dezember'
] as const;

function parts(date: string) {
	const [y, m, d] = date.split('-').map(Number);
	return { y, m, d, weekday: new Date(Date.UTC(y, m - 1, d)).getUTCDay() };
}

/** "Dezember 2026" */
export function monthLabel(month: string): string {
	const [y, m] = month.split('-').map(Number);
	return `${MONTHS[m - 1]} ${y}`;
}

/** "11.12." */
export function dayMonth(date: string): string {
	const { m, d } = parts(date);
	return `${String(d).padStart(2, '0')}.${String(m).padStart(2, '0')}.`;
}

/** "Fr, 11.12." (mit Jahr, wenn `withYear`). */
export function shortDate(date: string, withYear = false): string {
	const { y, weekday } = parts(date);
	return `${WEEKDAYS_SHORT[weekday]}, ${dayMonth(date)}${withYear ? y : ''}`;
}

/** Tag relativ zu heute: „Heute“, „Morgen“, sonst „Mo, 14.12.“. */
export function relativeDay(date: string, today: string): string {
	if (date === today) return 'Heute';
	const t = parts(today);
	const tomorrow = new Date(Date.UTC(t.y, t.m - 1, t.d + 1)).toISOString().slice(0, 10);
	if (date === tomorrow) return 'Morgen';
	return shortDate(date, date.slice(0, 4) !== today.slice(0, 4));
}

/** Kurze Zeitangabe für einen Eintrag an `onDate`: "08:30", "bis 10:00", "" (ganztägig). */
export function chipTime(event: CalendarEvent, onDate: string): string {
	if (event.allDay || !event.startTime) return '';
	if (onDate === event.startDate) {
		return isOvernight(event) ? `${event.startTime}–${event.endTime}` : event.startTime;
	}
	if (onDate === event.endDate && event.endTime) return `bis ${event.endTime}`;
	return '';
}

/** Vollständige Zeitangabe für die Detailansicht. */
export function whenLabel(event: CalendarEvent): string {
	const withYear = event.startDate.slice(0, 4) !== event.endDate.slice(0, 4);
	const start = shortDate(event.startDate, withYear);
	const end = shortDate(event.endDate, withYear);
	if (event.allDay) {
		return event.startDate === event.endDate ? `${start}, ganztägig` : `${start} – ${end}`;
	}
	const st = event.startTime ?? '';
	const et = event.endTime ? `${event.endTime}` : '';
	if (event.startDate === event.endDate)
		return et ? `${start}, ${st}–${et} Uhr` : `${start}, ${st} Uhr`;
	return `${start}, ${st} Uhr – ${end}${et ? `, ${et} Uhr` : ''}`;
}

/** Hinweis bei mehrtägigen Terminen in Listen: "bis Fr, 18.12." bzw. "" */
export function untilLabel(event: CalendarEvent): string {
	if (event.startDate === event.endDate || isOvernight(event)) return '';
	return `bis ${shortDate(event.endDate)}`;
}

const syncFormat = new Intl.DateTimeFormat('de-DE', {
	timeZone: TIME_ZONE,
	day: '2-digit',
	month: '2-digit',
	hour: '2-digit',
	minute: '2-digit'
});

/** Zeitpunkt (ms) als "11.12., 14:03". */
export function formatTimestamp(ms: number): string {
	return syncFormat.format(new Date(ms));
}

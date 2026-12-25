/** Anzeige von Plan-Tagen. Läuft auch im Browser. */
import { relativeDay, shortDate } from '../calendar/format.ts';
import { addDays, isoWeek, weekdayMon } from '../calendar/month-view.ts';

/** „Heute, Mo, 14.12.“, „Morgen, Di, 15.12.“, sonst „Mi, 16.12.“. */
export function planDayLabel(date: string, today: string): string {
	const rel = relativeDay(date, today);
	const withYear = date.slice(0, 4) !== today.slice(0, 4);
	return rel === 'Heute' || rel === 'Morgen' ? `${rel}, ${shortDate(date, withYear)}` : rel;
}

/**
 * Abschnittsüberschrift im Essensplan vor dem ersten Tag und vor jedem Montag:
 * „Diese Woche“, „Nächste Woche“, sonst „KW 2“; null an allen anderen Tagen.
 */
export function planWeekHeading(
	dates: readonly string[],
	index: number,
	today: string
): string | null {
	const date = dates[index];
	if (index > 0 && weekdayMon(date) !== 0) return null;
	const week = isoWeek(date);
	const thisWeek = isoWeek(today);
	if (week === thisWeek) return 'Diese Woche';
	if (index > 0 && dates[index - 1] && isoWeek(dates[index - 1]) === thisWeek) {
		return 'Nächste Woche';
	}
	return `KW ${week}`;
}

export { addDays };

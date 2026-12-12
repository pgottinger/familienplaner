/** Anzeige von Plan-Tagen. Läuft auch im Browser. */
import { relativeDay, shortDate } from '../calendar/format.ts';
import { addDays } from '../calendar/month-view.ts';

/** „Heute, Mo, 14.12.“, „Morgen, Di, 15.12.“, sonst „Mi, 16.12.“. */
export function planDayLabel(date: string, today: string): string {
	const rel = relativeDay(date, today);
	const withYear = date.slice(0, 4) !== today.slice(0, 4);
	return rel === 'Heute' || rel === 'Morgen' ? `${rel}, ${shortDate(date, withYear)}` : rel;
}

export { addDays };

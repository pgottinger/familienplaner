import { berlinDay, daysBetween } from '../../dates.ts';

/** Ganze Kalendertage (Berlin) von `then` bis `now` (0 = heute, 1 = gestern …). */
export function daysSince(then: Date, now: Date): number {
	return daysBetween(berlinDay(then), berlinDay(now));
}

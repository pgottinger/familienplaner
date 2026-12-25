/** Gruppierung der eigenen Termine für die Startseite. */
import { compareEvents } from './grid.ts';
import { addDays } from './month-view.ts';
import type { CalendarEvent } from './types.ts';

export interface UpcomingDay {
	/** "YYYY-MM-DD" */
	date: string;
	events: CalendarEvent[];
}

/**
 * Ordnet Termine nach Tagen. Jeder Termin erscheint einmal: am Starttag bzw. –
 * wenn er schon läuft – heute. `familyToday` wird zusätzlich unter heute einsortiert.
 */
export function groupUpcoming(
	mine: readonly CalendarEvent[],
	familyToday: readonly CalendarEvent[],
	today: string
): UpcomingDay[] {
	const byDate = new Map<string, CalendarEvent[]>();
	const seen = new Set<string>();
	for (const event of [...mine, ...familyToday]) {
		if (seen.has(event.id) || event.endDate < today) continue;
		seen.add(event.id);
		const date = event.startDate < today ? today : event.startDate;
		byDate.set(date, [...(byDate.get(date) ?? []), event]);
	}
	return [...byDate.entries()]
		.sort(([a], [b]) => a.localeCompare(b))
		.map(([date, events]) => ({ date, events: events.sort(compareEvents) }));
}

/**
 * Tage für das Familiengerät: heute und morgen immer (auch ohne Termine – an der Wand
 * klarer), die weiteren Tage nur, wenn etwas ansteht (`days` enthält nur solche).
 */
export function wallDays(days: readonly UpcomingDay[], today: string): UpcomingDay[] {
	const tomorrow = addDays(today, 1);
	const fixed = [today, tomorrow].map((date) => ({
		date,
		events: days.find((d) => d.date === date)?.events ?? []
	}));
	return [...fixed, ...days.filter((d) => d.date > tomorrow)];
}

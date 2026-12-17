/**
 * Erledigte Aufgaben auf der Startseite des Familiengeräts (Issue #83): zugeklappter
 * Abschnitt „Erledigt (n)“, aufgeklappt eine Liste mit Aufgabe, Bearbeiter und Zeitpunkt.
 * Läuft auch im Browser.
 */
import { addDays } from './periods.ts';
import { shortDate } from './format.ts';

export interface DoneChore<P> {
	id: string;
	name: string;
	doneBy: P | null;
	doneAt: number | null;
}

interface ChoreWithOccurrence<P> {
	id: string;
	name: string;
	occurrence: { done: boolean; doneBy: P | null; doneAt: number | null };
}

const collator = new Intl.Collator('de');

/**
 * Erledigte Aufgaben, das zuletzt Erledigte zuerst (wie überall bei „Erledigtes“);
 * ohne Zeitpunkt ans Ende, bei Gleichstand nach Name.
 */
export function doneChores<P>(chores: ChoreWithOccurrence<P>[]): DoneChore<P>[] {
	return chores
		.filter((c) => c.occurrence.done)
		.map((c) => ({
			id: c.id,
			name: c.name,
			doneBy: c.occurrence.doneBy,
			doneAt: c.occurrence.doneAt
		}))
		.sort(
			(a, b) =>
				(b.doneAt ?? -Infinity) - (a.doneAt ?? -Infinity) || collator.compare(a.name, b.name)
		);
}

const berlin = new Intl.DateTimeFormat('en-CA', {
	timeZone: 'Europe/Berlin',
	year: 'numeric',
	month: '2-digit',
	day: '2-digit',
	hour: '2-digit',
	minute: '2-digit',
	hourCycle: 'h23'
});

/** Zeitpunkt (ms) als Datum „2026-12-17“ und Uhrzeit „14:03“ in Europe/Berlin. */
function berlinParts(ms: number): { date: string; time: string } {
	const p = Object.fromEntries(berlin.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
	return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}

/** Wann erledigt? „heute, 14:03“, „gestern, 18:20“, sonst „Mo, 14.12.“. */
export function doneWhen(ms: number, today: string): string {
	const { date, time } = berlinParts(ms);
	if (date === today) return `heute, ${time}`;
	if (date === addDays(today, -1)) return `gestern, ${time}`;
	return shortDate(date);
}

/** Unterzeile einer erledigten Aufgabe: „von Jaro · heute, 14:03“. */
export function doneDetail(
	entry: Pick<DoneChore<{ name: string }>, 'doneBy' | 'doneAt'>,
	today: string
): string {
	const parts: string[] = [];
	if (entry.doneBy) parts.push(`von ${entry.doneBy.name}`);
	if (entry.doneAt !== null) parts.push(doneWhen(entry.doneAt, today));
	return parts.join(' · ');
}

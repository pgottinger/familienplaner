/**
 * Karte „Schule heute/morgen“ auf Startseite und Familiengerät (Issue #66, US-3/US-4).
 * Der Server liefert je Kind die nächsten Werktage samt Datum (`overview`); hier wählt der
 * Browser den gemeinten Tag (bis 15 Uhr heute, danach der nächste Schultag). So stimmt die
 * Karte auch nach 15 Uhr ohne Neuladen und offline aus dem Seiten-Cache. Läuft im Browser.
 */
import type { SchoolDay } from './day.ts';
import { focusDate, focusLabel } from './focus.ts';
import { berlinParts } from './time.ts';
import { shortTime } from './view.ts';

export interface CardChild {
	id: string;
	name: string;
	kuerzel: string;
	farbe: string;
}

/** Eintrag der Übersicht vom Server: ein Kind mit seinen nächsten Werktagen. */
export interface CardEntry {
	child: CardChild;
	days: SchoolDay[];
}

export interface SchoolCard {
	/** Gemeinter Tag (YYYY-MM-DD). */
	date: string;
	/** Überschrift: „Schule heute“, „Schule morgen“, „Schule Montag“. */
	title: string;
	rows: { child: CardChild; day: SchoolDay }[];
}

/**
 * Die Karte zum Zeitpunkt `now`. Ist die angemeldete Person (`selfId`) selbst ein Kind mit
 * Plan, steht nur ihre eigene Zeile da. Null, wenn kein Kind einen Plan für den Tag hat
 * oder die geladenen Tage nicht mehr reichen (offline länger als drei Schultage).
 */
export function schoolCard(
	entries: readonly CardEntry[],
	now: Date,
	selfId: string | null = null
): SchoolCard | null {
	const date = focusDate(now);
	const own = entries.filter((e) => e.child.id === selfId);
	const rows = (own.length > 0 ? own : entries).flatMap((e) => {
		const day = e.days.find((d) => d.date === date);
		return day && day.status !== 'no_plan' ? [{ child: e.child, day }] : [];
	});
	if (rows.length === 0) return null;
	return { date, title: `Schule ${focusLabel(date, berlinParts(now).date)}`, rows };
}

/** Zweite Zeile je Kind: „Unterricht bis 11:30“, „Kernzeit bis 14:00“ ohne Doppeltes. */
export function cardDetail(day: SchoolDay): string[] {
	if (day.status !== 'school') return [];
	const parts: string[] = [];
	if (day.lessonsEndAt && day.lessonsEndAt !== day.endsAt)
		parts.push(`Unterricht bis ${shortTime(day.lessonsEndAt)}`);
	for (const b of day.blocks) parts.push(`${b.title} bis ${shortTime(b.end)}`);
	return parts;
}

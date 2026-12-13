/**
 * Gemeinsame Bausteine der Statistikseiten (Einkauf, Todos, Aufgaben, Essen):
 * Zeiträume, Berliner Kalendertage und lückenlose Wochen-/Monatsabschnitte.
 */
import { TIME_ZONE } from '../shopping/dates.ts';

/** Auswählbare Zeiträume der Statistik (Tage; `null` = gesamter Verlauf). */
export const STATS_PERIODS = [
	{ key: '30', label: '30 Tage', days: 30 },
	{ key: '90', label: '3 Monate', days: 90 },
	{ key: '365', label: '1 Jahr', days: 365 },
	{ key: 'alle', label: 'Gesamt', days: null }
] as const;
export type StatsPeriodKey = (typeof STATS_PERIODS)[number]['key'];
export const DEFAULT_PERIOD: StatsPeriodKey = '90';

export function parsePeriod(value: string | null): StatsPeriodKey {
	return STATS_PERIODS.some((p) => p.key === value) ? (value as StatsPeriodKey) : DEFAULT_PERIOD;
}

export function periodDays(key: StatsPeriodKey): number | null {
	return STATS_PERIODS.find((p) => p.key === key)!.days;
}

/** Für die Zeitraum-Auswahl der Seite. */
export const periodOptions = () => STATS_PERIODS.map((p) => ({ key: p.key, label: p.label }));

export const DAY_MS = 864e5;
const dayFormat = new Intl.DateTimeFormat('en-CA', {
	timeZone: TIME_ZONE,
	year: 'numeric',
	month: '2-digit',
	day: '2-digit'
});

/** Lokales Kalenderdatum (Berlin) als "YYYY-MM-DD". */
export function berlinDay(date: Date): string {
	return dayFormat.format(date);
}

/** Tagesnummer eines "YYYY-MM-DD" (für Abstände in ganzen Tagen). */
export function dayNumber(day: string): number {
	return (
		Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10))) /
		DAY_MS
	);
}

export function dayFromNumber(n: number): string {
	return new Date(n * DAY_MS).toISOString().slice(0, 10);
}

/** Montag der Woche eines "YYYY-MM-DD" (ISO-Woche, als "YYYY-MM-DD"). */
export function weekStart(day: string): string {
	const n = dayNumber(day);
	const weekday = (new Date(n * DAY_MS).getUTCDay() + 6) % 7; // 0 = Montag
	return dayFromNumber(n - weekday);
}

export type Granularity = 'week' | 'month';

/** Verlauf: Wochen bis 3 Monate, darüber Monate. */
export function granularityFor(days: number | null): Granularity {
	return days !== null && days <= 90 ? 'week' : 'month';
}

/**
 * Betrachtete Tage: gewählter Zeitraum, bei „Gesamt“ ab dem ersten Datenpunkt, aber
 * nie vor dem ersten Datenpunkt (sonst wären Schnitte künstlich niedrig). Mindestens 1.
 */
export function spanDays(days: number | null, firstDay: string | null, today: string): number {
	const fromFirst = dayNumber(today) - dayNumber(firstDay ?? today) + 1;
	return Math.max(1, days === null ? fromFirst : Math.min(days, fromFirst));
}

/** Erster Tag des betrachteten Zeitraums. */
export function spanStart(span: number, today: string): string {
	return dayFromNumber(dayNumber(today) - span + 1);
}

/** Abschnitt (Montag bzw. Monatserster), in den ein Tag fällt. */
export function bucketOf(day: string, granularity: Granularity): string {
	return granularity === 'week' ? weekStart(day) : `${day.slice(0, 7)}-01`;
}

/** Lückenlose Abschnittsanfänge von `from` bis `today` (aufsteigend). */
export function bucketStarts(from: string, today: string, granularity: Granularity): string[] {
	const starts: string[] = [];
	let cursor = bucketOf(from, granularity);
	const last = bucketOf(today, granularity);
	while (cursor <= last) {
		starts.push(cursor);
		if (granularity === 'week') {
			cursor = dayFromNumber(dayNumber(cursor) + 7);
		} else {
			const y = Number(cursor.slice(0, 4));
			const m = Number(cursor.slice(5, 7));
			cursor = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`;
		}
	}
	return starts;
}

/** Zählt Tage in Abschnitte; Tage außerhalb werden ignoriert. */
export function countByBucket(
	days: string[],
	from: string,
	today: string,
	granularity: Granularity
): { start: string; value: number }[] {
	const map = new Map(bucketStarts(from, today, granularity).map((s) => [s, 0]));
	for (const d of days) {
		if (d < from || d > today) continue;
		const key = bucketOf(d, granularity);
		if (map.has(key)) map.set(key, map.get(key)! + 1);
	}
	return [...map].map(([start, value]) => ({ start, value }));
}

export interface PersonShare {
	id: string;
	name: string;
	farbe: string;
	kuerzel: string;
	count: number;
}

/** Anzahl je Person, absteigend; unbekannte bzw. gelöschte Personen fallen weg. */
export function countByPerson(
	ids: (string | null)[],
	persons: { id: string; name: string; farbe: string; kuerzel: string }[]
): PersonShare[] {
	const counts = new Map<string, number>();
	for (const id of ids) if (id) counts.set(id, (counts.get(id) ?? 0) + 1);
	return persons
		.filter((p) => counts.has(p.id))
		.map((p) => ({ ...p, count: counts.get(p.id)! }))
		.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'de'));
}

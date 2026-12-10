import { asc, gte } from 'drizzle-orm';
import { person, purchase, type Purchase } from '../db/schema.ts';
import type { Db } from '../auth/db-type.ts';
import { TIME_ZONE } from './dates.ts';
import { nameKey } from './text.ts';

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

const DAY_MS = 864e5;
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
function dayNumber(day: string): number {
	return (
		Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10))) /
		DAY_MS
	);
}

/** Montag der Woche eines "YYYY-MM-DD" (ISO-Woche, als "YYYY-MM-DD"). */
export function weekStart(day: string): string {
	const n = dayNumber(day);
	const weekday = (new Date(n * DAY_MS).getUTCDay() + 6) % 7; // 0 = Montag
	return new Date((n - weekday) * DAY_MS).toISOString().slice(0, 10);
}

export interface TopArticle {
	name: string;
	/** Anzahl Käufe im Zeitraum. */
	count: number;
	lastBoughtAt: Date;
	/** Durchschnittlicher Abstand zwischen zwei Käufen in Tagen (ab 2 Käufen), gerundet. */
	avgIntervalDays: number | null;
}

export interface Bucket {
	/** Beginn des Abschnitts ("YYYY-MM-DD", Montag bzw. Monatserster). */
	start: string;
	/** Anzahl Einkäufe (Liste × Tag) im Abschnitt. */
	trips: number;
	/** Anzahl gekaufter Artikel im Abschnitt. */
	items: number;
}

export interface Share {
	id: string | null;
	name: string;
	trips: number;
	items: number;
	farbe?: string;
	kuerzel?: string;
}

export interface ShoppingStats {
	totalItems: number;
	/** Einkauf = alle Käufe einer Liste an einem Kalendertag. */
	totalTrips: number;
	/** Einkäufe pro Woche im Durchschnitt über den betrachteten Zeitraum. */
	tripsPerWeek: number;
	/** Weniger als eine Woche Daten: „pro Woche“ ist nur eine grobe Angabe. */
	shortHistory: boolean;
	itemsPerTrip: number;
	topArticles: TopArticle[];
	/** Verlauf: Wochen (bis 3 Monate) oder Monate (darüber). */
	granularity: 'week' | 'month';
	buckets: Bucket[];
	byList: Share[];
	byPerson: Share[];
	/** Erster Kauf in der Historie überhaupt (für den Hinweis, ab wann Daten vorliegen). */
	firstPurchaseAt: Date | null;
}

interface PersonInfo {
	id: string;
	name: string;
	farbe: string;
	kuerzel: string;
}

/** Reine Auswertung über Kaufzeilen (testbar ohne DB). */
export function computeStats(
	rows: Purchase[],
	persons: PersonInfo[],
	periodDays: number | null,
	now: Date,
	firstPurchaseAt: Date | null,
	topLimit = 10
): ShoppingStats {
	const today = berlinDay(now);
	const granularity: 'week' | 'month' = periodDays !== null && periodDays <= 90 ? 'week' : 'month';

	// Betrachteter Zeitraum in Tagen: gewählter Zeitraum, bei „Gesamt“ ab dem ersten Kauf,
	// aber nie vor dem ersten Kauf (sonst wäre der Wochenschnitt künstlich niedrig).
	const firstDay = firstPurchaseAt ? berlinDay(firstPurchaseAt) : today;
	const spanFromFirst = dayNumber(today) - dayNumber(firstDay) + 1;
	const spanDays = Math.max(
		1,
		periodDays === null ? spanFromFirst : Math.min(periodDays, spanFromFirst)
	);

	// Einkäufe: Liste (bzw. Listenname, falls gelöscht) × Tag
	const trips = new Map<string, { day: string; listKey: string; personIds: Set<string> }>();
	const articles = new Map<string, { name: string; dates: Date[] }>();
	const lists = new Map<string, Share>();
	const people = new Map<string, Share>();
	const personTrips = new Map<string, Set<string>>();

	for (const r of rows) {
		const day = berlinDay(r.boughtAt);
		const listKey = r.listId ?? `name:${r.listName}`;
		const tripKey = `${listKey}|${day}`;
		const trip = trips.get(tripKey) ?? { day, listKey, personIds: new Set<string>() };
		if (r.personId) trip.personIds.add(r.personId);
		trips.set(tripKey, trip);

		const aKey = r.articleId ?? `name:${nameKey(r.name)}`;
		const a = articles.get(aKey) ?? { name: r.name, dates: [] };
		a.dates.push(r.boughtAt);
		articles.set(aKey, a);

		const list = lists.get(listKey) ?? {
			id: r.listId,
			name: r.listName || 'Gelöschte Liste',
			trips: 0,
			items: 0
		};
		list.items++;
		lists.set(listKey, list);

		if (r.personId) {
			const p = people.get(r.personId);
			if (p) p.items++;
			else {
				const info = persons.find((x) => x.id === r.personId);
				people.set(r.personId, {
					id: r.personId,
					name: info?.name ?? 'Gelöschte Person',
					farbe: info?.farbe,
					kuerzel: info?.kuerzel,
					trips: 0,
					items: 1
				});
			}
			const set = personTrips.get(r.personId) ?? new Set<string>();
			set.add(tripKey);
			personTrips.set(r.personId, set);
		}
	}

	for (const t of trips.values()) lists.get(t.listKey)!.trips++;
	for (const [id, set] of personTrips) people.get(id)!.trips = set.size;

	const topArticles: TopArticle[] = [...articles.values()]
		.map((a) => {
			const sorted = a.dates.map((d) => d.getTime()).sort((x, y) => x - y);
			const days = [...new Set(sorted.map((t) => berlinDay(new Date(t))))].map(dayNumber);
			const avg =
				days.length >= 2 ? Math.round((days[days.length - 1] - days[0]) / (days.length - 1)) : null;
			return {
				name: a.name,
				count: a.dates.length,
				lastBoughtAt: new Date(sorted[sorted.length - 1]),
				avgIntervalDays: avg
			};
		})
		.sort((x, y) => y.count - x.count || y.lastBoughtAt.getTime() - x.lastBoughtAt.getTime())
		.slice(0, topLimit);

	// Verlauf: lückenlose Abschnitte vom Beginn des Zeitraums bis heute
	const startDay = new Date((dayNumber(today) - spanDays + 1) * DAY_MS).toISOString().slice(0, 10);
	const bucketOf = (day: string) =>
		granularity === 'week' ? weekStart(day) : `${day.slice(0, 7)}-01`;
	const bucketMap = new Map<string, Bucket>();
	let cursor = bucketOf(startDay);
	const lastBucket = bucketOf(today);
	while (cursor <= lastBucket) {
		bucketMap.set(cursor, { start: cursor, trips: 0, items: 0 });
		if (granularity === 'week') {
			cursor = new Date((dayNumber(cursor) + 7) * DAY_MS).toISOString().slice(0, 10);
		} else {
			const y = Number(cursor.slice(0, 4));
			const m = Number(cursor.slice(5, 7));
			cursor = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`;
		}
	}
	for (const t of trips.values()) {
		const b = bucketMap.get(bucketOf(t.day));
		if (b) b.trips++;
	}
	for (const r of rows) {
		const b = bucketMap.get(bucketOf(berlinDay(r.boughtAt)));
		if (b) b.items++;
	}

	const totalTrips = trips.size;
	const round1 = (n: number) => Math.round(n * 10) / 10;
	return {
		totalItems: rows.length,
		totalTrips,
		// Mindestens über eine Woche mitteln, sonst rechnet ein einzelner Tag auf
		// das Siebenfache hoch (2 Einkäufe heute ≠ 14 pro Woche).
		tripsPerWeek: round1((totalTrips / Math.max(7, spanDays)) * 7),
		shortHistory: spanFromFirst < 7,
		itemsPerTrip: totalTrips ? round1(rows.length / totalTrips) : 0,
		topArticles,
		granularity,
		buckets: [...bucketMap.values()],
		byList: [...lists.values()].sort((a, b) => b.trips - a.trips || b.items - a.items),
		byPerson: [...people.values()].sort((a, b) => b.trips - a.trips || b.items - a.items),
		firstPurchaseAt
	};
}

/** Statistik aus der Datenbank für den gewählten Zeitraum. */
export function shoppingStats(db: Db, period: StatsPeriodKey, now = new Date()): ShoppingStats {
	const days = STATS_PERIODS.find((p) => p.key === period)!.days;
	const since = days === null ? null : new Date(now.getTime() - days * DAY_MS);
	const rows = db
		.select()
		.from(purchase)
		.where(since ? gte(purchase.boughtAt, since) : undefined)
		.orderBy(asc(purchase.boughtAt))
		.all();
	const first = db
		.select({ at: purchase.boughtAt })
		.from(purchase)
		.orderBy(asc(purchase.boughtAt))
		.get();
	const persons = db
		.select({ id: person.id, name: person.name, farbe: person.farbe, kuerzel: person.kuerzel })
		.from(person)
		.all();
	return computeStats(rows, persons, days, now, first?.at ?? null);
}

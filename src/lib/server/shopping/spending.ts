/**
 * Einkaufsbetrag (Issue #30): beim Abschließen eines Einkaufs optional angegeben und
 * nachträglich änderbar. Gespeichert am Protokolleintrag des Einkaufs (`activity`,
 * kind "shopping") in Cent.
 */
import { and, asc, desc, eq, gte } from 'drizzle-orm';
import { activity, person } from '../db/schema.ts';
import type { Db } from '../auth/db-type.ts';
import {
	berlinDay,
	bucketOf,
	bucketStarts,
	granularityFor,
	periodDays,
	spanDays,
	spanStart,
	type Granularity,
	type StatsPeriodKey
} from '../stats/common.ts';

/** Höchster Betrag, der angenommen wird (Tippfehler wie „4250“ statt „42,50“ fallen trotzdem durch). */
export const MAX_AMOUNT_CENTS = 100_000_00;

/**
 * Liest einen Betrag wie „42,50“, „42.5“, „42 €“ oder „1.234,56“ in Cent.
 * Leer → `null`; ungültig → `undefined`.
 */
export function parseAmount(raw: string | null | undefined): number | null | undefined {
	let s = (raw ?? '').replace(/€|eur/gi, '').replace(/\s/g, '');
	if (s === '') return null;
	// Tausenderpunkt „1.234,56“ bzw. Dezimalpunkt „42.50“
	if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
	if (!/^\d+(\.\d{1,2})?$/.test(s)) return undefined;
	const cents = Math.round(Number(s) * 100);
	if (cents <= 0 || cents > MAX_AMOUNT_CENTS) return undefined;
	return cents;
}

/** Cent als deutscher Eingabewert („42,50“), z. B. zum Vorbelegen eines Felds. */
export function amountInput(cents: number | null): string {
	return cents === null ? '' : (cents / 100).toFixed(2).replace('.', ',');
}

/** Betrag eines Einkaufs setzen oder entfernen (`null`). False, wenn es ihn nicht gibt. */
export function setTripAmount(db: Db, tripId: string, amountCents: number | null): boolean {
	return (
		db
			.update(activity)
			.set({ amountCents })
			.where(and(eq(activity.id, tripId), eq(activity.kind, 'shopping')))
			.run().changes > 0
	);
}

export interface Trip {
	id: string;
	listName: string;
	at: Date;
	count: number | null;
	amountCents: number | null;
	person: { name: string; farbe: string; kuerzel: string } | null;
}

/** Letzte abgeschlossene Einkäufe, neueste zuerst. */
export function recentTrips(db: Db, limit = 10): Trip[] {
	return db
		.select({
			id: activity.id,
			listName: activity.title,
			at: activity.at,
			count: activity.count,
			amountCents: activity.amountCents,
			personName: person.name,
			farbe: person.farbe,
			kuerzel: person.kuerzel
		})
		.from(activity)
		.leftJoin(person, eq(person.id, activity.personId))
		.where(eq(activity.kind, 'shopping'))
		.orderBy(desc(activity.at))
		.limit(limit)
		.all()
		.map(({ personName, farbe, kuerzel, ...t }) => ({
			...t,
			person: personName && farbe && kuerzel ? { name: personName, farbe, kuerzel } : null
		}));
}

export interface SpendingStats {
	/** Summe aller angegebenen Beträge im Zeitraum (Cent). */
	totalCents: number;
	/** Hochgerechnet auf einen Monat (30,4 Tage); `null`, solange weniger als 4 Wochen Daten vorliegen. */
	perMonthCents: number | null;
	/** Schnitt je Einkauf mit Betrag. */
	perTripCents: number;
	tripsWithAmount: number;
	trips: number;
	granularity: Granularity;
	/** Summe je Abschnitt in Cent. */
	buckets: { start: string; cents: number }[];
	/** Summe je Geschäft (Listenname zum Zeitpunkt des Einkaufs), absteigend. */
	byList: { name: string; cents: number; trips: number }[];
}

interface TripRow {
	at: Date;
	title: string;
	amountCents: number | null;
}

/** Reine Auswertung (testbar ohne DB). `rows` = Einkäufe im Zeitraum. */
export function computeSpending(
	rows: TripRow[],
	days: number | null,
	today: string,
	firstAt: Date | null
): SpendingStats {
	const granularity = granularityFor(days);
	const span = spanDays(days, firstAt ? berlinDay(firstAt) : null, today);
	const withAmount = rows.filter((r) => r.amountCents !== null);
	const total = withAmount.reduce((n, r) => n + r.amountCents!, 0);

	const buckets = new Map(
		bucketStarts(spanStart(span, today), today, granularity).map((s) => [s, 0])
	);
	const lists = new Map<string, { name: string; cents: number; trips: number }>();
	for (const r of withAmount) {
		const key = bucketOf(berlinDay(r.at), granularity);
		if (buckets.has(key)) buckets.set(key, buckets.get(key)! + r.amountCents!);
		const name = r.title || 'Gelöschte Liste';
		const l = lists.get(name) ?? { name, cents: 0, trips: 0 };
		l.cents += r.amountCents!;
		l.trips++;
		lists.set(name, l);
	}

	return {
		totalCents: total,
		perMonthCents: span >= 28 ? Math.round((total / span) * 30.4) : null,
		perTripCents: withAmount.length ? Math.round(total / withAmount.length) : 0,
		tripsWithAmount: withAmount.length,
		trips: rows.length,
		granularity,
		buckets: [...buckets].map(([start, cents]) => ({ start, cents })),
		byList: [...lists.values()].sort((a, b) => b.cents - a.cents)
	};
}

export function spendingStats(
	db: Db,
	period: StatsPeriodKey,
	today: string,
	now = new Date()
): SpendingStats {
	const days = periodDays(period);
	const since = days === null ? null : new Date(now.getTime() - days * 864e5);
	const isShopping = eq(activity.kind, 'shopping');
	const rows = db
		.select({ at: activity.at, title: activity.title, amountCents: activity.amountCents })
		.from(activity)
		.where(since ? and(isShopping, gte(activity.at, since)) : isShopping)
		.all();
	// Beginn des Zeitraums: erster Einkauf mit Betrag – davor gab es die Angabe noch nicht.
	const first = db
		.select({ at: activity.at, amountCents: activity.amountCents })
		.from(activity)
		.where(isShopping)
		.orderBy(asc(activity.at))
		.all()
		.find((r) => r.amountCents !== null);
	return computeSpending(rows, days, today, first?.at ?? null);
}

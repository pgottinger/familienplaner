/**
 * Statistik der Wochenaufgaben (Issue #28): je Aufgabe, wie oft sie im Zeitraum anfiel
 * und erledigt wurde und von wem; dazu Erledigungen je Person und Woche aus dem
 * Protokoll `activity` (dort zählen auch inzwischen gelöschte Aufgaben mit).
 *
 * Fällig gezählt werden alle Male, die im Zeitraum beginnen und schon vorbei sind, dazu
 * das laufende Mal, falls es schon erledigt ist (sonst ist es ja noch nicht versäumt).
 * Male vor dem Beginn der Zählung (`chore.start_date`, ändert sich mit der Häufigkeit)
 * zählen nicht.
 */
import { and, asc, eq, gte } from 'drizzle-orm';
import {
	activity,
	chore,
	choreOccurrence,
	person,
	type Activity,
	type Chore
} from '../db/schema.ts';
import type { Db } from '../auth/db-type.ts';
import { addUnits, frequencyLabel, periodEnd, periodStart } from '../../chores/periods.ts';
import { choreFrequency } from './index.ts';
import {
	countByBucket,
	countByPerson,
	granularityFor,
	periodDays,
	spanDays,
	spanStart,
	type Granularity,
	type PersonShare,
	type StatsPeriodKey
} from '../stats/common.ts';
import { berlinDay } from '../../dates.ts';

export interface ChoreStat {
	id: string;
	name: string;
	frequencyLabel: string;
	/** Fällige Male im Zeitraum (siehe oben). */
	due: number;
	done: number;
	/** Davon von jemandem erledigt, der das Mal übernommen hatte. */
	takenOver: number;
	/** Wer wie oft erledigt hat. */
	doneBy: PersonShare[];
}

export interface ChoreStats {
	due: number;
	done: number;
	takenOver: number;
	chores: ChoreStat[];
	granularity: Granularity;
	/** Erledigte Male je Abschnitt (aus dem Protokoll). */
	buckets: { start: string; value: number }[];
	/** Erledigt je Person (aus dem Protokoll) mit Anzahl übernommener. */
	byPerson: (PersonShare & { takenOver: number })[];
	/** Erster Tag mit Daten ("YYYY-MM-DD": Beginn der ältesten Aufgabe bzw. erste Erledigung). */
	countedSince: string | null;
}

interface PersonInfo {
	id: string;
	name: string;
	farbe: string;
	kuerzel: string;
}

type OccurrenceRow = typeof choreOccurrence.$inferSelect;

/** Beginn aller Male einer Aufgabe, die zwischen `from` und `today` beginnen. */
export function occurrenceStarts(c: Chore, from: string, today: string): string[] {
	const frequency = choreFrequency(c);
	const starts: string[] = [];
	let start = periodStart(frequency, c.startDate, from);
	if (start < from) start = addUnits(frequency.unit, start, frequency.count);
	if (start < c.startDate) start = c.startDate;
	while (start <= today) {
		starts.push(start);
		start = addUnits(frequency.unit, start, frequency.count);
	}
	return starts;
}

/** Reine Auswertung (testbar ohne DB). */
export function computeChoreStats(
	chores: Chore[],
	occurrences: OccurrenceRow[],
	log: Activity[],
	persons: PersonInfo[],
	days: number | null,
	today: string,
	countedSince: string | null
): ChoreStats {
	const granularity = granularityFor(days);
	const span = spanDays(days, countedSince, today);
	const from = spanStart(span, today);
	const rows = new Map(occurrences.map((o) => [`${o.choreId}|${o.periodStart}`, o]));

	const stats: ChoreStat[] = chores.map((c) => {
		const frequency = choreFrequency(c);
		let due = 0;
		let done = 0;
		let takenOver = 0;
		const doers: (string | null)[] = [];
		for (const start of occurrenceStarts(c, from, today)) {
			const row = rows.get(`${c.id}|${start}`);
			const isDone = !!row?.doneAt;
			const over = periodEnd(frequency, start) < today;
			if (!over && !isDone) continue; // läuft noch
			due++;
			if (!isDone) continue;
			done++;
			doers.push(row.doneBy);
			if (row.takenBy && row.takenBy === row.doneBy) takenOver++;
		}
		return {
			id: c.id,
			name: c.name,
			frequencyLabel: frequencyLabel(frequency),
			due,
			done,
			takenOver,
			doneBy: countByPerson(doers, persons)
		};
	});

	const taken = new Map<string, number>();
	for (const a of log) {
		if (a.takenOver && a.personId) taken.set(a.personId, (taken.get(a.personId) ?? 0) + 1);
	}

	return {
		due: stats.reduce((n, c) => n + c.due, 0),
		done: stats.reduce((n, c) => n + c.done, 0),
		takenOver: stats.reduce((n, c) => n + c.takenOver, 0),
		// Am seltensten erledigte zuerst – dort lohnt sich ein Blick.
		chores: stats.sort(
			(a, b) => rate(a) - rate(b) || b.due - a.due || a.name.localeCompare(b.name, 'de')
		),
		granularity,
		buckets: countByBucket(
			log.map((a) => berlinDay(a.at)),
			from,
			today,
			granularity
		),
		byPerson: countByPerson(
			log.map((a) => a.personId),
			persons
		).map((p) => ({ ...p, takenOver: taken.get(p.id) ?? 0 })),
		countedSince
	};
}

/** Anteil erledigter Male (1 ohne fällige Male, damit sie hinten stehen). */
export function rate(c: { due: number; done: number }): number {
	return c.due === 0 ? 1 : c.done / c.due;
}

export function choreStats(
	db: Db,
	period: StatsPeriodKey,
	today: string,
	now = new Date()
): ChoreStats {
	const days = periodDays(period);
	const since = days === null ? null : new Date(now.getTime() - days * 864e5);
	const isChore = eq(activity.kind, 'chore');
	const log = db
		.select()
		.from(activity)
		.where(since ? and(isChore, gte(activity.at, since)) : isChore)
		.orderBy(asc(activity.at))
		.all();
	const first = db
		.select({ at: activity.at })
		.from(activity)
		.where(isChore)
		.orderBy(asc(activity.at))
		.get();
	const chores = db.select().from(chore).orderBy(asc(chore.position)).all();
	const persons = db
		.select({ id: person.id, name: person.name, farbe: person.farbe, kuerzel: person.kuerzel })
		.from(person)
		.all();
	// Bei „Gesamt“ zählen die Male ab Beginn jeder Aufgabe, nicht erst ab der ersten Erledigung.
	const starts = chores.map((c) => c.startDate);
	if (first) starts.push(berlinDay(first.at));
	const countedSince = starts.length ? starts.reduce((a, b) => (a < b ? a : b)) : null;
	return computeChoreStats(
		chores,
		db.select().from(choreOccurrence).all(),
		log,
		persons,
		days,
		today,
		countedSince
	);
}

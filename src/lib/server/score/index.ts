/**
 * Familienwertung (Issue #28): Punkte aus dem Protokoll `activity`, Rangliste der
 * Woche (Montag–Sonntag, Europe/Berlin), Wochensieger und Pokale.
 * Punkte werden nur berechnet, nie gespeichert – geänderte Regeln gelten rückwirkend.
 * Ausnahme: die Punkte einer Wochenaufgabe stehen beim Abhaken im Protokoll (Issue #81),
 * damit spätere Änderungen an der Aufgabe abgeschlossene Wochen nicht verschieben.
 */
import { asc, gte } from 'drizzle-orm';
import { activity, person, type Activity } from '../db/schema.ts';
import type { Db } from '../auth/db-type.ts';
import { addDays, mondayOf as weekStart } from '../../chores/periods.ts';
import { berlinDay } from '../shopping/stats.ts';
import type { ActivityKind } from './log.ts';

import { POINTS } from '../../score/points.ts';

export * from './log.ts';
export { POINTS };

export const KIND_LABELS: Record<ActivityKind, string> = {
	chore: 'Aufgaben',
	todo: 'Todos',
	shopping: 'Einkäufe',
	rating: 'Bewertungen'
};

/** Wochentitel: wer in einem Bereich vorne liegt (ab einer Erledigung). */
export const KIND_TITLES: Record<ActivityKind, string> = {
	chore: 'Haushaltsheld',
	todo: 'Erlediger',
	shopping: 'Einkaufsprofi',
	rating: 'Feinschmecker'
};

const KINDS: ActivityKind[] = ['chore', 'todo', 'shopping', 'rating'];

/**
 * Punkte einer Erledigung. Wochenaufgaben zählen mit den Punkten, die die Aufgabe beim
 * Abhaken hatte (`points`, ältere Zeilen ohne Wert: Standard), der Übernahme-Bonus ist fest.
 */
export function pointsOf(a: Pick<Activity, 'kind' | 'takenOver' | 'points'>): number {
	switch (a.kind) {
		case 'chore':
			return (a.points ?? POINTS.chore) + (a.takenOver ? POINTS.takenOver : 0);
		case 'todo':
			return POINTS.todo;
		case 'shopping':
			return POINTS.shopping;
		case 'rating':
			return POINTS.rating;
		default:
			return 0;
	}
}

export interface PersonInfo {
	id: string;
	name: string;
	kuerzel: string;
	farbe: string;
}

export interface Standing {
	person: PersonInfo;
	points: number;
	/** Anzahl Erledigungen je Bereich. */
	counts: Record<ActivityKind, number>;
	/** Davon übernommene Aufgaben (Bonus). */
	takenOver: number;
	/** Platz (gleiche Punkte = gleicher Platz). */
	rank: number;
}

export interface WeekResult {
	/** Montag der Woche ("YYYY-MM-DD"). */
	start: string;
	standings: Standing[];
	/** Alle mit den meisten Punkten (bei Gleichstand mehrere); leer ohne Punkte. */
	winners: PersonInfo[];
}

export interface FeedEntry {
	id: string;
	kind: ActivityKind;
	title: string;
	at: Date;
	points: number;
	takenOver: boolean;
	count: number | null;
	person: PersonInfo | null;
}

export interface Leaderboard {
	today: string;
	/** Laufende Woche. */
	current: WeekResult;
	/** Vorwoche (für den Pokal). */
	previous: WeekResult;
	/** Abgeschlossene Wochen, neueste zuerst (ohne die laufende). */
	history: WeekResult[];
	/** Pokale (Wochensiege) je Person über `history`. */
	trophies: { person: PersonInfo; count: number }[];
	/** Wochentitel der laufenden Woche je Bereich. */
	titles: { kind: ActivityKind; title: string; persons: PersonInfo[]; count: number }[];
	/** Zuletzt erledigt (laufende Woche, neueste zuerst). */
	feed: FeedEntry[];
}

const emptyCounts = (): Record<ActivityKind, number> => ({
	chore: 0,
	todo: 0,
	shopping: 0,
	rating: 0
});

/** Wertung einer Woche aus den Protokollzeilen dieser Woche. Alle Personen erscheinen. */
export function scoreWeek(start: string, rows: Activity[], persons: PersonInfo[]): WeekResult {
	const byId = new Map<string, Omit<Standing, 'rank'>>(
		persons.map((p) => [p.id, { person: p, points: 0, counts: emptyCounts(), takenOver: 0 }])
	);
	for (const r of rows) {
		const s = r.personId ? byId.get(r.personId) : undefined;
		if (!s) continue; // ohne Person (Familiengerät) oder gelöschte Person
		const kind = r.kind as ActivityKind;
		if (!(kind in s.counts)) continue;
		s.points += pointsOf(r);
		s.counts[kind]++;
		if (r.takenOver) s.takenOver++;
	}
	const sorted = [...byId.values()].sort(
		(a, b) => b.points - a.points || a.person.name.localeCompare(b.person.name, 'de')
	);
	const standings: Standing[] = [];
	for (const [i, s] of sorted.entries()) {
		const prev = standings[i - 1];
		standings.push({ ...s, rank: prev && prev.points === s.points ? prev.rank : i + 1 });
	}
	const top = standings[0]?.points ?? 0;
	return {
		start,
		standings,
		winners: top > 0 ? standings.filter((s) => s.points === top).map((s) => s.person) : []
	};
}

/** Reine Auswertung (testbar ohne DB). `rows` aufsteigend nach Zeit. */
export function computeLeaderboard(
	rows: Activity[],
	persons: PersonInfo[],
	today: string,
	historyWeeks: number,
	feedLimit = 20
): Leaderboard {
	const monday = weekStart(today);
	const weeks = new Map<string, Activity[]>();
	for (const r of rows) {
		const w = weekStart(berlinDay(r.at));
		const list = weeks.get(w) ?? [];
		list.push(r);
		weeks.set(w, list);
	}
	const week = (start: string) => scoreWeek(start, weeks.get(start) ?? [], persons);

	const current = week(monday);
	const history: WeekResult[] = [];
	for (let i = 1; i <= historyWeeks; i++) history.push(week(addDays(monday, -7 * i)));

	const trophyCount = new Map<string, number>();
	for (const w of history) {
		for (const p of w.winners) trophyCount.set(p.id, (trophyCount.get(p.id) ?? 0) + 1);
	}
	const trophies = persons
		.filter((p) => trophyCount.has(p.id))
		.map((p) => ({ person: p, count: trophyCount.get(p.id)! }))
		.sort((a, b) => b.count - a.count || a.person.name.localeCompare(b.person.name, 'de'));

	const titles = KINDS.flatMap((kind) => {
		const best = Math.max(0, ...current.standings.map((s) => s.counts[kind]));
		if (best === 0) return [];
		return [
			{
				kind,
				title: KIND_TITLES[kind],
				persons: current.standings.filter((s) => s.counts[kind] === best).map((s) => s.person),
				count: best
			}
		];
	});

	const personById = new Map(persons.map((p) => [p.id, p]));
	const feed = (weeks.get(monday) ?? [])
		.slice()
		.reverse()
		.slice(0, feedLimit)
		.map((r) => ({
			id: r.id,
			kind: r.kind as ActivityKind,
			title: r.title,
			at: r.at,
			points: pointsOf(r),
			takenOver: r.takenOver,
			count: r.count,
			person: (r.personId && personById.get(r.personId)) || null
		}));

	return {
		today,
		current,
		previous: history[0],
		history,
		trophies,
		titles,
		feed
	};
}

/** Wertung aus der Datenbank: laufende Woche plus `historyWeeks` abgeschlossene Wochen. */
export function leaderboard(db: Db, today: string, historyWeeks = 8): Leaderboard {
	const from = addDays(weekStart(today), -7 * historyWeeks - 1); // ein Tag Puffer für die Zeitzone
	const rows = db
		.select()
		.from(activity)
		.where(gte(activity.at, new Date(`${from}T00:00:00Z`)))
		.orderBy(asc(activity.at))
		.all();
	return computeLeaderboard(rows, listPersonInfo(db), today, historyWeeks);
}

function listPersonInfo(db: Db): PersonInfo[] {
	return db
		.select({ id: person.id, name: person.name, kuerzel: person.kuerzel, farbe: person.farbe })
		.from(person)
		.orderBy(asc(person.createdAt))
		.all();
}

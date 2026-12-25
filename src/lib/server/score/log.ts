/**
 * Protokoll erledigter Dinge (Tabelle `activity`, Issue #28). Die Bereiche rufen diese
 * Funktionen beim Abhaken bzw. Zurücknehmen auf; Punkte und Wertung: `./index.ts`.
 */
import { and, eq } from 'drizzle-orm';
import { activity } from '../db/schema.ts';
import type { Db } from '../auth/db-type.ts';
import type { ACTIVITY_KINDS } from '../../score/points.ts';

export type ActivityKind = (typeof ACTIVITY_KINDS)[number];

/** Todo erledigt (nur einmal je Todo, auch wenn mehrfach gemeldet). */
export function logTodoDone(
	db: Db,
	todo: {
		id: string;
		title: string;
		listId: string;
		listName: string;
		dueDate: string | null;
	},
	personId: string,
	at: Date
) {
	unlogTodoDone(db, todo.id);
	db.insert(activity)
		.values({
			kind: 'todo',
			personId,
			at,
			refId: todo.id,
			title: todo.title,
			listId: todo.listId,
			listName: todo.listName,
			dueDate: todo.dueDate
		})
		.run();
}

/** Todo wieder geöffnet: Erledigung fällt aus dem Protokoll. */
export function unlogTodoDone(db: Db, todoId: string) {
	db.delete(activity)
		.where(and(eq(activity.kind, 'todo'), eq(activity.refId, todoId)))
		.run();
}

/** Ein Mal einer Wochenaufgabe erledigt (`points` = Punkte der Aufgabe, ohne Bonus). */
export function logChoreDone(
	db: Db,
	entry: {
		choreId: string;
		period: string;
		title: string;
		points: number;
		personId: string;
		at: Date;
	},
	takenOver: boolean
) {
	unlogChoreDone(db, entry.choreId, entry.period);
	db.insert(activity)
		.values({
			kind: 'chore',
			personId: entry.personId,
			at: entry.at,
			refId: entry.choreId,
			period: entry.period,
			title: entry.title,
			points: entry.points,
			takenOver
		})
		.run();
}

export function unlogChoreDone(db: Db, choreId: string, period: string) {
	db.delete(activity)
		.where(
			and(eq(activity.kind, 'chore'), eq(activity.refId, choreId), eq(activity.period, period))
		)
		.run();
}

/** Einkauf abgeschlossen (`count` Artikel im Wagen, optional mit Betrag in Cent). */
export function logShoppingFinished(
	db: Db,
	listId: string,
	listName: string,
	count: number,
	personId: string | null,
	at: Date,
	amountCents: number | null = null
) {
	db.insert(activity)
		.values({ kind: 'shopping', personId, at, refId: listId, title: listName, count, amountCents })
		.run();
}

/** Erste Bewertung eines Gerichts durch eine Person (Ändern zählt nicht erneut). */
export function logRating(db: Db, recipeId: string, title: string, personId: string, at: Date) {
	const where = and(
		eq(activity.kind, 'rating'),
		eq(activity.refId, recipeId),
		eq(activity.personId, personId)
	);
	if (db.select({ id: activity.id }).from(activity).where(where).get()) return;
	db.insert(activity).values({ kind: 'rating', personId, at, refId: recipeId, title }).run();
}

export function unlogRating(db: Db, recipeId: string, personId: string) {
	db.delete(activity)
		.where(
			and(
				eq(activity.kind, 'rating'),
				eq(activity.refId, recipeId),
				eq(activity.personId, personId)
			)
		)
		.run();
}

/**
 * Todo-Statistik (Issue #28). Erledigtes kommt aus dem Protokoll `activity` (bleibt nach
 * „Erledigte löschen“ erhalten), der offene Bestand aus `todo_item`.
 */
import { and, asc, eq, gte } from 'drizzle-orm';
import { activity, person, todoItem, todoList, type Activity } from '../db/schema.ts';
import type { Db } from '../auth/db-type.ts';
import {
	countByBucket,
	countByPerson,
	dayNumber,
	granularityFor,
	periodDays,
	spanDays,
	spanStart,
	type Granularity,
	type PersonShare,
	type StatsPeriodKey
} from '../stats/common.ts';
import { berlinDay } from '../../dates.ts';

export interface OpenTodo {
	title: string;
	listName: string;
	createdAt: Date;
	/** Tage seit dem Anlegen. */
	ageDays: number;
	dueDate: string | null;
}

export interface TodoStats {
	done: number;
	/** Erledigte pro Woche im Schnitt (mindestens über eine Woche gemittelt). */
	donePerWeek: number;
	/** Erledigte mit Fälligkeit … */
	doneWithDue: number;
	/** … davon spätestens am Fälligkeitstag erledigt. */
	doneOnTime: number;
	open: number;
	overdue: number;
	granularity: Granularity;
	buckets: { start: string; value: number }[];
	byPerson: PersonShare[];
	/** Erledigt bzw. offen je Liste (nach Erledigten absteigend). */
	byList: { name: string; done: number; open: number }[];
	/** Am längsten offen (älteste zuerst). */
	oldestOpen: OpenTodo[];
	firstDoneAt: Date | null;
}

interface PersonInfo {
	id: string;
	name: string;
	farbe: string;
	kuerzel: string;
}

interface OpenRow {
	title: string;
	listId: string;
	listName: string;
	dueDate: string | null;
	createdAt: Date;
}

/** Reine Auswertung (testbar ohne DB). `done` = Protokollzeilen „todo“ im Zeitraum. */
export function computeTodoStats(
	done: Activity[],
	open: OpenRow[],
	persons: PersonInfo[],
	days: number | null,
	today: string,
	firstDoneAt: Date | null,
	oldestLimit = 5
): TodoStats {
	const granularity = granularityFor(days);
	const span = spanDays(days, firstDoneAt ? berlinDay(firstDoneAt) : null, today);
	const from = spanStart(span, today);
	const doneDays = done.map((a) => berlinDay(a.at));

	const withDue = done.filter((a) => a.dueDate);
	const onTime = withDue.filter((a) => berlinDay(a.at) <= a.dueDate!);

	const lists = new Map<string, { name: string; done: number; open: number }>();
	const listOf = (key: string, name: string) => {
		const l = lists.get(key) ?? { name: name || 'Gelöschte Liste', done: 0, open: 0 };
		lists.set(key, l);
		return l;
	};
	for (const a of done) listOf(a.listId ?? `name:${a.listName}`, a.listName ?? '').done++;
	for (const o of open) listOf(o.listId, o.listName).open++;

	const round1 = (n: number) => Math.round(n * 10) / 10;
	return {
		done: done.length,
		donePerWeek: round1((done.length / Math.max(7, span)) * 7),
		doneWithDue: withDue.length,
		doneOnTime: onTime.length,
		open: open.length,
		overdue: open.filter((o) => o.dueDate !== null && o.dueDate < today).length,
		granularity,
		buckets: countByBucket(doneDays, from, today, granularity),
		byPerson: countByPerson(
			done.map((a) => a.personId),
			persons
		),
		byList: [...lists.values()].sort(
			(a, b) => b.done - a.done || b.open - a.open || a.name.localeCompare(b.name, 'de')
		),
		oldestOpen: [...open]
			.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
			.slice(0, oldestLimit)
			.map((o) => ({
				title: o.title,
				listName: o.listName,
				createdAt: o.createdAt,
				ageDays: dayNumber(today) - dayNumber(berlinDay(o.createdAt)),
				dueDate: o.dueDate
			})),
		firstDoneAt
	};
}

export function todoStats(
	db: Db,
	period: StatsPeriodKey,
	today: string,
	now = new Date()
): TodoStats {
	const days = periodDays(period);
	const since = days === null ? null : new Date(now.getTime() - days * 864e5);
	const isTodo = eq(activity.kind, 'todo');
	const done = db
		.select()
		.from(activity)
		.where(since ? and(isTodo, gte(activity.at, since)) : isTodo)
		.orderBy(asc(activity.at))
		.all();
	const first = db
		.select({ at: activity.at })
		.from(activity)
		.where(isTodo)
		.orderBy(asc(activity.at))
		.get();
	const open = db
		.select({
			title: todoItem.title,
			listId: todoItem.listId,
			listName: todoList.name,
			dueDate: todoItem.dueDate,
			createdAt: todoItem.createdAt,
			doneAt: todoItem.doneAt
		})
		.from(todoItem)
		.innerJoin(todoList, eq(todoList.id, todoItem.listId))
		.all()
		.filter((t) => t.doneAt === null);
	const persons = db
		.select({ id: person.id, name: person.name, farbe: person.farbe, kuerzel: person.kuerzel })
		.from(person)
		.all();
	return computeTodoStats(done, open, persons, days, today, first?.at ?? null);
}

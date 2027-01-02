import { and, asc, desc, eq, inArray, isNotNull, isNull, max, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/sqlite-core';
import { person, todoItem, todoItemAssignee, todoList } from '../db/schema.ts';
import type { Db } from '../auth/db-type.ts';
import { formString, type PersonRef } from '../auth/persons.ts';
import { logTodoDone, unlogTodoDone } from '../score/log.ts';
import { mayUndoFor, toActor, type ActorRef, type ChangeResult } from '../../score/undo.ts';
import { daysBetween, isValidDate } from '../../dates.ts';
import { dueInfo, type DueInfo } from './dates.ts';

export const TITLE_MAX = 200;
export const NOTE_MAX = 2000;

export interface ItemFields {
	title: string;
	note: string | null;
	/** "YYYY-MM-DD" oder null. */
	dueDate: string | null;
	assigneeIds: string[];
}

export type ItemErrors = Partial<Record<'title' | 'note' | 'dueDate' | 'assignees', string>>;

export interface ItemView {
	id: string;
	listId: string;
	title: string;
	note: string | null;
	dueDate: string | null;
	/** Relativer Fälligkeitstext (null ohne Datum). */
	due: DueInfo | null;
	assignees: PersonRef[];
	done: boolean;
	/** Name der Person, die abgehakt hat (null, wenn offen oder Person gelöscht). */
	doneByName: string | null;
	/** ID der Person, die abgehakt hat (null, wenn offen oder Person gelöscht). */
	doneById: string | null;
}

/**
 * Liest und prüft Titel, Notiz, Fälligkeit und Zuständige
 * (Felder `title`, `note`, `dueDate`, mehrfach `assignee`).
 */
export function parseItemFields(
	db: Db,
	form: FormData
): { values: ItemFields; errors: ItemErrors } {
	const title = formString(form, 'title');
	const note = formString(form, 'note');
	const dueDate = formString(form, 'dueDate');
	const assigneeIds = [
		...new Set(
			form.getAll('assignee').filter((v): v is string => typeof v === 'string' && v !== '')
		)
	];
	const values: ItemFields = {
		title,
		note: note || null,
		dueDate: dueDate || null,
		assigneeIds
	};

	const errors: ItemErrors = {};
	if (!title) errors.title = 'Bitte einen Titel eingeben.';
	else if ([...title].length > TITLE_MAX)
		errors.title = `Der Titel darf höchstens ${TITLE_MAX} Zeichen haben.`;
	if ([...note].length > NOTE_MAX)
		errors.note = `Die Notiz darf höchstens ${NOTE_MAX} Zeichen haben.`;
	if (dueDate && !isValidDate(dueDate)) errors.dueDate = 'Bitte ein gültiges Datum wählen.';
	if (assigneeIds.length > 0) {
		const found = db
			.select({ id: person.id })
			.from(person)
			.where(inArray(person.id, assigneeIds))
			.all();
		if (found.length !== assigneeIds.length) errors.assignees = 'Unbekannte Person ausgewählt.';
	}
	return { values, errors };
}

function nextPosition(db: Db, listId: string): number {
	const last = db
		.select({ p: max(todoItem.position) })
		.from(todoItem)
		.where(eq(todoItem.listId, listId))
		.get()?.p;
	return (last ?? 0) + 1;
}

function setAssignees(db: Db, itemId: string, personIds: string[]): void {
	db.delete(todoItemAssignee).where(eq(todoItemAssignee.itemId, itemId)).run();
	if (personIds.length > 0) {
		db.insert(todoItemAssignee)
			.values(personIds.map((personId) => ({ itemId, personId })))
			.run();
	}
}

/**
 * Neuer Eintrag am Ende der Liste; gibt die ID zurück.
 * `createdBy` = null: am Familiengerät ohne Auswahl angelegt.
 */
export function addItem(
	db: Db,
	listId: string,
	fields: ItemFields,
	createdBy: string | null
): string {
	return db.transaction((tx) => {
		const id = tx
			.insert(todoItem)
			.values({
				listId,
				title: fields.title,
				note: fields.note,
				dueDate: fields.dueDate,
				position: nextPosition(tx, listId),
				createdBy
			})
			.returning({ id: todoItem.id })
			.get().id;
		setAssignees(tx, id, fields.assigneeIds);
		return id;
	});
}

/** Ändert Titel, Notiz, Fälligkeit und Zuständige; gibt die neu zuständigen Personen zurück. */
export function updateItem(db: Db, itemId: string, fields: ItemFields): string[] {
	return db.transaction((tx) => {
		const before = new Set(
			tx
				.select({ id: todoItemAssignee.personId })
				.from(todoItemAssignee)
				.where(eq(todoItemAssignee.itemId, itemId))
				.all()
				.map((a) => a.id)
		);
		tx.update(todoItem)
			.set({ title: fields.title, note: fields.note, dueDate: fields.dueDate })
			.where(eq(todoItem.id, itemId))
			.run();
		setAssignees(tx, itemId, fields.assigneeIds);
		return fields.assigneeIds.filter((id) => !before.has(id));
	});
}

/** Verschiebt einen Eintrag ans Ende einer anderen Liste. */
export function moveItem(db: Db, itemId: string, targetListId: string): void {
	db.transaction((tx) => {
		const item = tx
			.select({ listId: todoItem.listId })
			.from(todoItem)
			.where(eq(todoItem.id, itemId))
			.get();
		if (!item || item.listId === targetListId) return;
		tx.update(todoItem)
			.set({ listId: targetListId, position: nextPosition(tx, targetListId) })
			.where(eq(todoItem.id, itemId))
			.run();
	});
}

/**
 * Hakt ab (`done = true`, setzt doneAt/doneBy) oder öffnet wieder.
 * Bewusst ein Zielzustand statt „umschalten“: zwei Geräte, die gleichzeitig abhaken,
 * öffnen den Eintrag so nicht versehentlich wieder.
 * Wieder öffnen darf nur, wer abgehakt hat, oder ein Elternteil (TM-06, `mayUndoFor`);
 * sonst `forbidden` und nichts ändert sich.
 */
export function setDone(
	db: Db,
	itemId: string,
	done: boolean,
	actor: ActorRef,
	now: Date = new Date()
): ChangeResult {
	const personId = toActor(actor).id;
	return db.transaction((tx): ChangeResult => {
		const row = tx
			.select({ doneAt: todoItem.doneAt, doneBy: todoItem.doneBy })
			.from(todoItem)
			.where(eq(todoItem.id, itemId))
			.get();
		if (!row) return 'not-found';
		if (done) {
			const changed = tx
				.update(todoItem)
				.set({ doneAt: now, doneBy: personId })
				.where(and(eq(todoItem.id, itemId), isNull(todoItem.doneAt)))
				.returning({ title: todoItem.title, listId: todoItem.listId, dueDate: todoItem.dueDate })
				.get();
			if (changed) {
				const list = tx
					.select({ name: todoList.name })
					.from(todoList)
					.where(eq(todoList.id, changed.listId))
					.get();
				logTodoDone(tx, { id: itemId, ...changed, listName: list?.name ?? '' }, personId, now);
			}
			return 'ok';
		}
		if (!row.doneAt) return 'ok';
		if (!mayUndoFor(row.doneBy, actor)) return 'forbidden';
		tx.update(todoItem).set({ doneAt: null, doneBy: null }).where(eq(todoItem.id, itemId)).run();
		unlogTodoDone(tx, itemId);
		return 'ok';
	});
}

export function deleteItem(db: Db, itemId: string): void {
	db.delete(todoItem).where(eq(todoItem.id, itemId)).run();
}

/** Was zum Wiederherstellen („Rückgängig“) eines gelöschten Eintrags nötig ist. */
export interface DeletedItem {
	title: string;
	note: string | null;
	dueDate: string | null;
	assigneeIds: string[];
	position: number;
	done: boolean;
}

/** Löscht einen Eintrag und gibt zurück, was „Rückgängig“ braucht. */
export function deleteItemWithUndo(db: Db, itemId: string): DeletedItem | undefined {
	return db.transaction((tx) => {
		const row = tx.select().from(todoItem).where(eq(todoItem.id, itemId)).get();
		if (!row) return undefined;
		const assigneeIds = tx
			.select({ id: todoItemAssignee.personId })
			.from(todoItemAssignee)
			.where(eq(todoItemAssignee.itemId, itemId))
			.all()
			.map((a) => a.id);
		tx.delete(todoItem).where(eq(todoItem.id, itemId)).run();
		return {
			title: row.title,
			note: row.note,
			dueDate: row.dueDate,
			assigneeIds,
			position: row.position,
			done: row.doneAt !== null
		};
	});
}

/**
 * „Rückgängig“: legt einen gelöschten Eintrag wieder an – an seiner alten Position
 * und, falls er erledigt war, wieder erledigt (von der Person, die zurückholt).
 */
export function restoreItem(
	db: Db,
	listId: string,
	fields: ItemFields,
	extra: { position: number | null; done: boolean },
	personId: string | null
): string {
	return db.transaction((tx) => {
		const id = tx
			.insert(todoItem)
			.values({
				listId,
				title: fields.title,
				note: fields.note,
				dueDate: fields.dueDate,
				position: extra.position ?? nextPosition(tx, listId),
				createdBy: personId,
				...(extra.done ? { doneAt: new Date(), doneBy: personId } : {})
			})
			.returning({ id: todoItem.id })
			.get().id;
		setAssignees(tx, id, fields.assigneeIds);
		return id;
	});
}

/** Löscht alle erledigten Einträge einer Liste; gibt die Anzahl zurück. */
export function clearDone(db: Db, listId: string): number {
	return db
		.delete(todoItem)
		.where(and(eq(todoItem.listId, listId), isNotNull(todoItem.doneAt)))
		.run().changes;
}

/** Rohdaten eines Eintrags (für Existenz- und Zugehörigkeitsprüfung). */
export function getItemRow(db: Db, itemId: string) {
	return db.select().from(todoItem).where(eq(todoItem.id, itemId)).get();
}

// ---------------------------------------------------------------------------
// Lesen für die Anzeige
// ---------------------------------------------------------------------------

const doneByPerson = alias(person, 'done_by_person');

const itemColumns = {
	id: todoItem.id,
	listId: todoItem.listId,
	title: todoItem.title,
	note: todoItem.note,
	dueDate: todoItem.dueDate,
	doneAt: todoItem.doneAt,
	doneByName: doneByPerson.name,
	doneById: doneByPerson.id
};

type ItemRow = {
	id: string;
	listId: string;
	title: string;
	note: string | null;
	dueDate: string | null;
	doneAt: Date | null;
	doneByName: string | null;
	doneById: string | null;
};

/** Sortierung offener Einträge: Fälligkeit (ohne Datum zuletzt), dann Position. */
const dueOrder = [sql`${todoItem.dueDate} is null`, asc(todoItem.dueDate)] as const;

function assigneesFor(db: Db, itemIds: string[]): Map<string, PersonRef[]> {
	const map = new Map<string, PersonRef[]>();
	if (itemIds.length === 0) return map;
	const rows = db
		.select({
			itemId: todoItemAssignee.itemId,
			id: person.id,
			name: person.name,
			kuerzel: person.kuerzel,
			farbe: person.farbe
		})
		.from(todoItemAssignee)
		.innerJoin(person, eq(person.id, todoItemAssignee.personId))
		.where(inArray(todoItemAssignee.itemId, itemIds))
		.orderBy(asc(person.createdAt), asc(person.name))
		.all();
	for (const { itemId, ...p } of rows) {
		const list = map.get(itemId);
		if (list) list.push(p);
		else map.set(itemId, [p]);
	}
	return map;
}

function toViews(db: Db, rows: ItemRow[], today: string): ItemView[] {
	const assignees = assigneesFor(
		db,
		rows.map((r) => r.id)
	);
	return rows.map((r) => ({
		id: r.id,
		listId: r.listId,
		title: r.title,
		note: r.note,
		dueDate: r.dueDate,
		due: r.dueDate && !r.doneAt ? dueInfo(r.dueDate, today) : null,
		assignees: assignees.get(r.id) ?? [],
		done: r.doneAt !== null,
		doneByName: r.doneAt ? r.doneByName : null,
		doneById: r.doneAt ? r.doneById : null
	}));
}

/** Offene und erledigte Einträge einer Liste. `today` = "YYYY-MM-DD" in Berlin. */
export function listItems(
	db: Db,
	listId: string,
	today: string
): { open: ItemView[]; done: ItemView[] } {
	const base = () =>
		db
			.select(itemColumns)
			.from(todoItem)
			.leftJoin(doneByPerson, eq(doneByPerson.id, todoItem.doneBy))
			.$dynamic();
	const open = base()
		.where(and(eq(todoItem.listId, listId), isNull(todoItem.doneAt)))
		.orderBy(...dueOrder, asc(todoItem.position), asc(todoItem.createdAt))
		.all();
	const done = base()
		.where(and(eq(todoItem.listId, listId), isNotNull(todoItem.doneAt)))
		.orderBy(desc(todoItem.doneAt))
		.all();
	return { open: toViews(db, open, today), done: toViews(db, done, today) };
}

/** Ein Eintrag mit Zuständigen (oder undefined). */
export function getItem(db: Db, itemId: string, today: string): ItemView | undefined {
	const row = db
		.select(itemColumns)
		.from(todoItem)
		.leftJoin(doneByPerson, eq(doneByPerson.id, todoItem.doneBy))
		.where(eq(todoItem.id, itemId))
		.get();
	return row ? toViews(db, [row], today)[0] : undefined;
}

/** „Meine Todos“: offene Einträge aller Listen, die `personId` zugewiesen sind, nach Fälligkeit. */
export function myTodos(
	db: Db,
	personId: string,
	today: string
): (ItemView & { listName: string })[] {
	const rows = db
		.select({ ...itemColumns, listName: todoList.name, listPosition: todoList.position })
		.from(todoItem)
		.innerJoin(
			todoItemAssignee,
			and(eq(todoItemAssignee.itemId, todoItem.id), eq(todoItemAssignee.personId, personId))
		)
		.innerJoin(todoList, eq(todoList.id, todoItem.listId))
		.leftJoin(doneByPerson, eq(doneByPerson.id, todoItem.doneBy))
		.where(isNull(todoItem.doneAt))
		.orderBy(...dueOrder, asc(todoList.position), asc(todoItem.position))
		.all();
	const views = toViews(db, rows, today);
	return views.map((v, i) => ({ ...v, listName: rows[i].listName }));
}

/**
 * „Alle Todos“ am Familiengerät: offene Einträge aller Listen, egal wem (oder ob
 * jemandem) zugewiesen, nach Fälligkeit.
 */
export function allTodos(db: Db, today: string): (ItemView & { listName: string })[] {
	const rows = db
		.select({ ...itemColumns, listName: todoList.name })
		.from(todoItem)
		.innerJoin(todoList, eq(todoList.id, todoItem.listId))
		.leftJoin(doneByPerson, eq(doneByPerson.id, todoItem.doneBy))
		.where(isNull(todoItem.doneAt))
		.orderBy(...dueOrder, asc(todoList.position), asc(todoItem.position))
		.all();
	const views = toViews(db, rows, today);
	return views.map((v, i) => ({ ...v, listName: rows[i].listName }));
}

/**
 * Startseite am Familiengerät: offene Todos aller Listen und Personen, die überfällig
 * oder bis `today + horizonDays` fällig sind – nach Fälligkeit. `laterCount` zählt die
 * übrigen offenen (später oder ohne Datum).
 */
export function familyTodos(
	db: Db,
	today: string,
	horizonDays: number
): { upcoming: (ItemView & { listName: string })[]; laterCount: number } {
	const all = allTodos(db, today);
	const upcoming = all.filter(
		(t) => t.dueDate !== null && daysBetween(today, t.dueDate) <= horizonDays
	);
	return { upcoming, laterCount: all.length - upcoming.length };
}

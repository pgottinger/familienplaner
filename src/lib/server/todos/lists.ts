import { and, asc, count, eq, isNull, max } from 'drizzle-orm';
import { todoItem, todoList } from '../db/schema';
import type { Db } from '../auth/db-type';
import { formString } from '../auth/persons';

export const DEFAULT_LIST_NAME = 'Allgemein';
export const LIST_NAME_MAX = 60;

export interface ListSummary {
	id: string;
	name: string;
	/** Anzahl offener (nicht erledigter) Einträge. */
	openCount: number;
}

/** Liest und prüft den Listennamen (Feld `name`). */
export function parseListName(form: FormData): { name: string; error?: string } {
	const name = formString(form, 'name');
	if (!name) return { name, error: 'Bitte einen Namen eingeben.' };
	if ([...name].length > LIST_NAME_MAX) {
		return { name, error: `Der Name darf höchstens ${LIST_NAME_MAX} Zeichen haben.` };
	}
	return { name };
}

export function getList(db: Db, id: string) {
	return db.select().from(todoList).where(eq(todoList.id, id)).get();
}

/** Legt die Liste „Allgemein“ an, wenn es noch keine Liste gibt. Gibt true zurück, falls angelegt. */
export function ensureDefaultList(db: Db): boolean {
	return db.transaction((tx) => {
		const n = tx.select({ n: count() }).from(todoList).get()?.n ?? 0;
		if (n > 0) return false;
		tx.insert(todoList).values({ name: DEFAULT_LIST_NAME, position: 1 }).run();
		return true;
	});
}

/** Alle Listen nach `position` mit Anzahl offener Einträge. */
export function listLists(db: Db): ListSummary[] {
	return db
		.select({ id: todoList.id, name: todoList.name, openCount: count(todoItem.id) })
		.from(todoList)
		.leftJoin(todoItem, and(eq(todoItem.listId, todoList.id), isNull(todoItem.doneAt)))
		.groupBy(todoList.id)
		.orderBy(asc(todoList.position), asc(todoList.createdAt))
		.all();
}

/** Neue Liste am Ende; gibt die ID zurück. */
export function createList(db: Db, name: string): string {
	const last =
		db
			.select({ p: max(todoList.position) })
			.from(todoList)
			.get()?.p ?? 0;
	return db
		.insert(todoList)
		.values({ name, position: last + 1 })
		.returning({ id: todoList.id })
		.get().id;
}

export function renameList(db: Db, id: string, name: string): void {
	db.update(todoList).set({ name }).where(eq(todoList.id, id)).run();
}

/** Löscht die Liste samt Einträgen (und deren Zuständigen). */
export function deleteList(db: Db, id: string): void {
	db.transaction((tx) => {
		// Fremdschlüssel löschen kaskadierend; explizit, falls foreign_keys einmal aus ist.
		tx.delete(todoItem).where(eq(todoItem.listId, id)).run();
		tx.delete(todoList).where(eq(todoList.id, id)).run();
	});
}

/**
 * Neue Reihenfolge nach Ziehen und Ablegen: `ids` in dieser Reihenfolge, unbekannte
 * IDs werden ignoriert, inzwischen neu angelegte Listen hängen hinten an.
 */
export function reorderLists(db: Db, ids: string[]): boolean {
	return db.transaction((tx) => {
		const all = tx
			.select({ id: todoList.id })
			.from(todoList)
			.orderBy(asc(todoList.position), asc(todoList.createdAt), asc(todoList.id))
			.all()
			.map((l) => l.id);
		const order = [...new Set(ids.filter((id) => all.includes(id)))];
		const next = [...order, ...all.filter((id) => !order.includes(id))];
		if (next.every((id, i) => id === all[i])) return false;
		next.forEach((id, i) => {
			tx.update(todoList)
				.set({ position: i + 1 })
				.where(eq(todoList.id, id))
				.run();
		});
		return true;
	});
}

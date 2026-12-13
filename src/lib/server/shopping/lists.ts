import { and, asc, count, eq, isNotNull, isNull, max } from 'drizzle-orm';
import { shoppingItem, shoppingList, type ShoppingList } from '../db/schema.ts';
import type { Db } from '../auth/db-type.ts';
import { recordItemPurchase } from './articles.ts';
import { cleanText } from './text.ts';

export const DEFAULT_LIST_NAME = 'Einkaufsliste';

export interface ListSummary {
	id: string;
	name: string;
	openCount: number;
}

export function getList(db: Db, id: string): ShoppingList | undefined {
	return db.select().from(shoppingList).where(eq(shoppingList.id, id)).get();
}

/** Alle Listen nach `position` mit Anzahl offener Einträge. */
export function listLists(db: Db): ListSummary[] {
	const counts = new Map(
		db
			.select({ listId: shoppingItem.listId, n: count() })
			.from(shoppingItem)
			.where(isNull(shoppingItem.checkedAt))
			.groupBy(shoppingItem.listId)
			.all()
			.map((r) => [r.listId, r.n])
	);
	return db
		.select({ id: shoppingList.id, name: shoppingList.name })
		.from(shoppingList)
		.orderBy(asc(shoppingList.position), asc(shoppingList.createdAt))
		.all()
		.map((l) => ({ ...l, openCount: counts.get(l.id) ?? 0 }));
}

/** Wie `listLists`, legt aber „Einkaufsliste“ an, wenn es noch keine Liste gibt. */
export function ensureDefaultList(db: Db): { lists: ListSummary[]; created: boolean } {
	return db.transaction((tx) => {
		const lists = listLists(tx);
		if (lists.length > 0) return { lists, created: false };
		createList(tx, DEFAULT_LIST_NAME);
		return { lists: listLists(tx), created: true };
	});
}

export function createList(db: Db, name: string): ShoppingList {
	const last = db
		.select({ p: max(shoppingList.position) })
		.from(shoppingList)
		.get()?.p;
	return db
		.insert(shoppingList)
		.values({ name: cleanText(name), position: (last ?? 0) + 1 })
		.returning()
		.get();
}

export function renameList(db: Db, id: string, name: string): void {
	db.update(shoppingList)
		.set({ name: cleanText(name) })
		.where(eq(shoppingList.id, id))
		.run();
}

/** Löscht eine Liste; abgehakte Einträge zählen dabei als gekauft. */
export function deleteList(db: Db, id: string): void {
	db.transaction((tx) => {
		const checked = tx
			.select()
			.from(shoppingItem)
			.where(and(eq(shoppingItem.listId, id), isNotNull(shoppingItem.checkedAt)))
			.all();
		for (const item of checked) recordItemPurchase(tx, item);
		tx.delete(shoppingList).where(eq(shoppingList.id, id)).run();
	});
}

/** Verschiebt eine Liste in der Reihenfolge um eine Stelle (Tausch mit dem Nachbarn). */
export function moveList(db: Db, id: string, dir: 'up' | 'down'): boolean {
	return db.transaction((tx) => {
		const all = tx
			.select({ id: shoppingList.id, position: shoppingList.position })
			.from(shoppingList)
			.orderBy(asc(shoppingList.position), asc(shoppingList.createdAt), asc(shoppingList.id))
			.all();
		const idx = all.findIndex((l) => l.id === id);
		const otherIdx = dir === 'up' ? idx - 1 : idx + 1;
		if (idx < 0 || otherIdx < 0 || otherIdx >= all.length) return false;
		[all[idx], all[otherIdx]] = [all[otherIdx], all[idx]];
		// Wenige Listen: einfach durchnummerieren (robust auch bei gleichen Positionen).
		all.forEach((l, i) => {
			tx.update(shoppingList)
				.set({ position: i + 1 })
				.where(eq(shoppingList.id, l.id))
				.run();
		});
		return true;
	});
}

/**
 * Neue Reihenfolge nach Ziehen und Ablegen: `ids` in dieser Reihenfolge, unbekannte
 * IDs werden ignoriert, inzwischen neu angelegte Listen hängen hinten an.
 */
export function reorderLists(db: Db, ids: string[]): boolean {
	return db.transaction((tx) => {
		const all = tx
			.select({ id: shoppingList.id })
			.from(shoppingList)
			.orderBy(asc(shoppingList.position), asc(shoppingList.createdAt), asc(shoppingList.id))
			.all()
			.map((l) => l.id);
		const order = [...new Set(ids.filter((id) => all.includes(id)))];
		const next = [...order, ...all.filter((id) => !order.includes(id))];
		if (next.every((id, i) => id === all[i])) return false;
		next.forEach((id, i) => {
			tx.update(shoppingList)
				.set({ position: i + 1 })
				.where(eq(shoppingList.id, id))
				.run();
		});
		return true;
	});
}

/** Cookie, in dem sich ein Gerät die zuletzt benutzte Einkaufsliste merkt. */
export const LAST_LIST_COOKIE = 'einkauf_liste';

/**
 * Welche Liste `/einkauf` öffnet: die zuletzt auf diesem Gerät benutzte, wenn
 * es sie noch gibt, sonst die erste.
 */
export function pickStartList(lists: { id: string }[], lastListId: string | undefined) {
	return lists.find((l) => l.id === lastListId)?.id ?? lists[0]?.id;
}

import { and, asc, eq, isNotNull, isNull, max } from 'drizzle-orm';
import { shoppingItem, shoppingList, type ShoppingItem } from '../db/schema.ts';
import { logShoppingFinished } from '../score/log.ts';
import type { Db } from '../auth/db-type.ts';
import {
	findArticleByName,
	findOrCreateArticle,
	getArticle,
	recordItemPurchase,
	rememberArticleList
} from './articles.ts';
import { cleanText, splitQuantity } from './text.ts';

export type ItemSource = 'manuell' | 'stammartikel' | 'essensplan';

const order = [asc(shoppingItem.position), asc(shoppingItem.createdAt), asc(shoppingItem.id)];

/** Alle Einträge einer Liste in Laden-Reihenfolge. */
export function listItems(db: Db, listId: string): ShoppingItem[] {
	return db
		.select()
		.from(shoppingItem)
		.where(eq(shoppingItem.listId, listId))
		.orderBy(...order)
		.all();
}

export function getItem(db: Db, listId: string, itemId: string): ShoppingItem | undefined {
	return db
		.select()
		.from(shoppingItem)
		.where(and(eq(shoppingItem.id, itemId), eq(shoppingItem.listId, listId)))
		.get();
}

function nextPosition(db: Db, listId: string): number {
	const last = db
		.select({ p: max(shoppingItem.position) })
		.from(shoppingItem)
		.where(eq(shoppingItem.listId, listId))
		.get()?.p;
	return (last ?? 0) + 1;
}

function openItemForArticle(db: Db, listId: string, articleId: string) {
	return db
		.select()
		.from(shoppingItem)
		.where(
			and(
				eq(shoppingItem.listId, listId),
				eq(shoppingItem.articleId, articleId),
				isNull(shoppingItem.checkedAt)
			)
		)
		.get();
}

export interface AddItemInput {
	listId: string;
	/** Bereits geprüfter Name (1–100 Zeichen), ggf. mit führender Menge („2 l Milch“). */
	name: string;
	quantity: string | null;
	personId: string | null;
	source?: ItemSource;
	/** Vom Gerät vergebene ID (Offline-Abgleich); sonst erzeugt die DB eine. */
	id?: string;
}

/**
 * Hängt einen Eintrag am Ende der Liste an und verknüpft ihn mit einem Artikel
 * (per `nameKey` gefunden oder neu angelegt). Bei normalen Artikeln wird die
 * Liste als ihr Geschäft gemerkt (`rememberArticleList`). Steht derselbe Artikel schon offen
 * auf der Liste, wird nichts doppelt eingetragen (`duplicate: true`).
 */
export function addItem(db: Db, input: AddItemInput): { item: ShoppingItem; duplicate: boolean } {
	return db.transaction((tx) => {
		let name = cleanText(input.name);
		let quantity = input.quantity ? cleanText(input.quantity) : null;
		// Führende Menge nur abtrennen, wenn keine Menge angegeben ist und der
		// komplette Text nicht selbst ein bekannter Artikel ist („4 Jahreszeiten“).
		if (!quantity && !findArticleByName(tx, name)) ({ name, quantity } = splitQuantity(name));

		const art = findOrCreateArticle(tx, name);
		rememberArticleList(tx, art.id, input.listId);
		const existing = openItemForArticle(tx, input.listId, art.id);
		if (existing) {
			if (quantity && !existing.quantity) {
				tx.update(shoppingItem).set({ quantity }).where(eq(shoppingItem.id, existing.id)).run();
				existing.quantity = quantity;
			}
			return { item: existing, duplicate: true };
		}
		const item = tx
			.insert(shoppingItem)
			.values({
				id: input.id,
				listId: input.listId,
				articleId: art.id,
				name: art.name,
				quantity,
				position: nextPosition(tx, input.listId),
				source: input.source ?? 'manuell',
				addedBy: input.personId
			})
			.returning()
			.get();
		return { item, duplicate: false };
	});
}

/** Übernimmt einen Stammartikel-Vorschlag (Menge = übliche Menge). */
export function addSuggestion(
	db: Db,
	listId: string,
	articleId: string,
	personId: string | null,
	/** Vom Gerät vergebene ID (Offline-Abgleich). */
	id?: string
): ShoppingItem | undefined {
	const art = getArticle(db, articleId);
	if (!art) return undefined;
	return db.transaction((tx) => {
		const existing = openItemForArticle(tx, listId, art.id);
		if (existing) return existing;
		return tx
			.insert(shoppingItem)
			.values({
				id,
				listId,
				articleId: art.id,
				name: art.name,
				quantity: art.defaultQuantity,
				position: nextPosition(tx, listId),
				source: 'stammartikel',
				addedBy: personId
			})
			.returning()
			.get();
	});
}

/**
 * Hakt einen Eintrag ab bzw. nimmt ihn zurück (idempotent: setzt den gewünschten
 * Zustand, damit gleichzeitiges Tippen zweier Personen nichts umdreht).
 *
 * `article.lastBoughtAt` wird hier bewusst NICHT geschrieben: Ein abgehakter
 * Eintrag zählt über `effectiveLastBought` sofort als Kauf; in die Spalte
 * übernommen wird er erst, wenn er die Liste verlässt (`finishShopping`,
 * `deleteItem`, `deleteList`). So ist Zurücknehmen exakt umkehrbar.
 */
export function setChecked(
	db: Db,
	listId: string,
	itemId: string,
	checked: boolean,
	personId: string | null,
	now = new Date()
): boolean {
	const item = getItem(db, listId, itemId);
	if (!item) return false;
	if (checked === !!item.checkedAt) return true;
	db.update(shoppingItem)
		.set(checked ? { checkedAt: now, checkedBy: personId } : { checkedAt: null, checkedBy: null })
		.where(eq(shoppingItem.id, itemId))
		.run();
	return true;
}

/**
 * Verschiebt einen offenen Eintrag um eine Stelle unter den offenen Einträgen
 * (tauscht die Position mit dem Nachbarn). Gibt false zurück, wenn es nicht geht.
 */
export function moveItem(db: Db, listId: string, itemId: string, dir: 'up' | 'down'): boolean {
	return db.transaction((tx) => {
		const all = listItems(tx, listId);
		const open = all.filter((i) => !i.checkedAt);
		const idx = open.findIndex((i) => i.id === itemId);
		const other = open[dir === 'up' ? idx - 1 : idx + 1];
		if (idx < 0 || !other) return false;
		const a = open[idx];

		if (a.position !== other.position) {
			tx.update(shoppingItem)
				.set({ position: other.position })
				.where(eq(shoppingItem.id, a.id))
				.run();
			tx.update(shoppingItem)
				.set({ position: a.position })
				.where(eq(shoppingItem.id, other.id))
				.run();
			return true;
		}
		// Gleiche Positionen (z. B. Altdaten): alles neu durchnummerieren, dabei tauschen.
		const ia = all.indexOf(a);
		const ib = all.indexOf(other);
		[all[ia], all[ib]] = [all[ib], all[ia]];
		all.forEach((item, i) => {
			tx.update(shoppingItem)
				.set({ position: i + 1 })
				.where(eq(shoppingItem.id, item.id))
				.run();
		});
		return true;
	});
}

/**
 * Setzt einen offenen Eintrag vor `beforeId` (null = ans Ende der offenen
 * Einträge), z. B. nach Ziehen und Ablegen. Neue Position = Mittelwert der
 * Nachbarn unter den offenen Einträgen; bei gleichen Positionen (Altdaten)
 * wird neu durchnummeriert. Gibt false zurück, wenn es den Eintrag nicht gibt,
 * er abgehakt ist oder `beforeId` kein anderer offener Eintrag der Liste ist.
 */
export function reorderItem(
	db: Db,
	listId: string,
	itemId: string,
	beforeId: string | null
): boolean {
	return db.transaction((tx) => {
		const all = listItems(tx, listId);
		const open = all.filter((i) => !i.checkedAt);
		const item = open.find((i) => i.id === itemId);
		if (!item || beforeId === itemId) return false;
		const rest = open.filter((i) => i.id !== itemId);
		const index = beforeId === null ? rest.length : rest.findIndex((i) => i.id === beforeId);
		if (index < 0) return false;
		const prev = rest[index - 1];
		const next = rest[index];
		// Herausnehmen und an derselben Stelle einsetzen: nichts zu tun.
		if (index === open.indexOf(item)) return true;
		let position: number;
		if (prev && next) position = (prev.position + next.position) / 2;
		else if (prev) position = prev.position + 1;
		else if (next) position = next.position - 1;
		else return true;
		const collides = (prev && position <= prev.position) || (next && position >= next.position);
		if (!collides) {
			tx.update(shoppingItem).set({ position }).where(eq(shoppingItem.id, itemId)).run();
			return true;
		}
		// Gleiche Positionen: alle Einträge in neuer Reihenfolge durchnummerieren.
		const order = [...rest];
		order.splice(index, 0, item);
		const checked = all.filter((i) => i.checkedAt);
		[...order, ...checked].forEach((entry, i) => {
			tx.update(shoppingItem)
				.set({ position: i + 1 })
				.where(eq(shoppingItem.id, entry.id))
				.run();
		});
		return true;
	});
}

/** Ändert Name und Menge; der Artikel wird anhand des neuen Namens neu zugeordnet. */
export function updateItem(
	db: Db,
	listId: string,
	itemId: string,
	fields: { name: string; quantity: string | null }
): boolean {
	return db.transaction((tx) => {
		const item = getItem(tx, listId, itemId);
		if (!item) return false;
		const art = findOrCreateArticle(tx, fields.name);
		rememberArticleList(tx, art.id, listId);
		tx.update(shoppingItem)
			.set({ name: art.name, articleId: art.id, quantity: fields.quantity })
			.where(eq(shoppingItem.id, itemId))
			.run();
		return true;
	});
}

/** Entfernt einen Eintrag. War er abgehakt, zählt er als gekauft. */
export function deleteItem(db: Db, listId: string, itemId: string): boolean {
	return db.transaction((tx) => {
		const item = getItem(tx, listId, itemId);
		if (!item) return false;
		recordItemPurchase(tx, item);
		tx.delete(shoppingItem).where(eq(shoppingItem.id, itemId)).run();
		return true;
	});
}

export interface DeletedItem {
	name: string;
	quantity: string | null;
	/** Offener Eintrag, der direkt darunter stand (null = es war der letzte). */
	beforeId: string | null;
}

/**
 * Entfernt einen offenen Eintrag und liefert, was zum Rückgängigmachen nötig
 * ist (`restoreItem`). Abgehakte Einträge: wie `deleteItem` (zählen als gekauft,
 * kein Rückgängig). Undefined, wenn es den Eintrag nicht gibt.
 */
export function deleteItemWithUndo(
	db: Db,
	listId: string,
	itemId: string
): DeletedItem | null | undefined {
	return db.transaction((tx) => {
		const item = getItem(tx, listId, itemId);
		if (!item) return undefined;
		if (item.checkedAt) {
			deleteItem(tx, listId, itemId);
			return null;
		}
		const open = listItems(tx, listId).filter((i) => !i.checkedAt);
		const next = open[open.findIndex((i) => i.id === itemId) + 1];
		tx.delete(shoppingItem).where(eq(shoppingItem.id, itemId)).run();
		return { name: item.name, quantity: item.quantity, beforeId: next?.id ?? null };
	});
}

/**
 * Macht das Löschen rückgängig: trägt den Artikel wieder ein und setzt ihn vor
 * `beforeId` (wenn es den noch offen gibt). Steht der Artikel inzwischen wieder
 * offen auf der Liste, bleibt es bei diesem Eintrag.
 */
export function restoreItem(
	db: Db,
	listId: string,
	deleted: DeletedItem,
	personId: string | null
): ShoppingItem {
	return db.transaction((tx) => {
		const { item, duplicate } = addItem(tx, {
			listId,
			name: deleted.name,
			quantity: deleted.quantity,
			personId
		});
		if (!duplicate && deleted.beforeId) reorderItem(tx, listId, item.id, deleted.beforeId);
		return item;
	});
}

/**
 * „Einkauf abschließen“: übernimmt die Kaufzeit aller abgehakten Einträge in
 * `article.lastBoughtAt` und entfernt sie von der Liste. Gibt die Anzahl zurück.
 * Mit Wageninhalt zählt das als ein Einkauf der Person (`personId`) für die
 * Familienwertung; `amountCents` ist der optional angegebene Betrag (Issue #30).
 * Mit `onlyItemIds` (Offline-Abschluss, Issue #62) nur diese Einträge – und nur,
 * wenn sie noch abgehakt sind; was andere inzwischen abgehakt haben, bleibt im Wagen.
 */
export function finishShopping(
	db: Db,
	listId: string,
	personId: string | null = null,
	now = new Date(),
	amountCents: number | null = null,
	onlyItemIds?: ReadonlySet<string>
): number {
	return db.transaction((tx) => {
		const checked = tx
			.select()
			.from(shoppingItem)
			.where(and(eq(shoppingItem.listId, listId), isNotNull(shoppingItem.checkedAt)))
			.all()
			.filter((item) => !onlyItemIds || onlyItemIds.has(item.id));
		for (const item of checked) {
			recordItemPurchase(tx, item);
			tx.delete(shoppingItem).where(eq(shoppingItem.id, item.id)).run();
		}
		if (checked.length > 0) {
			const list = tx
				.select({ name: shoppingList.name })
				.from(shoppingList)
				.where(eq(shoppingList.id, listId))
				.get();
			logShoppingFinished(tx, listId, list?.name ?? '', checked.length, personId, now, amountCents);
		}
		return checked.length;
	});
}

/**
 * Verschiebt einen offenen Eintrag ans Ende einer anderen Liste und merkt sich
 * die Liste als Geschäft des Artikels. Steht der Artikel dort schon offen, wird
 * der Eintrag stattdessen entfernt (nichts doppelt). Abgehakte Einträge (schon
 * im Wagen) bleiben, wo sie sind. Gibt false zurück, wenn nichts zu tun war.
 */
export function moveItemToList(
	db: Db,
	fromListId: string,
	itemId: string,
	toListId: string
): boolean {
	if (fromListId === toListId) return false;
	return db.transaction((tx) => {
		const item = getItem(tx, fromListId, itemId);
		if (!item || item.checkedAt) return false;
		if (item.articleId) {
			rememberArticleList(tx, item.articleId, toListId);
			if (openItemForArticle(tx, toListId, item.articleId)) {
				tx.delete(shoppingItem).where(eq(shoppingItem.id, itemId)).run();
				return true;
			}
		}
		tx.update(shoppingItem)
			.set({ listId: toListId, position: nextPosition(tx, toListId) })
			.where(eq(shoppingItem.id, itemId))
			.run();
		return true;
	});
}

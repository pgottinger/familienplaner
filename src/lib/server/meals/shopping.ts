import { asc, eq, isNull } from 'drizzle-orm';
import { shoppingItem, shoppingList } from '../db/schema.ts';
import type { Db } from '../auth/db-type.ts';
import { addItem } from '../shopping/items.ts';
import { preferredLists } from '../shopping/articles.ts';
import { nameKey } from '../shopping/text.ts';
import { aggregateIngredients, ingredientKey, type ShoppingNeed } from '../../meals/ingredients.ts';
import { plannedIngredients } from './plan.ts';

export interface ShoppingNeedView extends ShoppingNeed {
	/** Steht schon offen auf einer Einkaufsliste (Name der Liste), sonst null. */
	onList: string | null;
	/** Der offene Eintrag dazu (zum Verschieben auf eine andere Liste), sonst null. */
	openItem: OpenItem | null;
	/**
	 * Vorgeschlagene Einkaufsliste: Stammgeschäft bzw. zuletzt benutzte Liste des
	 * Artikels, sonst die Liste des letzten Kaufs; null = noch unbekannt.
	 */
	listId: string | null;
}

export interface OpenItem {
	itemId: string;
	listId: string;
	listName: string;
}

/** Offene Listeneinträge: Schlüssel (Artikel-ID bzw. Name) → Eintrag (der erste gewinnt). */
function openItems(db: Db): Map<string, OpenItem> {
	const result = new Map<string, OpenItem>();
	for (const i of db
		.select({
			itemId: shoppingItem.id,
			articleId: shoppingItem.articleId,
			name: shoppingItem.name,
			listId: shoppingList.id,
			listName: shoppingList.name
		})
		.from(shoppingItem)
		.innerJoin(shoppingList, eq(shoppingList.id, shoppingItem.listId))
		.where(isNull(shoppingItem.checkedAt))
		.orderBy(asc(shoppingList.position), asc(shoppingItem.position))
		.all()) {
		const entry = { itemId: i.itemId, listId: i.listId, listName: i.listName };
		for (const key of [ingredientKey(i.articleId, i.name), `name:${nameKey(i.name)}`]) {
			if (!result.has(key)) result.set(key, entry);
		}
	}
	return result;
}

const onList = (item: OpenItem | null) => ({ onList: item?.listName ?? null, openItem: item });

/** Zusammengefasste Zutaten der geplanten Gerichte von `from` bis `to`. */
export function shoppingNeeds(db: Db, from: string, to: string): ShoppingNeedView[] {
	const open = openItems(db);
	const needs = aggregateIngredients(plannedIngredients(db, from, to));
	const lists = preferredLists(
		db,
		needs.map((n) => n.articleId).filter((id): id is string => !!id)
	);
	return needs.map((n) => ({
		...n,
		...onList(open.get(n.key) ?? open.get(`name:${nameKey(n.name)}`) ?? null),
		listId: (n.articleId && lists.get(n.articleId)) || null
	}));
}

export interface ListResult {
	listId: string;
	added: number;
	duplicates: number;
}

/**
 * Trägt die ausgewählten Zutaten auf ihre Einkauflisten ein (Herkunft
 * „essensplan“) – jede Zutat auf die ihr zugeordnete Liste. Steht ein Artikel
 * dort schon offen, wird er nicht doppelt eingetragen. Das Geschäft normaler
 * Artikel wird dabei gemerkt (über `addItem`). Ergebnis je Liste, in der
 * Reihenfolge des ersten Vorkommens.
 */
export function addNeedsToLists(
	db: Db,
	items: { need: ShoppingNeed; listId: string }[],
	personId: string | null
): ListResult[] {
	return db.transaction((tx) => {
		const results = new Map<string, ListResult>();
		for (const { need, listId } of items) {
			const r = results.get(listId) ?? { listId, added: 0, duplicates: 0 };
			results.set(listId, r);
			const { duplicate } = addItem(tx, {
				listId,
				name: need.name,
				quantity: need.quantity,
				personId,
				source: 'essensplan'
			});
			if (duplicate) r.duplicates++;
			else r.added++;
		}
		return [...results.values()];
	});
}

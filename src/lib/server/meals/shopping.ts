import { eq, isNull } from 'drizzle-orm';
import { shoppingItem, shoppingList } from '../db/schema.ts';
import type { Db } from '../auth/db-type.ts';
import { addItem } from '../shopping/items.ts';
import { nameKey } from '../shopping/text.ts';
import { aggregateIngredients, ingredientKey, type ShoppingNeed } from '../../meals/ingredients.ts';
import { plannedIngredients } from './plan.ts';

export interface ShoppingNeedView extends ShoppingNeed {
	/** Steht schon offen auf einer Einkaufsliste (Name der Liste), sonst null. */
	onList: string | null;
}

/** Offene Listeneinträge: Schlüssel (Artikel-ID bzw. Name) → Listenname. */
function openItems(db: Db): Map<string, string> {
	const result = new Map<string, string>();
	for (const i of db
		.select({ articleId: shoppingItem.articleId, name: shoppingItem.name, list: shoppingList.name })
		.from(shoppingItem)
		.innerJoin(shoppingList, eq(shoppingList.id, shoppingItem.listId))
		.where(isNull(shoppingItem.checkedAt))
		.all()) {
		result.set(ingredientKey(i.articleId, i.name), i.list);
		result.set(`name:${nameKey(i.name)}`, i.list);
	}
	return result;
}

/** Zusammengefasste Zutaten der geplanten Gerichte von `from` bis `to`. */
export function shoppingNeeds(db: Db, from: string, to: string): ShoppingNeedView[] {
	const open = openItems(db);
	return aggregateIngredients(plannedIngredients(db, from, to)).map((n) => ({
		...n,
		onList: open.get(n.key) ?? open.get(`name:${nameKey(n.name)}`) ?? null
	}));
}

/**
 * Trägt die ausgewählten Zutaten auf eine Einkaufsliste ein (Herkunft
 * „essensplan“). Steht ein Artikel dort schon offen, wird er nicht doppelt
 * eingetragen. Gibt die Anzahl neu eingetragener Artikel zurück.
 */
export function addNeedsToList(
	db: Db,
	listId: string,
	needs: ShoppingNeed[],
	personId: string | null
): { added: number; duplicates: number } {
	return db.transaction((tx) => {
		let added = 0;
		let duplicates = 0;
		for (const n of needs) {
			const { duplicate } = addItem(tx, {
				listId,
				name: n.name,
				quantity: n.quantity,
				personId,
				source: 'essensplan'
			});
			if (duplicate) duplicates++;
			else added++;
		}
		return { added, duplicates };
	});
}

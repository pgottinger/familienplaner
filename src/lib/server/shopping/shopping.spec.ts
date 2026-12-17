import { beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { article, person, purchase, shoppingItem } from '../db/schema.ts';
import { createTestDb } from '../auth/test-db.ts';
import type { Db } from '../auth/db-type.ts';
import {
	deleteArticle,
	findArticleByName,
	findOrCreateArticle,
	getArticle,
	dueLabel,
	listCatalog,
	listOtherRecurring,
	listSuggestions,
	saveRecurringArticle,
	suggestAfterDays,
	SUGGEST_LEAD_DAYS,
	updateArticle
} from './articles.ts';
import {
	addItem,
	addSuggestion,
	deleteItem,
	deleteItemWithUndo,
	finishShopping,
	listItems,
	moveItem,
	reorderItem,
	restoreItem,
	setChecked,
	updateItem
} from './items.ts';
import {
	createList,
	deleteList,
	ensureDefaultList,
	listLists,
	moveList,
	pickStartList,
	reorderLists
} from './lists.ts';

const DAY = 864e5;
const NOW = new Date('2026-12-10T10:00:00Z');
const daysAgo = (n: number) => new Date(NOW.getTime() - n * DAY);

let db: Db;
let listId: string;
let personId: string;

function add(name: string, quantity: string | null = null) {
	return addItem(db, { listId, name, quantity, personId }).item;
}
const names = () => listItems(db, listId).map((i) => i.name);
const openNames = () =>
	listItems(db, listId)
		.filter((i) => !i.checkedAt)
		.map((i) => i.name);

beforeEach(() => {
	db = createTestDb();
	personId = db
		.insert(person)
		.values({ name: 'Anna', kuerzel: 'A', farbe: '#2563eb', pinHash: 'x' })
		.returning()
		.get().id;
	listId = createList(db, 'Supermarkt').id;
});

describe('Artikelkatalog', () => {
	it('findet Artikel per nameKey unabhängig von Groß-/Kleinschreibung und Leerzeichen', () => {
		const a = findOrCreateArticle(db, '  Frische  Milch ');
		expect(a.name).toBe('Frische Milch');
		expect(findOrCreateArticle(db, 'frische milch').id).toBe(a.id);
		expect(findOrCreateArticle(db, 'FRISCHE MILCH').id).toBe(a.id);
		expect(db.select().from(article).all()).toHaveLength(1);
	});

	it('Eintrag übernimmt den Katalognamen und verknüpft den Artikel', () => {
		findOrCreateArticle(db, 'Milch');
		const item = add('milch ');
		expect(item.name).toBe('Milch');
		expect(item.articleId).toBe(findArticleByName(db, 'MILCH')!.id);
	});

	it('trennt Mengen bei der Schnelleingabe ab, außer der Text ist ein bekannter Artikel', () => {
		const milk = add('2 l Milch');
		expect([milk.name, milk.quantity]).toEqual(['Milch', '2 l']);
		findOrCreateArticle(db, '4 Jahreszeiten Pizza');
		const pizza = add('4 Jahreszeiten Pizza');
		expect([pizza.name, pizza.quantity]).toEqual(['4 Jahreszeiten Pizza', null]);
		// Mit ausdrücklicher Menge wird der Name nicht zerlegt.
		const eggs = add('10 Eier', '1 Pck.');
		expect([eggs.name, eggs.quantity]).toEqual(['10 Eier', '1 Pck.']);
	});

	it('trägt denselben offenen Artikel nicht doppelt ein', () => {
		const first = add('Butter');
		const again = addItem(db, { listId, name: 'butter', quantity: '2', personId });
		expect(again.duplicate).toBe(true);
		expect(again.item.id).toBe(first.id);
		expect(listItems(db, listId)).toHaveLength(1);
		expect(listItems(db, listId)[0].quantity).toBe('2');
	});

	it('Artikel löschen lässt Listeneinträge als Text stehen', () => {
		const item = add('Quark');
		deleteArticle(db, item.articleId!);
		const [left] = listItems(db, listId);
		expect(left.name).toBe('Quark');
		expect(left.articleId).toBeNull();
	});
});

describe('Reihenfolge', () => {
	it('hängt neue Einträge am Ende an', () => {
		add('Brot');
		add('Käse');
		add('Milch');
		expect(names()).toEqual(['Brot', 'Käse', 'Milch']);
	});

	it('verschiebt hoch und runter durch Tauschen', () => {
		const brot = add('Brot');
		add('Käse');
		const milch = add('Milch');
		expect(moveItem(db, listId, milch.id, 'up')).toBe(true);
		expect(names()).toEqual(['Brot', 'Milch', 'Käse']);
		expect(moveItem(db, listId, brot.id, 'down')).toBe(true);
		expect(names()).toEqual(['Milch', 'Brot', 'Käse']);
		// Ränder: nichts passiert.
		expect(moveItem(db, listId, milch.id, 'up')).toBe(false);
		expect(moveItem(db, listId, listItems(db, listId)[2].id, 'down')).toBe(false);
	});

	it('überspringt abgehakte Einträge beim Verschieben', () => {
		add('Brot');
		const kaese = add('Käse');
		const milch = add('Milch');
		setChecked(db, listId, kaese.id, true, personId, NOW);
		moveItem(db, listId, milch.id, 'up');
		expect(openNames()).toEqual(['Milch', 'Brot']);
	});

	it('setzt per Ziehen und Ablegen an jede Stelle (Mittelwert der Nachbarn)', () => {
		const a = add('A');
		const b = add('B');
		const c = add('C');
		const d = add('D');
		expect(reorderItem(db, listId, d.id, b.id)).toBe(true);
		expect(names()).toEqual(['A', 'D', 'B', 'C']);
		const dPos = listItems(db, listId)[1].position;
		expect(dPos).toBeGreaterThan(a.position);
		expect(dPos).toBeLessThan(b.position);
		expect(reorderItem(db, listId, a.id, null)).toBe(true);
		expect(names()).toEqual(['D', 'B', 'C', 'A']);
		expect(reorderItem(db, listId, c.id, d.id)).toBe(true);
		expect(names()).toEqual(['C', 'D', 'B', 'A']);
		// Steht schon dort / ungültig
		expect(reorderItem(db, listId, c.id, d.id)).toBe(true);
		expect(reorderItem(db, listId, c.id, c.id)).toBe(false);
		expect(reorderItem(db, listId, c.id, 'gibt-es-nicht')).toBe(false);
		expect(names()).toEqual(['C', 'D', 'B', 'A']);
	});

	it('Ziehen: nur offene Einträge, abgehakte zählen nicht als Nachbarn', () => {
		const a = add('A');
		const b = add('B');
		const c = add('C');
		setChecked(db, listId, b.id, true, personId, NOW);
		expect(reorderItem(db, listId, b.id, a.id)).toBe(false);
		expect(reorderItem(db, listId, a.id, b.id)).toBe(false);
		expect(reorderItem(db, listId, c.id, a.id)).toBe(true);
		expect(openNames()).toEqual(['C', 'A']);
	});

	it('Ziehen: kommt mit gleichen Positionen zurecht und nummeriert neu', () => {
		for (const n of ['A', 'B', 'C']) {
			db.insert(shoppingItem).values({ listId, name: n, position: 0 }).run();
		}
		const [x, y, z] = listItems(db, listId);
		expect(reorderItem(db, listId, z.id, y.id)).toBe(true);
		expect(names()).toEqual([x.name, z.name, y.name]);
		expect(listItems(db, listId).map((i) => i.position)).toEqual([1, 2, 3]);
	});

	it('Löschen lässt sich an derselben Stelle rückgängig machen', () => {
		add('A');
		const b = add('B', '2 l');
		add('C');
		const deleted = deleteItemWithUndo(db, listId, b.id)!;
		expect(deleted).toEqual({ name: 'B', quantity: '2 l', beforeId: listItems(db, listId)[1].id });
		expect(names()).toEqual(['A', 'C']);
		restoreItem(db, listId, deleted, personId);
		expect(listItems(db, listId).map((i) => [i.name, i.quantity])).toEqual([
			['A', null],
			['B', '2 l'],
			['C', null]
		]);
		// Letzter Eintrag: wieder ans Ende; schon wieder vorhanden: nichts doppelt.
		const c = listItems(db, listId)[2];
		const last = deleteItemWithUndo(db, listId, c.id)!;
		expect(last.beforeId).toBeNull();
		add('C');
		restoreItem(db, listId, last, personId);
		expect(names()).toEqual(['A', 'B', 'C']);
		expect(deleteItemWithUndo(db, listId, 'gibt-es-nicht')).toBeUndefined();
	});

	it('kommt mit gleichen Positionen (Altdaten) zurecht', () => {
		for (const n of ['A', 'B', 'C']) {
			db.insert(shoppingItem).values({ listId, name: n, position: 0 }).run();
		}
		// Bei gleicher Position entscheidet die (zufällige) ID über die Ausgangsreihenfolge.
		const [x, y, z] = names();
		const second = listItems(db, listId)[1];
		expect(moveItem(db, listId, second.id, 'up')).toBe(true);
		expect(names()).toEqual([y, x, z]);
		expect(moveItem(db, listId, second.id, 'down')).toBe(true);
		expect(names()).toEqual([x, y, z]);
	});

	it('zurückgenommene Einträge kehren an ihren Platz zurück', () => {
		add('Brot');
		const kaese = add('Käse');
		add('Milch');
		setChecked(db, listId, kaese.id, true, personId, NOW);
		expect(openNames()).toEqual(['Brot', 'Milch']);
		setChecked(db, listId, kaese.id, false, personId, NOW);
		expect(openNames()).toEqual(['Brot', 'Käse', 'Milch']);
	});
});

describe('Abhaken und lastBoughtAt', () => {
	it('Abhaken zählt sofort als Kauf, Zurücknehmen stellt den alten Stand exakt her', () => {
		const item = add('Milch');
		const articleId = item.articleId!;
		db.update(article)
			.set({ lastBoughtAt: daysAgo(5) })
			.where(eq(article.id, articleId))
			.run();

		setChecked(db, listId, item.id, true, personId, NOW);
		const checked = listCatalog(db, NOW).find((a) => a.id === articleId)!;
		expect(checked.lastBoughtAt).toEqual(NOW);
		expect(checked.daysSince).toBe(0);

		setChecked(db, listId, item.id, false, personId, NOW);
		const back = listCatalog(db, NOW).find((a) => a.id === articleId)!;
		expect(back.lastBoughtAt).toEqual(daysAgo(5));
		expect(getArticle(db, articleId)!.lastBoughtAt).toEqual(daysAgo(5));
	});

	it('Abhaken ist idempotent und merkt sich, wer abgehakt hat', () => {
		const item = add('Milch');
		setChecked(db, listId, item.id, true, personId, daysAgo(1));
		setChecked(db, listId, item.id, true, null, NOW);
		const [row] = listItems(db, listId);
		expect(row.checkedAt).toEqual(daysAgo(1));
		expect(row.checkedBy).toBe(personId);
	});

	it('Einkauf abschließen speichert lastBoughtAt und entfernt nur abgehakte Einträge', () => {
		const milch = add('Milch');
		const brot = add('Brot');
		add('Käse');
		setChecked(db, listId, milch.id, true, personId, NOW);
		setChecked(db, listId, brot.id, true, personId, daysAgo(1));

		expect(finishShopping(db, listId)).toBe(2);
		expect(names()).toEqual(['Käse']);
		expect(getArticle(db, milch.articleId!)!.lastBoughtAt).toEqual(NOW);
		expect(getArticle(db, brot.articleId!)!.lastBoughtAt).toEqual(daysAgo(1));
		expect(finishShopping(db, listId)).toBe(0);
	});

	it('ein älterer Kauf überschreibt keinen neueren', () => {
		const item = add('Milch');
		db.update(article).set({ lastBoughtAt: NOW }).where(eq(article.id, item.articleId!)).run();
		setChecked(db, listId, item.id, true, personId, daysAgo(3));
		finishShopping(db, listId);
		expect(getArticle(db, item.articleId!)!.lastBoughtAt).toEqual(NOW);
	});

	it('abgehakten Eintrag löschen zählt als Kauf, offenen nicht', () => {
		const milch = add('Milch');
		const brot = add('Brot');
		setChecked(db, listId, milch.id, true, personId, NOW);
		deleteItem(db, listId, milch.id);
		deleteItem(db, listId, brot.id);
		expect(getArticle(db, milch.articleId!)!.lastBoughtAt).toEqual(NOW);
		expect(getArticle(db, brot.articleId!)!.lastBoughtAt).toBeNull();
	});

	it('Liste löschen übernimmt abgehakte Einträge als Kauf', () => {
		const milch = add('Milch');
		setChecked(db, listId, milch.id, true, personId, NOW);
		deleteList(db, listId);
		expect(getArticle(db, milch.articleId!)!.lastBoughtAt).toEqual(NOW);
	});

	it('Einträge anderer Listen sind geschützt', () => {
		const other = createList(db, 'Drogerie').id;
		const item = add('Milch');
		expect(setChecked(db, other, item.id, true, personId, NOW)).toBe(false);
		expect(moveItem(db, other, item.id, 'up')).toBe(false);
		expect(deleteItem(db, other, item.id)).toBe(false);
		expect(updateItem(db, other, item.id, { name: 'X', quantity: null })).toBe(false);
		expect(listItems(db, listId)[0].checkedAt).toBeNull();
	});
});

describe('Vorschläge aus Stammartikeln', () => {
	function recurring(
		name: string,
		intervalDays: number,
		lastBought: Date | null,
		shop: string | null = null
	) {
		const a = saveRecurringArticle(db, {
			name,
			intervalDays,
			defaultQuantity: '1 l',
			listId: shop
		});
		db.update(article).set({ lastBoughtAt: lastBought }).where(eq(article.id, a.id)).run();
		return a;
	}
	const suggested = (list = listId) => listSuggestions(db, list, NOW).map((a) => a.name);

	it('Vorlauf: max(Intervall − 3, Intervall/2 aufgerundet) Tage nach dem Kauf', () => {
		expect(SUGGEST_LEAD_DAYS).toBe(3);
		expect([1, 2, 7, 14, 30].map(suggestAfterDays)).toEqual([1, 1, 4, 11, 27]);
	});

	it('schlägt bald fällige, überfällige und nie gekaufte Stammartikel vor, dringendste zuerst', () => {
		recurring('Milch', 7, daysAgo(4)); // ab Tag 4 vorgeschlagen, fällig in 3 Tagen
		recurring('Brot', 7, daysAgo(3)); // noch nicht
		recurring('Joghurt', 7, daysAgo(10)); // seit 3 Tagen fällig
		recurring('Quark', 7, daysAgo(7)); // heute fällig
		recurring('Kaffee', 30, null); // nie gekauft
		findOrCreateArticle(db, 'Kekse'); // kein Stammartikel
		expect(suggested()).toEqual(['Kaffee', 'Joghurt', 'Quark', 'Milch']);
		expect(listSuggestions(db, listId, NOW).map((a) => a.status)).toEqual([
			'noch nie gekauft',
			'fällig seit 3 Tagen',
			'heute fällig',
			'fällig in 3 Tagen'
		]);
	});

	it('Hinweistexte zur Fälligkeit', () => {
		expect([2, 1, 0, -1, -3, null].map(dueLabel)).toEqual([
			'fällig in 2 Tagen',
			'fällig morgen',
			'heute fällig',
			'fällig seit gestern',
			'fällig seit 3 Tagen',
			'noch nie gekauft'
		]);
	});

	it('„Weitere Stammartikel“: noch nicht vorgeschlagene dieser Liste, nicht offen', () => {
		const dm = createList(db, 'dm').id;
		recurring('Brot', 7, daysAgo(2)); // fällig in 5 Tagen
		recurring('Butter', 14, daysAgo(1)); // fällig in 13 Tagen
		recurring('Milch', 7, daysAgo(5)); // wird vorgeschlagen
		recurring('Duschgel', 30, daysAgo(1), dm); // anderes Geschäft
		const kaese = recurring('Käse', 14, daysAgo(1));
		addSuggestion(db, listId, kaese.id, personId); // steht schon auf der Liste
		const others = listOtherRecurring(db, listId, NOW);
		expect(others.map((a) => [a.name, a.status])).toEqual([
			['Brot', 'fällig in 5 Tagen'],
			['Butter', 'fällig in 13 Tagen']
		]);
		expect(suggested()).toEqual(['Milch']);
		expect(listOtherRecurring(db, dm, NOW).map((a) => a.name)).toEqual([
			'Brot',
			'Butter',
			'Duschgel'
		]);
	});

	it('rechnet in Kalendertagen: gestern Abend gekauft, Intervall 1 = heute fällig', () => {
		recurring('Brötchen', 1, new Date('2026-12-09T21:00:00Z'));
		expect(
			listSuggestions(db, listId, new Date('2026-12-09T23:30:00Z')).map((a) => a.name)
		).toEqual(['Brötchen']);
		expect(listSuggestions(db, listId, new Date('2026-12-09T22:30:00Z'))).toEqual([]);
	});

	it('blendet Artikel aus, die offen auf irgendeiner Liste stehen oder im Wagen liegen', () => {
		const milch = recurring('Milch', 7, null);
		const kaffee = recurring('Kaffee', 7, null);
		const other = createList(db, 'Drogerie').id;
		addSuggestion(db, other, milch.id, personId);
		expect(suggested()).toEqual(['Kaffee']);

		const item = addSuggestion(db, listId, kaffee.id, personId)!;
		expect(item.source).toBe('stammartikel');
		expect(item.quantity).toBe('1 l');
		setChecked(db, listId, item.id, true, personId, NOW);
		expect(suggested()).toEqual([]);
		// Zurückgenommen und wieder abgehakt bleibt der Vorschlag weg; nach Abschluss auch.
		finishShopping(db, listId);
		expect(suggested()).toEqual([]);
		expect(
			listSuggestions(db, listId, new Date(NOW.getTime() + 7 * DAY)).map((a) => a.name)
		).toEqual(['Kaffee']);
	});

	it('übernimmt einen Vorschlag nur einmal', () => {
		const milch = recurring('Milch', 7, null);
		const a = addSuggestion(db, listId, milch.id, personId)!;
		const b = addSuggestion(db, listId, milch.id, personId)!;
		expect(a.id).toBe(b.id);
		expect(listItems(db, listId)).toHaveLength(1);
	});

	it('übernimmt einen Vorschlag am Familiengerät ohne Person – die Geräte-ID ist keine Person', () => {
		const milch = recurring('Milch', 7, null);
		// Regression: Die Route gab die Platzhalter-ID des Geräts weiter → Fremdschlüsselfehler (500).
		expect(() => addSuggestion(db, listId, milch.id, crypto.randomUUID())).toThrow(/FOREIGN KEY/);
		const item = addSuggestion(db, listId, milch.id, null)!;
		expect(item.addedBy).toBeNull();
	});

	it('macht einen vorhandenen Katalogartikel zum Stammartikel', () => {
		const plain = findOrCreateArticle(db, 'Haferflocken');
		const saved = saveRecurringArticle(db, {
			name: 'haferflocken',
			intervalDays: 14,
			defaultQuantity: null,
			listId: null
		});
		expect(saved.id).toBe(plain.id);
		expect(saved).toMatchObject({ recurring: true, intervalDays: 14, name: 'Haferflocken' });
	});
});

describe('Stammgeschäft', () => {
	const shopOf = (articleId: string) => getArticle(db, articleId)!.listId;

	it('bleibt bei Stammartikeln beim Eintragen und Übernehmen eines Vorschlags erhalten', () => {
		const dm = createList(db, 'dm').id;
		const duschgel = saveRecurringArticle(db, {
			name: 'Duschgel',
			intervalDays: 30,
			defaultQuantity: null,
			listId: dm
		});
		const batterien = saveRecurringArticle(db, {
			name: 'Batterien',
			intervalDays: 90,
			defaultQuantity: null,
			listId: null
		});
		addItem(db, { listId, name: 'duschgel', quantity: null, personId });
		addSuggestion(db, listId, batterien.id, personId);
		expect(shopOf(duschgel.id)).toBe(dm);
		expect(shopOf(batterien.id)).toBeNull();
	});

	it('merkt sich bei normalen Artikeln die zuletzt benutzte Liste', () => {
		const rewe = createList(db, 'Rewe').id;
		const item = add('Shampo');
		expect(shopOf(item.articleId!)).toBe(listId);
		updateItem(db, listId, item.id, { name: 'Shampoo', quantity: null });
		expect(shopOf(findArticleByName(db, 'Shampoo')!.id)).toBe(listId);
		addItem(db, { listId: rewe, name: 'Shampoo', quantity: null, personId });
		expect(shopOf(findArticleByName(db, 'Shampoo')!.id)).toBe(rewe);
	});

	it('wird beim Anlegen/Umwandeln eines Stammartikels und beim Bearbeiten gesetzt', () => {
		const dm = createList(db, 'dm').id;
		const plain = add('Zahnpasta');
		const saved = saveRecurringArticle(db, {
			name: 'Zahnpasta',
			intervalDays: 30,
			defaultQuantity: null,
			listId: dm
		});
		expect(saved.id).toBe(plain.articleId);
		expect(shopOf(saved.id)).toBe(dm);
		updateArticle(db, saved.id, {
			name: 'Zahnpasta',
			defaultQuantity: null,
			recurring: true,
			intervalDays: 30,
			listId: null
		});
		expect(shopOf(saved.id)).toBeNull();
	});

	it('Vorschläge erscheinen nur auf dem Stammgeschäft oder überall bei „alle Listen“', () => {
		const dm = createList(db, 'dm').id;
		saveRecurringArticle(db, { name: 'Milch', intervalDays: 7, defaultQuantity: null, listId });
		saveRecurringArticle(db, {
			name: 'Duschgel',
			intervalDays: 7,
			defaultQuantity: null,
			listId: dm
		});
		saveRecurringArticle(db, {
			name: 'Batterien',
			intervalDays: 7,
			defaultQuantity: null,
			listId: null
		});
		const names = (l: string) => listSuggestions(db, l, NOW).map((a) => a.name);
		expect(names(listId)).toEqual(['Batterien', 'Milch']);
		expect(names(dm)).toEqual(['Batterien', 'Duschgel']);
	});

	it('Liste löschen setzt das Stammgeschäft auf „alle Listen“', () => {
		const dm = createList(db, 'dm').id;
		const a = saveRecurringArticle(db, {
			name: 'Duschgel',
			intervalDays: 7,
			defaultQuantity: null,
			listId: dm
		});
		expect(listSuggestions(db, listId, NOW)).toEqual([]);
		deleteList(db, dm);
		expect(shopOf(a.id)).toBeNull();
		expect(listSuggestions(db, listId, NOW).map((x) => x.name)).toEqual(['Duschgel']);
	});
});

describe('Listen', () => {
	it('legt beim ersten Aufruf „Einkaufsliste“ an, sonst nicht', () => {
		const fresh = createTestDb();
		const first = ensureDefaultList(fresh);
		expect(first.created).toBe(true);
		expect(first.lists.map((l) => l.name)).toEqual(['Einkaufsliste']);
		expect(ensureDefaultList(fresh).created).toBe(false);
		expect(listLists(fresh)).toHaveLength(1);
	});

	it('sortiert Listen per Hoch/Runter', () => {
		const dm = createList(db, 'dm').id;
		const markt = createList(db, 'Wochenmarkt').id;
		expect(moveList(db, markt, 'up')).toBe(true);
		expect(listLists(db).map((l) => l.name)).toEqual(['Supermarkt', 'Wochenmarkt', 'dm']);
		expect(moveList(db, listId, 'up')).toBe(false);
		expect(moveList(db, dm, 'down')).toBe(false);
		expect(moveList(db, listId, 'down')).toBe(true);
		expect(listLists(db).map((l) => l.name)).toEqual(['Wochenmarkt', 'Supermarkt', 'dm']);
	});

	it('sortiert Listen nach Ziehen und Ablegen', () => {
		const dm = createList(db, 'dm').id;
		const markt = createList(db, 'Wochenmarkt').id;
		const names = () => listLists(db).map((l) => l.name);
		expect(reorderLists(db, [markt, listId, dm])).toBe(true);
		expect(names()).toEqual(['Wochenmarkt', 'Supermarkt', 'dm']);
		expect(reorderLists(db, [markt, listId, dm])).toBe(false);
		expect(reorderLists(db, [dm, 'weg'])).toBe(true);
		expect(names()).toEqual(['dm', 'Wochenmarkt', 'Supermarkt']);
	});

	it('Startliste: zuletzt benutzte, wenn es sie noch gibt, sonst die erste', () => {
		const lists = [{ id: 'a' }, { id: 'b' }];
		expect(pickStartList(lists, 'b')).toBe('b');
		expect(pickStartList(lists, 'weg')).toBe('a');
		expect(pickStartList(lists, undefined)).toBe('a');
		expect(pickStartList([], 'b')).toBeUndefined();
	});

	it('zählt offene Einträge je Liste und sortiert nach Position', () => {
		createList(db, 'Drogerie');
		const item = add('Milch');
		add('Brot');
		setChecked(db, listId, item.id, true, personId, NOW);
		expect(listLists(db)).toEqual([
			{ id: listId, name: 'Supermarkt', openCount: 1 },
			expect.objectContaining({ name: 'Drogerie', openCount: 0 })
		]);
	});
});

describe('Kaufhistorie', () => {
	const history = () => db.select().from(purchase).all();

	it('„Einkauf abschließen“ schreibt eine Zeile pro abgehaktem Eintrag', () => {
		const milch = add('Milch', '1 l');
		add('Käse');
		setChecked(db, listId, milch.id, true, personId, daysAgo(1));
		finishShopping(db, listId);

		const rows = history();
		expect(rows).toHaveLength(1);
		expect(rows[0]).toMatchObject({
			articleId: milch.articleId,
			name: 'Milch',
			quantity: '1 l',
			listId,
			listName: 'Supermarkt',
			personId,
			boughtAt: daysAgo(1),
			source: 'manuell'
		});
	});

	it('Abhaken und Zurücknehmen allein schreiben nichts', () => {
		const item = add('Milch');
		setChecked(db, listId, item.id, true, personId, NOW);
		setChecked(db, listId, item.id, false, personId, NOW);
		expect(history()).toHaveLength(0);
	});

	it('Löschen: abgehakter Eintrag zählt als Kauf, offener nicht', () => {
		const milch = add('Milch');
		const brot = add('Brot');
		setChecked(db, listId, milch.id, true, personId, NOW);
		deleteItem(db, listId, milch.id);
		deleteItem(db, listId, brot.id);
		expect(history().map((r) => r.name)).toEqual(['Milch']);
	});

	it('Liste löschen: Käufe bleiben mit Listennamen erhalten, Verweis wird null', () => {
		const milch = add('Milch');
		setChecked(db, listId, milch.id, true, personId, NOW);
		deleteList(db, listId);
		const [row] = history();
		expect(row.listId).toBeNull();
		expect(row.listName).toBe('Supermarkt');
	});

	it('Artikel löschen lässt die Historie lesbar', () => {
		const milch = add('Milch');
		setChecked(db, listId, milch.id, true, personId, NOW);
		finishShopping(db, listId);
		deleteArticle(db, milch.articleId!);
		const [row] = history();
		expect(row.articleId).toBeNull();
		expect(row.name).toBe('Milch');
	});

	it('mehrere Käufe desselben Artikels ergeben mehrere Zeilen', () => {
		for (const ago of [14, 7, 0]) {
			const item = add('Milch');
			setChecked(db, listId, item.id, true, personId, daysAgo(ago));
			finishShopping(db, listId);
		}
		expect(history().map((r) => r.boughtAt)).toEqual([daysAgo(14), daysAgo(7), daysAgo(0)]);
	});
});

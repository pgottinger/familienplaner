import { beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { person, shoppingItem, shoppingSyncOp } from '../db/schema.ts';
import { createTestDb } from '../auth/test-db.ts';
import type { Db } from '../auth/db-type.ts';
import type { SyncOp } from '../../shopping/ops.ts';
import { getArticle, listCatalog, saveRecurringArticle } from './articles.ts';
import { addItem, deleteItem, finishShopping, getItem, listItems } from './items.ts';
import { createList, deleteList } from './lists.ts';
import { applySyncOps, parseSyncOp, pruneSyncOps } from './sync.ts';

const NOW = new Date('2026-12-10T10:00:00Z');
const MIN = 60_000;
const at = (minutesBeforeNow: number) => NOW.getTime() - minutesBeforeNow * MIN;

let db: Db;
let listId: string;
let anna: string;
let ben: string;

function newPerson(name: string, kuerzel: string) {
	return db
		.insert(person)
		.values({ name, kuerzel, farbe: '#2563eb', pinHash: 'x' })
		.returning()
		.get().id;
}

const uuid = () => crypto.randomUUID();
const add = (name: string, extra: Partial<SyncOp> = {}): SyncOp =>
	({
		id: uuid(),
		type: 'add',
		listId,
		itemId: uuid(),
		name,
		quantity: null,
		at: at(5),
		...extra
	}) as SyncOp;
const check = (itemId: string, checked: boolean, minutesAgo: number): SyncOp => ({
	id: uuid(),
	type: 'check',
	listId,
	itemId,
	checked,
	at: at(minutesAgo)
});
const sync = (personId: string, ops: unknown[], now = NOW) => applySyncOps(db, personId, ops, now);
const statuses = (r: ReturnType<typeof sync>) => r.results.map((x) => x.status);

beforeEach(() => {
	db = createTestDb();
	anna = newPerson('Anna', 'A');
	ben = newPerson('Ben', 'B');
	listId = createList(db, 'Rewe').id;
});

describe('Abgleich: Grundlagen', () => {
	it('übernimmt Hinzufügen und Abhaken in Reihenfolge, auch auf eben hinzugefügte Einträge', () => {
		const milk = add('Milch', { quantity: '2 l' });
		const bread = add('Brot');
		const r = sync(anna, [milk, bread, check((bread as { itemId: string }).itemId, true, 3)]);
		expect(statuses(r)).toEqual(['ok', 'ok', 'ok']);
		expect([...r.listIds]).toEqual([listId]);
		const items = listItems(db, listId);
		expect(items.map((i) => [i.id, i.name, i.quantity, !!i.checkedAt])).toEqual([
			[(milk as { itemId: string }).itemId, 'Milch', '2 l', false],
			[(bread as { itemId: string }).itemId, 'Brot', null, true]
		]);
		expect(items[1].checkedBy).toBe(anna);
		expect(items[0].addedBy).toBe(anna);
	});

	it('ist idempotent: doppelt gesendeter Stapel ändert nichts und liefert dieselben Ergebnisse', () => {
		const op = add('Milch');
		const first = sync(anna, [op]);
		const again = sync(anna, [op]);
		expect(again.results).toEqual(first.results);
		expect(again.listIds.size).toBe(0);
		expect(listItems(db, listId)).toHaveLength(1);
	});

	it('doppeltes Zurücknehmen überschreibt kein späteres Abhaken', () => {
		const item = addItem(db, { listId, name: 'Milch', quantity: null, personId: anna }).item;
		const check1 = check(item.id, true, 30);
		const uncheck = check(item.id, false, 20);
		sync(anna, [check1, uncheck]);
		// Ben hakt danach (10 min vor jetzt) wieder ab, dann kommt Annas Stapel erneut.
		sync(ben, [check(item.id, true, 10)]);
		sync(anna, [check1, uncheck]);
		expect(getItem(db, listId, item.id)!.checkedAt).toEqual(new Date(at(10)));
	});

	it('meldet ungültige Operationen einzeln und verarbeitet den Rest', () => {
		const r = sync(anna, [
			{ id: uuid(), type: 'add', listId, itemId: uuid(), name: '', quantity: null, at: at(1) },
			{
				id: uuid(),
				type: 'add',
				listId,
				itemId: uuid(),
				name: 'x',
				quantity: 'y'.repeat(31),
				at: at(1)
			},
			{ id: uuid(), type: 'unbekannt', listId, itemId: uuid(), at: at(1) },
			{ id: 'keine-uuid', type: 'add' },
			add('Käse')
		]);
		expect(statuses(r)).toEqual(['invalid', 'invalid', 'invalid', 'ok']);
	});

	it('parseSyncOp prüft Felder', () => {
		expect(parseSyncOp(null)).toBeNull();
		expect(parseSyncOp({ id: 'x' })).toBeNull();
		const id = uuid();
		expect(
			parseSyncOp({ id, type: 'check', listId, itemId: uuid(), checked: 'ja', at: 1 })
		).toEqual({ id, invalid: true });
		expect(parseSyncOp({ ...add('  Milch   frisch '), id })).toMatchObject({
			name: 'Milch frisch'
		});
	});
});

describe('Abgleich: Konflikte', () => {
	it('zwei Geräte haken denselben Artikel ab: bleibt abgehakt, frühester Zeitpunkt, erste Person', () => {
		const item = addItem(db, { listId, name: 'Milch', quantity: null, personId: anna }).item;
		sync(anna, [check(item.id, true, 5)]); // Anna synct zuerst, hat aber später abgehakt
		sync(ben, [check(item.id, true, 12)]);
		const row = getItem(db, listId, item.id)!;
		expect(row.checkedAt).toEqual(new Date(at(12)));
		expect(row.checkedBy).toBe(ben);
		// Ein noch späterer Haken ändert nichts mehr.
		sync(anna, [check(item.id, true, 1)]);
		expect(getItem(db, listId, item.id)!.checkedBy).toBe(ben);
	});

	it('Zurücknehmen eines Hakens, der erst danach gesetzt wurde, ist überholt', () => {
		const item = addItem(db, { listId, name: 'Milch', quantity: null, personId: anna }).item;
		sync(ben, [check(item.id, true, 5)]);
		const r = sync(anna, [check(item.id, false, 10)]);
		expect(statuses(r)).toEqual(['stale']);
		expect(getItem(db, listId, item.id)!.checkedAt).not.toBeNull();
		// Späteres Zurücknehmen gilt.
		expect(statuses(sync(anna, [check(item.id, false, 2)]))).toEqual(['ok']);
		expect(getItem(db, listId, item.id)!.checkedAt).toBeNull();
	});

	it('Offline-Abhakzeit ist die Kaufzeit; Zeit aus der Zukunft wird auf jetzt begrenzt', () => {
		const milk = addItem(db, { listId, name: 'Milch', quantity: null, personId: anna }).item;
		const bread = addItem(db, { listId, name: 'Brot', quantity: null, personId: anna }).item;
		sync(anna, [
			check(milk.id, true, 45),
			{ ...check(bread.id, true, 0), at: NOW.getTime() + 3 * 3600_000 }
		]);
		expect(getItem(db, listId, bread.id)!.checkedAt).toEqual(NOW);
		const catalog = listCatalog(db, NOW);
		expect(catalog.find((a) => a.name === 'Milch')!.lastBoughtAt).toEqual(new Date(at(45)));
		finishShopping(db, listId);
		expect(getArticle(db, milk.articleId!)!.lastBoughtAt).toEqual(new Date(at(45)));
		expect(getArticle(db, bread.articleId!)!.lastBoughtAt).toEqual(NOW);
	});

	it('beide fügen offline „Milch“ hinzu: ein Eintrag; Abhaken über die zweite Geräte-ID trifft ihn', () => {
		const a = add('Milch');
		const b = add('milch');
		const bItemId = (b as { itemId: string }).itemId;
		expect(statuses(sync(anna, [a]))).toEqual(['ok']);
		const r = sync(ben, [b]);
		expect(statuses(r)).toEqual(['duplicate']);
		expect(r.results[0].itemId).toBe((a as { itemId: string }).itemId);
		// Ben hakt seinen (lokalen) Eintrag in einem späteren Stapel ab.
		expect(statuses(sync(ben, [check(bItemId, true, 1)]))).toEqual(['ok']);
		const items = listItems(db, listId);
		expect(items).toHaveLength(1);
		expect(items[0].checkedBy).toBe(ben);
	});

	it('Operation auf gelöschten Eintrag bzw. gelöschte Liste wird verworfen, Rest läuft weiter', () => {
		const item = addItem(db, { listId, name: 'Milch', quantity: null, personId: anna }).item;
		const other = createList(db, 'dm').id;
		deleteItem(db, listId, item.id);
		deleteList(db, other);
		const r = sync(anna, [
			check(item.id, true, 3),
			{ ...add('Duschgel'), listId: other },
			add('Brot')
		]);
		expect(statuses(r)).toEqual(['gone', 'list_gone', 'ok']);
		expect([...r.listIds]).toEqual([listId]);
		expect(listItems(db, listId).map((i) => i.name)).toEqual(['Brot']);
	});

	it('Vorschlag offline übernehmen; gelöschter Artikel = gone', () => {
		const art = saveRecurringArticle(db, {
			name: 'Kaffee',
			intervalDays: 14,
			defaultQuantity: '1 Pck.',
			listId: null
		});
		const op: SyncOp = {
			id: uuid(),
			type: 'suggest',
			listId,
			itemId: uuid(),
			articleId: art.id,
			name: 'Kaffee',
			quantity: '1 Pck.',
			at: at(2)
		};
		expect(statuses(sync(anna, [op]))).toEqual(['ok']);
		const [row] = listItems(db, listId);
		expect([row.id, row.source, row.quantity]).toEqual([op.itemId, 'stammartikel', '1 Pck.']);
		expect(statuses(sync(anna, [{ ...op, id: uuid(), itemId: uuid() }]))).toEqual(['duplicate']);
		expect(
			statuses(sync(anna, [{ ...op, id: uuid(), itemId: uuid(), articleId: uuid() }]))
		).toEqual(['gone']);
	});
});

describe('Op-Protokoll', () => {
	it('räumt alte Einträge auf', () => {
		sync(anna, [add('Milch')], new Date(NOW.getTime() - 61 * 864e5));
		sync(anna, [add('Brot')]);
		pruneSyncOps(db, NOW);
		expect(db.select().from(shoppingSyncOp).all()).toHaveLength(1);
		expect(db.select().from(shoppingItem).where(eq(shoppingItem.name, 'Milch')).all()).toHaveLength(
			1
		);
	});
});

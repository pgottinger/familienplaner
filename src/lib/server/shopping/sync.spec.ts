import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { activity, person, purchase, shoppingItem, shoppingSyncOp } from '../db/schema.ts';
import { createTestDb } from '../auth/test-db.ts';
import type { Db } from '../auth/db-type.ts';
import type { SyncOp } from '../../shopping/ops.ts';
import { getArticle, listCatalog, saveRecurringArticle } from './articles.ts';
import { addItem, deleteItem, finishShopping, getItem, listItems } from './items.ts';
import { createList, deleteList } from './lists.ts';
import { applySyncOps, needsLegacyRetry, parseSyncOp, pruneSyncOps } from './sync.ts';
import { MAX_BACKDATE_DAYS } from '../../score/undo.ts';

const NOW = new Date('2026-12-10T10:00:00Z');
const MIN = 60_000;
const at = (minutesBeforeNow: number) => NOW.getTime() - minutesBeforeNow * MIN;
const DAY = 24 * 60 * MIN;
/** Frühester Zeitpunkt, den der Abgleich übernimmt (TM-06). */
const EARLIEST = new Date(NOW.getTime() - MAX_BACKDATE_DAYS * DAY);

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

	it('Abhakzeit älter als 14 Tage wird auf die Grenze gesetzt, nicht verworfen (TM-06)', () => {
		const milk = addItem(db, { listId, name: 'Milch', quantity: null, personId: anna }).item;
		const r = sync(anna, [check(milk.id, true, 30 * 24 * 60)]);
		expect(statuses(r)).toEqual(['ok']);
		expect(getItem(db, listId, milk.id)!.checkedAt).toEqual(EARLIEST);
	});

	it('altes Zurücknehmen vor einem späteren Haken bleibt überholt, auch jenseits der Grenze', () => {
		const milk = addItem(db, { listId, name: 'Milch', quantity: null, personId: anna }).item;
		sync(ben, [check(milk.id, true, 20 * 24 * 60)]); // gespeichert: Grenze (vor 14 Tagen)
		const r = sync(anna, [check(milk.id, false, 30 * 24 * 60)]);
		expect(statuses(r)).toEqual(['stale']);
		expect(getItem(db, listId, milk.id)!.checkedAt).toEqual(EARLIEST);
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

describe('Abgleich: unerwartete Serverfehler (Issue #105)', () => {
	/** Lässt Schreibzugriffe auf Einträge mit diesem Namen scheitern (wie ein Programmfehler). */
	function failWrites(name: string) {
		db.run(
			sql.raw(`CREATE TRIGGER fail_insert BEFORE INSERT ON shopping_item WHEN NEW.name = '${name}'
				BEGIN SELECT RAISE(ABORT, 'kaputt'); END`)
		);
		db.run(
			sql.raw(`CREATE TRIGGER fail_update BEFORE UPDATE ON shopping_item WHEN NEW.name = '${name}'
				BEGIN SELECT RAISE(ABORT, 'kaputt'); END`)
		);
	}
	function repair() {
		db.run(sql`DROP TRIGGER fail_insert`);
		db.run(sql`DROP TRIGGER fail_update`);
	}
	const logged = vi.spyOn(console, 'error');
	beforeEach(() => logged.mockImplementation(() => {}));
	afterEach(() => logged.mockReset());
	const stored = (opId: string) =>
		db.select().from(shoppingSyncOp).where(eq(shoppingSyncOp.id, opId)).get();

	it('Fehler in einer Operation: error statt invalid, nichts gespeichert, Rest läuft weiter', () => {
		failWrites('Gift');
		const milk = add('Milch');
		const poison = add('Gift');
		const bread = add('Brot');
		const r = sync(anna, [milk, poison, bread]);
		expect(statuses(r)).toEqual(['ok', 'error', 'ok']);
		expect(listItems(db, listId).map((i) => i.name)).toEqual(['Milch', 'Brot']);
		expect(stored(poison.id)).toBeUndefined();
		expect(logged).toHaveBeenCalledOnce();
		expect(String(logged.mock.calls[0][0])).toContain(`[einkauf] Abgleich: Operation ${poison.id}`);

		// Erneut gesendet, nachdem der Fehler behoben ist: wird übernommen.
		repair();
		const again = sync(anna, [milk, poison, bread]);
		expect(statuses(again)).toEqual(['ok', 'ok', 'ok']);
		expect(listItems(db, listId).map((i) => i.name)).toEqual(['Milch', 'Brot', 'Gift']);
		expect(stored(poison.id)?.status).toBe('ok');
	});

	it('spätere Operationen auf denselben Eintrag warten (blocked), damit die Reihenfolge stimmt', () => {
		const milk = addItem(db, { listId, name: 'Milch', quantity: null, personId: anna }).item;
		const bread = addItem(db, { listId, name: 'Brot', quantity: null, personId: anna }).item;
		const cheese = addItem(db, { listId, name: 'Käse', quantity: null, personId: anna }).item;
		failWrites('Milch');
		const batch: SyncOp[] = [
			check(milk.id, true, 20),
			check(milk.id, false, 19),
			check(milk.id, true, 18),
			{
				id: uuid(),
				type: 'finish',
				listId,
				itemIds: [milk.id, bread.id],
				amountCents: 500,
				personId: null,
				at: at(15)
			},
			// Brot hängt über den Abschluss mit am gescheiterten Eintrag.
			check(bread.id, false, 14),
			check(cheese.id, true, 10)
		];
		const r = sync(anna, batch);
		expect(statuses(r)).toEqual(['error', 'blocked', 'blocked', 'blocked', 'blocked', 'ok']);
		for (const op of batch.slice(0, 5)) expect(stored(op.id)).toBeUndefined();
		expect(getItem(db, listId, cheese.id)!.checkedAt).toEqual(new Date(at(10)));
		expect(db.select().from(activity).where(eq(activity.kind, 'shopping')).all()).toEqual([]);

		// Erneut in derselben Reihenfolge: alles übernommen, Abschluss mit Milch (Brot war
		// nicht im Wagen und bleibt offen, Käse im Wagen).
		repair();
		const again = sync(anna, batch);
		expect(statuses(again)).toEqual(['ok', 'ok', 'ok', 'ok', 'ok', 'ok']);
		expect(listItems(db, listId).map((i) => i.name)).toEqual(['Brot', 'Käse']);
		const trips = db.select().from(activity).where(eq(activity.kind, 'shopping')).all();
		expect(trips.map((t) => [t.count, t.amountCents])).toEqual([[1, 500]]);
	});

	it('ältere Geräte (ohne Protokollversion 2) bekommen bei error/blocked eine 503', () => {
		const results = [
			{ id: '1', status: 'ok' as const },
			{ id: '2', status: 'error' as const }
		];
		expect(needsLegacyRetry(results, undefined)).toBe(true);
		expect(needsLegacyRetry([{ id: '1', status: 'blocked' }], 1)).toBe(true);
		expect(needsLegacyRetry(results, 2)).toBe(false);
		expect(needsLegacyRetry([{ id: '1', status: 'invalid' }], undefined)).toBe(false);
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

describe('Abgleich: Einkauf abschließen (Issue #62)', () => {
	const finish = (
		itemIds: string[],
		minutesAgo: number,
		extra: { amountCents?: number | null; personId?: string | null } = {}
	): SyncOp => ({
		id: uuid(),
		type: 'finish',
		listId,
		itemIds,
		amountCents: extra.amountCents ?? null,
		personId: extra.personId ?? null,
		at: at(minutesAgo)
	});
	const trips = () => db.select().from(activity).where(eq(activity.kind, 'shopping')).all();
	const newItem = (name: string) =>
		addItem(db, { listId, name, quantity: null, personId: anna }).item;

	it('offline abgehakt und abgeschlossen: Artikel weg, Kaufhistorie, Protokoll mit Person, Zeit und Betrag', () => {
		const milk = newItem('Milch');
		const bread = newItem('Brot');
		const r = sync(anna, [
			check(milk.id, true, 20),
			check(bread.id, true, 18),
			finish([milk.id, bread.id], 15, { amountCents: 1250 })
		]);
		expect(statuses(r)).toEqual(['ok', 'ok', 'ok']);
		expect([...r.listIds]).toEqual([listId]);
		expect(listItems(db, listId)).toEqual([]);
		const bought = db
			.select()
			.from(purchase)
			.all()
			.map((p) => [p.name, p.personId, p.boughtAt]);
		expect(bought).toContainEqual(['Milch', anna, new Date(at(20))]);
		expect(bought).toContainEqual(['Brot', anna, new Date(at(18))]);
		expect(bought).toHaveLength(2);
		const [trip] = trips();
		expect([trip.personId, trip.at, trip.count, trip.amountCents, trip.title]).toEqual([
			anna,
			new Date(at(15)),
			2,
			1250,
			'Rewe'
		]);
	});

	it('ist idempotent: doppelt gesendet zählt der Einkauf nur einmal', () => {
		const milk = newItem('Milch');
		const batch = [check(milk.id, true, 20), finish([milk.id], 15)];
		const first = sync(anna, batch);
		const again = sync(anna, batch);
		expect(again.results).toEqual(first.results);
		expect(again.listIds.size).toBe(0);
		expect(trips()).toHaveLength(1);
		expect(db.select().from(purchase).all()).toHaveLength(1);
	});

	it('nimmt nur, was auf dem Gerät im Wagen lag; was andere inzwischen abgehakt haben, bleibt im Wagen', () => {
		const milk = newItem('Milch');
		const soap = newItem('Seife');
		sync(ben, [check(soap.id, true, 30)]); // Ben hat Seife (im anderen Laden) im Wagen
		const r = sync(anna, [check(milk.id, true, 20), finish([milk.id], 15)]);
		expect(statuses(r)).toEqual(['ok', 'ok']);
		const left = listItems(db, listId);
		expect(left.map((i) => [i.name, i.checkedBy])).toEqual([['Seife', ben]]);
		expect(trips()[0].count).toBe(1);
	});

	it('was ein anderes Gerät inzwischen zurückgenommen hat, bleibt offen und zählt nicht als gekauft', () => {
		const milk = newItem('Milch');
		const bread = newItem('Brot');
		sync(anna, [check(milk.id, true, 40), check(bread.id, true, 40)]);
		sync(ben, [check(bread.id, false, 30)]); // Ben legt Brot zurück auf die Liste
		const r = sync(anna, [finish([milk.id, bread.id], 15)]);
		expect(statuses(r)).toEqual(['ok']);
		expect(listItems(db, listId).map((i) => [i.name, i.checkedAt])).toEqual([['Brot', null]]);
		expect(
			db
				.select()
				.from(purchase)
				.all()
				.map((p) => p.name)
		).toEqual(['Milch']);
		expect(trips()[0].count).toBe(1);
	});

	it('schon auf einem anderen Gerät abgeschlossen: empty, keine doppelten Punkte und kein zweiter Betrag', () => {
		const milk = newItem('Milch');
		sync(anna, [check(milk.id, true, 40)]);
		finishShopping(db, listId, ben, new Date(at(30)), 900);
		const r = sync(anna, [finish([milk.id], 15, { amountCents: 1000 })]);
		expect(statuses(r)).toEqual(['empty']);
		expect(r.listIds.size).toBe(0);
		expect(trips().map((t) => [t.personId, t.amountCents])).toEqual([[ben, 900]]);
		expect(db.select().from(purchase).all()).toHaveLength(1);
	});

	it('offline hinzugefügter Artikel, den der Server zusammengelegt hat, wird über die Geräte-ID gefunden', () => {
		const existing = newItem('Milch');
		const offlineAdd = add('milch') as Extract<SyncOp, { type: 'add' }>;
		const r = sync(anna, [
			offlineAdd,
			check(offlineAdd.itemId, true, 20),
			finish([offlineAdd.itemId], 15)
		]);
		expect(statuses(r)).toEqual(['duplicate', 'ok', 'ok']);
		expect(getItem(db, listId, existing.id)).toBeUndefined();
		expect(trips()[0].count).toBe(1);
	});

	it('Zeitpunkt aus der Zukunft wird auf jetzt begrenzt', () => {
		const milk = newItem('Milch');
		sync(anna, [
			check(milk.id, true, 20),
			{ ...finish([milk.id], 0), at: NOW.getTime() + 3600_000 }
		]);
		expect(trips()[0].at).toEqual(NOW);
	});

	it('Abschluss älter als 14 Tage zählt mit der Grenze als Zeitpunkt (TM-06)', () => {
		const milk = newItem('Milch');
		const r = sync(anna, [
			check(milk.id, true, 60 * 24 * 60),
			finish([milk.id], 60 * 24 * 60, { amountCents: 500 })
		]);
		expect(statuses(r)).toEqual(['ok', 'ok']);
		expect(trips().map((t) => [t.personId, t.at, t.amountCents])).toEqual([[anna, EARLIEST, 500]]);
	});

	it('Abschluss knapp innerhalb der Grenze bleibt unverändert', () => {
		const milk = newItem('Milch');
		sync(anna, [
			check(milk.id, true, 20),
			{ ...finish([milk.id], 0), at: EARLIEST.getTime() + MIN }
		]);
		expect(trips()[0].at).toEqual(new Date(EARLIEST.getTime() + MIN));
	});

	it('gelöschte Liste: list_gone', () => {
		const milk = newItem('Milch');
		const op = finish([milk.id], 15);
		deleteList(db, listId);
		expect(statuses(sync(anna, [op]))).toEqual(['list_gone']);
	});

	it('mit Personen-Anmeldung zählt die angemeldete Person, nicht die in der Operation', () => {
		const milk = newItem('Milch');
		sync(anna, [check(milk.id, true, 20), finish([milk.id], 15, { personId: ben })]);
		expect(trips()[0].personId).toBe(anna);
	});

	it('am Familiengerät zählt die gewählte Person aus der Operation', () => {
		const milk = newItem('Milch');
		const r = applySyncOps(
			db,
			null,
			[check(milk.id, true, 20), finish([milk.id], 15, { personId: ben })],
			NOW,
			{ device: true }
		);
		expect(statuses(r)).toEqual(['ok', 'ok']);
		expect(trips()[0].personId).toBe(ben);
		// Abhaken speichert das Gerät weiterhin ohne Person.
		expect(db.select().from(purchase).get()!.personId).toBeNull();
	});

	it('am Familiengerät ohne oder mit unbekannter Person: abgeschlossen, aber für niemanden', () => {
		const milk = newItem('Milch');
		const bread = newItem('Brot');
		applySyncOps(
			db,
			null,
			[
				check(milk.id, true, 20),
				finish([milk.id], 15, { personId: uuid() }),
				check(bread.id, true, 10),
				finish([bread.id], 5)
			],
			NOW,
			{ device: true }
		);
		expect(listItems(db, listId)).toEqual([]);
		expect(trips().map((t) => t.personId)).toEqual([null, null]);
	});

	it('parseSyncOp prüft Einträge, Betrag und Person', () => {
		const id = uuid();
		const ok = { id, type: 'finish', listId, itemIds: [uuid()], at: at(1) };
		expect(parseSyncOp(ok)).toMatchObject({ type: 'finish', amountCents: null, personId: null });
		const twice = uuid();
		expect(parseSyncOp({ ...ok, itemIds: [twice, twice] })).toMatchObject({ itemIds: [twice] });
		const invalid = { id, invalid: true };
		expect(parseSyncOp({ ...ok, itemIds: [] })).toEqual(invalid);
		expect(parseSyncOp({ ...ok, itemIds: 'x' })).toEqual(invalid);
		expect(parseSyncOp({ ...ok, itemIds: ['keine-uuid'] })).toEqual(invalid);
		expect(parseSyncOp({ ...ok, itemIds: Array.from({ length: 501 }, uuid) })).toEqual(invalid);
		expect(parseSyncOp({ ...ok, amountCents: 0 })).toEqual(invalid);
		expect(parseSyncOp({ ...ok, amountCents: 12.5 })).toEqual(invalid);
		expect(parseSyncOp({ ...ok, amountCents: 100_000_01 })).toEqual(invalid);
		expect(parseSyncOp({ ...ok, personId: 'Anna' })).toEqual(invalid);
		expect(parseSyncOp({ ...ok, at: 'gestern' })).toEqual(invalid);
	});
});

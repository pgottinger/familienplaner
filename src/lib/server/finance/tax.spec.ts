import { beforeEach, describe, expect, it } from 'vitest';
import { person } from '../db/schema.ts';
import { createTestDb } from '../db/test-db.ts';
import { hashPin } from '../auth/pin.ts';
import type { Db } from '../auth/db-type.ts';
import { listAudit, type Actor } from './audit.ts';
import { seedFinanceFixture } from './fixture.ts';
import { parseItemForm, readItemValues } from './parse.ts';
import {
	createVersion,
	deleteItem,
	getItem,
	getVersion,
	itemValues,
	listItems,
	restoreDeletedItem,
	successorValues,
	updateItem
} from './plans.ts';
import { loadTaxView, setTaxRelevant } from './tax.ts';

/** Plan 2026 gilt noch, 2027 ist künftig. */
const NOW = new Date('2026-12-18T10:00:00Z');
/** Plan 2026 ist abgelöst und gesperrt. */
const NEXT_MARCH = new Date('2027-03-16T10:00:00Z');

let db: Db;
let anna: Actor;
let plan2026: string;
let plan2027: string;

beforeEach(async () => {
	db = createTestDb();
	const row = db
		.insert(person)
		.values({
			name: 'Anna',
			kuerzel: 'A',
			farbe: '#2563eb',
			role: 'parent',
			pinHash: await hashPin('1234')
		})
		.returning()
		.get();
	anna = { id: row.id, name: row.name };
	({ plan2026, plan2027 } = seedFinanceFixture(db, anna, new Map(), NOW));
});

const itemId = (name: string, plan = plan2026) =>
	listItems(db, plan).find((i) => i.name === name)!.id;
const marked = (plan = plan2026) =>
	listItems(db, plan)
		.filter((i) => i.taxRelevant)
		.map((i) => i.id);

describe('loadTaxView', () => {
	it('gliedert die markierten Posten nach Kategorie mit Jahressummen', () => {
		const view = loadTaxView(db, plan2026, null, NOW)!;
		expect(view.year).toBe(2026);
		expect(view.groups.map((g) => [g.name, g.rows.length, g.sum])).toEqual([
			['Einnahmen', 1, 621600],
			['Haus', 2, 40500],
			['Versicherungen', 5, 401520],
			['Kinder', 2, 204000]
		]);
		expect(view.others).toEqual([]);
	});

	it('nimmt ohne Angabe die geltende Version, null gibt es für eine unbekannte', () => {
		expect(loadTaxView(db, null, null, NOW)!.version.id).toBe(plan2026);
		expect(loadTaxView(db, null, null, NEXT_MARCH)!.version.id).toBe(plan2027);
		expect(loadTaxView(db, crypto.randomUUID(), null, NOW)).toBeNull();
		expect(loadTaxView(createTestDb(), null, null, NOW)).toBeNull();
	});

	it('zählt beim Versionswechsel mitten im Jahr nur die Monate der Version und nennt die andere', () => {
		const july = createVersion(
			db,
			{ name: '2027b', validFrom: '2027-07', copyFrom: plan2027 },
			anna,
			NOW
		);
		if (!july.ok) throw new Error(july.error);
		const first = loadTaxView(db, plan2027, '2027', NOW)!;
		const second = loadTaxView(db, july.id, '2027', NOW)!;
		const kindergeld = (v: typeof first) => v.groups[0].rows[0].amount;
		expect(kindergeld(first)).toMatchObject({ months: 6, cents: 310800 });
		expect(kindergeld(second)).toMatchObject({ months: 6, cents: 310800 });
		expect(first.others.map((v) => v.id)).toEqual([july.id]);
	});

	it('ersetzt ein Jahr, in dem die Version nicht gilt', () => {
		expect(loadTaxView(db, plan2026, '2031', NOW)!.year).toBe(2026);
		expect(loadTaxView(db, plan2026, 'abc', NOW)!.year).toBe(2026);
	});
});

describe('setTaxRelevant', () => {
	it('ändert die Haken auch in einer gesperrten Version, Beträge bleiben gesperrt', () => {
		expect(getVersion(db, plan2026, NEXT_MARCH)!.state.locked).toBe(true);
		const strom = itemId('Strom');
		const loaded = marked();
		expect(setTaxRelevant(db, plan2026, loaded, [...loaded, strom], anna, NEXT_MARCH)).toBe(1);
		expect(marked()).toContain(strom);
		const { fields } = parseItemForm(
			{ ...itemValues(getItem(db, strom)!), amount: '1' },
			[getItem(db, strom)!.categoryId],
			getItem(db, strom)!.legs.map((l) => l.accountId)
		);
		expect(updateItem(db, strom, fields!, anna, NEXT_MARCH).ok).toBe(false);
	});

	it('setzt und entfernt und schreibt einen Eintrag ohne Namen und Beträge ins Protokoll', () => {
		const before = listAudit(db).length;
		const loaded = marked();
		const without = loaded.filter((id) => id !== itemId('Hort Mia'));
		expect(setTaxRelevant(db, plan2026, loaded, [...without, itemId('Strom')], anna, NOW)).toBe(2);
		expect(new Set(marked())).toEqual(new Set([...without, itemId('Strom')]));
		const log = listAudit(db);
		expect(log).toHaveLength(before + 1);
		expect(log.map((e) => e.label)).toContain(
			'Version „2026“: Haken „Einkommensteuer“ bei 2 Posten geändert'
		);
	});

	it('lässt gleichzeitige Änderungen anderer stehen', () => {
		const loaded = marked();
		const strom = itemId('Strom');
		const hort = itemId('Hort Mia');
		// Ben markiert „Strom“, während Annas Formular noch den alten Stand zeigt.
		setTaxRelevant(db, plan2026, loaded, [...loaded, strom], anna, NOW);
		setTaxRelevant(
			db,
			plan2026,
			loaded,
			loaded.filter((id) => id !== hort),
			anna,
			NOW
		);
		expect(marked()).toContain(strom);
		expect(marked()).not.toContain(hort);
	});

	it('ohne Änderung kein Eintrag im Protokoll, fremde Posten bleiben unberührt', () => {
		const before = listAudit(db).length;
		const other = itemId('Strom', plan2027);
		const loaded = marked();
		expect(setTaxRelevant(db, plan2026, loaded, [...loaded, other], anna, NOW)).toBe(0);
		expect(marked(plan2027)).not.toContain(other);
		expect(listAudit(db)).toHaveLength(before);
		expect(setTaxRelevant(db, crypto.randomUUID(), [], [], anna, NOW)).toBeNull();
	});
});

describe('Haken am Posten', () => {
	it('kommt aus dem Formular und ist ohne Angabe aus', () => {
		const form = new FormData();
		expect(readItemValues(form).taxRelevant).toBe(false);
		form.set('taxRelevant', 'on');
		expect(readItemValues(form).taxRelevant).toBe(true);
	});

	it('übersteht Bearbeiten, Kopieren, Nachfolger und Rückgängig', () => {
		const strom = getItem(db, itemId('Strom'))!;
		const { fields } = parseItemForm(
			{ ...itemValues(strom), taxRelevant: true },
			[strom.categoryId],
			strom.legs.map((l) => l.accountId)
		);
		expect(updateItem(db, strom.id, fields!, anna, NOW).ok).toBe(true);
		expect(getItem(db, strom.id)!.taxRelevant).toBe(true);

		const copy = createVersion(
			db,
			{ name: '2028', validFrom: '2028-01', copyFrom: plan2026 },
			anna,
			NOW
		);
		if (!copy.ok) throw new Error(copy.error);
		const copied = getItem(db, itemId('Strom', copy.id))!;
		expect(copied.taxRelevant).toBe(true);
		expect(successorValues(copied, getVersion(db, copy.id, NOW)!).values.taxRelevant).toBe(true);

		const deleted = deleteItem(db, strom.id, anna, NOW);
		if (!deleted.ok) throw new Error(deleted.error);
		const restored = restoreDeletedItem(db, deleted.token, anna, NOW);
		if (!restored.ok) throw new Error(restored.error);
		expect(getItem(db, restored.id)!.taxRelevant).toBe(true);
	});
});

import { beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { kidSavingsEntry, kidSavingsRule, person } from '../db/schema.ts';
import { createTestDb } from '../db/test-db.ts';
import type { Db } from '../auth/db-type.ts';
import { accountView } from '../../savings/ledger.ts';
import {
	accountOf,
	addEntry,
	childrenWithoutAccount,
	deleteAccount,
	deleteEntry,
	deleteRule,
	isUuid,
	LIMITS,
	listAccounts,
	listEntries,
	listRules,
	parseEntryForm,
	parseRuleForm,
	restoreEntry,
	saveRule,
	type EntryData,
	type RuleData
} from './index.ts';

function addPerson(db: Db, name: string, role: 'parent' | 'child') {
	return db
		.insert(person)
		.values({ name, kuerzel: name.slice(0, 2), farbe: '#2563eb', pinHash: 'x', role })
		.returning({ id: person.id })
		.get().id;
}

function ok<T>(r: { ok: true; id: T } | { ok: false; error: string }): T {
	if (!r.ok) throw new Error(r.error);
	return r.id;
}

function form(values: Record<string, string>): FormData {
	const f = new FormData();
	for (const [k, v] of Object.entries(values)) f.set(k, v);
	return f;
}

const TODAY = '2026-12-25';
const plan: RuleData = {
	fromMonth: '2026-03',
	rateCents: 500,
	interestBp: 300,
	interval: 'quarterly'
};
const deposit = (extra: Partial<EntryData> = {}): EntryData => ({
	kind: 'deposit',
	date: '2026-07-12',
	cents: 2000,
	note: 'Geburtstagsgeld',
	...extra
});

describe('Kindersparplan – Konten und Sparplan', () => {
	let db: Db;
	let anna: string;
	let tom: string;
	let mia: string;

	beforeEach(() => {
		db = createTestDb();
		anna = addPerson(db, 'Anna', 'parent');
		tom = addPerson(db, 'Tom', 'child');
		mia = addPerson(db, 'Mia', 'child');
	});

	it('legt mit dem ersten Sparplan das Sparkonto an', () => {
		expect(
			childrenWithoutAccount(db)
				.map((c) => c.name)
				.sort()
		).toEqual(['Mia', 'Tom']);
		ok(saveRule(db, tom, plan));
		expect(listAccounts(db).map((a) => a.name)).toEqual(['Tom']);
		expect(childrenWithoutAccount(db).map((c) => c.name)).toEqual(['Mia']);
		const [rule] = listRules(db, accountOf(db, tom)!.id);
		expect(rule).toMatchObject(plan);
		expect(isUuid(rule.id)).toBe(true);
	});

	it('legt für Eltern und unbekannte Personen kein Sparkonto an', () => {
		expect(saveRule(db, anna, plan)).toEqual({
			ok: false,
			error: 'Sparkonten gibt es nur für Kinder.'
		});
		expect(saveRule(db, crypto.randomUUID(), plan).ok).toBe(false);
		expect(listAccounts(db)).toEqual([]);
	});

	it('ersetzt die Version desselben Monats und sortiert die neueste nach oben', () => {
		ok(saveRule(db, tom, plan));
		ok(saveRule(db, tom, { ...plan, fromMonth: '2027-01', rateCents: 750 }));
		ok(saveRule(db, tom, { ...plan, fromMonth: '2027-01', rateCents: 1000 }));
		const rules = listRules(db, accountOf(db, tom)!.id);
		expect(rules.map((r) => [r.fromMonth, r.rateCents])).toEqual([
			['2027-01', 1000],
			['2026-03', 500]
		]);
	});

	it('begrenzt die Anzahl der Versionen', () => {
		ok(saveRule(db, tom, plan));
		const accountId = accountOf(db, tom)!.id;
		for (let i = 1; i < LIMITS.rulesPerAccount; i++) {
			const year = 2030 + Math.floor(i / 12);
			const month = String((i % 12) + 1).padStart(2, '0');
			db.insert(kidSavingsRule)
				.values({ ...plan, accountId, fromMonth: `${year}-${month}` })
				.run();
		}
		expect(saveRule(db, tom, { ...plan, fromMonth: '2028-05' }).ok).toBe(false);
	});

	it('löscht Versionen, aber nie die letzte', () => {
		const first = ok(saveRule(db, tom, plan));
		const second = ok(saveRule(db, tom, { ...plan, fromMonth: '2027-01' }));
		expect(deleteRule(db, tom, crypto.randomUUID())).toEqual({
			ok: false,
			error: 'Die Version fehlt.'
		});
		expect(deleteRule(db, mia, first)).toEqual({ ok: false, error: 'Das Sparkonto fehlt.' });
		ok(deleteRule(db, tom, second));
		expect(deleteRule(db, tom, first).ok).toBe(false);
		expect(listRules(db, accountOf(db, tom)!.id)).toHaveLength(1);
	});

	it('löscht das Sparkonto mit Sparplan und Buchungen, auch wenn das Kind gelöscht wird', () => {
		ok(saveRule(db, tom, plan));
		ok(addEntry(db, tom, deposit(), anna, TODAY));
		expect(deleteAccount(db, tom)).toBe(true);
		expect(deleteAccount(db, tom)).toBe(false);
		expect(db.select().from(kidSavingsEntry).all()).toEqual([]);
		expect(db.select().from(kidSavingsRule).all()).toEqual([]);

		ok(saveRule(db, mia, plan));
		db.delete(person).where(eq(person.id, mia)).run();
		expect(listAccounts(db)).toEqual([]);
	});
});

describe('Kindersparplan – Formulare', () => {
	it('liest den Sparplan aus dem Formular', () => {
		expect(
			parseRuleForm(
				form({ fromMonth: '2027-01', rate: '7,50', interest: '2,5', interval: 'monthly' })
			).data
		).toEqual({ fromMonth: '2027-01', rateCents: 750, interestBp: 250, interval: 'monthly' });
	});

	it('meldet Fehler je Feld im Sparplan', () => {
		const r = parseRuleForm(
			form({ fromMonth: '01/2027', rate: '-5', interest: '30', interval: 'täglich' })
		);
		expect(r.data).toBeNull();
		expect(r.errors).toEqual({
			fromMonth: 'Bitte einen Monat wählen.',
			rate: 'Die Sparrate kann nicht negativ sein.',
			interest: 'Höchstens 20 %.',
			interval: 'Bitte wählen, wann die Zinsen kommen.'
		});
		expect(parseRuleForm(form({ rate: '2000' })).errors.rate).toBe('Höchstens 1.000,00 €.');
	});

	it('liest Buchungen; beim Aussetzen zählen Betrag und Text nicht', () => {
		expect(
			parseEntryForm(form({ kind: 'withdrawal', date: '2026-08-15', amount: '8', note: ' Kino ' }))
				.data
		).toEqual({ kind: 'withdrawal', date: '2026-08-15', cents: 800, note: 'Kino' });
		expect(
			parseEntryForm(form({ kind: 'skip', date: '2027-01-01', amount: '', note: 'egal' })).data
		).toEqual({ kind: 'skip', date: '2027-01-01', cents: 0, note: '' });
	});

	it('meldet Fehler je Feld in Buchungen', () => {
		expect(parseEntryForm(form({ kind: 'x', date: '2026-02-30', amount: '1' })).errors).toEqual({
			kind: 'Bitte die Art wählen.',
			date: 'Bitte ein Datum wählen.'
		});
		const long = 'x'.repeat(LIMITS.noteLength + 1);
		expect(
			parseEntryForm(form({ kind: 'deposit', date: '2026-08-15', amount: '0', note: long })).errors
		).toEqual({ amount: 'Bitte einen Betrag über 0 eingeben.', note: 'Höchstens 80 Zeichen.' });
		expect(
			parseEntryForm(form({ kind: 'deposit', date: '2026-08-15', amount: '20000' })).errors.amount
		).toBe('Höchstens 10.000,00 €.');
	});

	it('erkennt UUIDs', () => {
		expect(isUuid(crypto.randomUUID())).toBe(true);
		expect(isUuid('abc')).toBe(false);
	});
});

describe('Kindersparplan – Buchungen', () => {
	let db: Db;
	let anna: string;
	let tom: string;

	beforeEach(() => {
		db = createTestDb();
		anna = addPerson(db, 'Anna', 'parent');
		tom = addPerson(db, 'Tom', 'child');
		ok(saveRule(db, tom, plan));
	});

	const view = () => {
		const accountId = accountOf(db, tom)!.id;
		return accountView(listRules(db, accountId), listEntries(db, accountId), TODAY);
	};

	it('rechnet Ein- und Auszahlungen in den Kontostand ein (Beispiel aus dem Issue)', () => {
		ok(addEntry(db, tom, deposit(), anna, TODAY));
		ok(
			addEntry(
				db,
				tom,
				deposit({ kind: 'withdrawal', date: '2026-08-15', cents: 800, note: 'Kino' }),
				anna,
				TODAY
			)
		);
		ok(
			addEntry(db, tom, deposit({ date: '2026-12-24', cents: 1000, note: 'Von Opa' }), anna, TODAY)
		);
		expect(view()).toMatchObject({ balance: 7247, interest: 47 });
		expect(db.select().from(kidSavingsEntry).all()[0].createdBy).toBe(anna);
	});

	it('lehnt Buchungen ohne Konto, vor dem Sparplan und in der Zukunft ab', () => {
		const mia = addPerson(db, 'Mia', 'child');
		expect(addEntry(db, mia, deposit(), anna, TODAY)).toEqual({
			ok: false,
			error: 'Das Sparkonto fehlt.'
		});
		expect(addEntry(db, tom, deposit({ date: '2026-02-28' }), anna, TODAY)).toEqual({
			ok: false,
			error: 'Buchungen erst ab März 2026, dem Beginn des Sparplans.'
		});
		expect(addEntry(db, tom, deposit({ date: '2026-12-26' }), anna, TODAY)).toEqual({
			ok: false,
			error: 'Das Datum darf nicht in der Zukunft liegen.'
		});
		ok(addEntry(db, tom, deposit({ date: TODAY }), anna, TODAY));
	});

	it('lehnt eine Entnahme ab, die das Konto an irgendeinem Tag ins Minus brächte', () => {
		// Am 1.4. stehen 10,01 € auf dem Konto
		const take = (cents: number, date = '2026-04-02') =>
			addEntry(db, tom, deposit({ kind: 'withdrawal', date, cents }), anna, TODAY);
		expect(take(1002)).toEqual({
			ok: false,
			error: 'So viel ist an diesem Tag nicht auf dem Konto.'
		});
		ok(take(1001));
		// danach wären auch später 5 € zu viel, weil vorher schon alles weg war
		expect(take(500, '2026-04-03').ok).toBe(false);
		ok(take(500, '2026-05-01'));
	});

	it('setzt einen Monat einmal aus, auch im Voraus, aber höchstens ein Jahr', () => {
		const skip = (date: string) =>
			addEntry(db, tom, deposit({ kind: 'skip', date, cents: 0, note: '' }), anna, TODAY);
		ok(skip('2027-01-01'));
		expect(skip('2027-01-20')).toEqual({
			ok: false,
			error: 'Die Sparrate für Januar 2027 ist schon ausgesetzt.'
		});
		expect(skip('2027-12-27')).toEqual({ ok: false, error: 'Höchstens ein Jahr im Voraus.' });
		expect(view().nextRate?.date).toBe('2027-02-01');
	});

	it('begrenzt die Anzahl der Buchungen je Konto', () => {
		const accountId = accountOf(db, tom)!.id;
		const row = { accountId, kind: 'deposit' as const, date: '2026-05-05', cents: 1, note: '' };
		for (let i = 0; i < LIMITS.entriesPerAccount; i += 500)
			db.insert(kidSavingsEntry)
				.values(Array.from({ length: 500 }, () => row))
				.run();
		expect(addEntry(db, tom, deposit(), anna, TODAY).ok).toBe(false);
	});

	it('löscht eine Buchung und holt sie mit Rückgängig samt Autor und Zeitpunkt zurück', () => {
		const id = ok(addEntry(db, tom, deposit(), anna, TODAY, new Date('2026-07-12T10:00:00Z')));
		expect(deleteEntry(db, tom, crypto.randomUUID())).toBeUndefined();
		const deleted = deleteEntry(db, tom, id)!;
		expect(deleted).toEqual({
			personId: tom,
			kind: 'deposit',
			date: '2026-07-12',
			cents: 2000,
			note: 'Geburtstagsgeld',
			createdBy: anna,
			createdAt: new Date('2026-07-12T10:00:00Z').getTime()
		});
		expect(listEntries(db, accountOf(db, tom)!.id)).toEqual([]);
		ok(
			restoreEntry(
				db,
				form({
					person: tom,
					kind: 'deposit',
					date: deleted.date,
					amount: '20,00',
					note: deleted.note,
					createdBy: anna,
					createdAt: String(deleted.createdAt)
				}),
				null,
				TODAY
			)
		);
		const row = db.select().from(kidSavingsEntry).get()!;
		expect(row).toMatchObject({ cents: 2000, createdBy: anna, note: 'Geburtstagsgeld' });
		expect(row.createdAt.getTime()).toBe(deleted.createdAt);
	});

	it('löscht keine Buchung eines anderen Kontos', () => {
		const mia = addPerson(db, 'Mia', 'child');
		ok(saveRule(db, mia, plan));
		const id = ok(addEntry(db, tom, deposit(), anna, TODAY));
		expect(deleteEntry(db, mia, id)).toBeUndefined();
		expect(listEntries(db, accountOf(db, tom)!.id)).toHaveLength(1);
	});

	it('prüft beim Wiederherstellen erneut und nimmt unbekannte Autoren nicht an', () => {
		expect(restoreEntry(db, form({ person: 'x' }), anna, TODAY)).toEqual({
			ok: false,
			error: 'Das Sparkonto fehlt.'
		});
		expect(restoreEntry(db, form({ person: tom, kind: 'deposit' }), anna, TODAY).ok).toBe(false);
		ok(
			restoreEntry(
				db,
				form({
					person: tom,
					kind: 'deposit',
					date: '2026-07-12',
					amount: '5',
					createdBy: crypto.randomUUID(),
					createdAt: 'x'
				}),
				anna,
				TODAY
			)
		);
		expect(db.select().from(kidSavingsEntry).get()!.createdBy).toBe(anna);
	});
});

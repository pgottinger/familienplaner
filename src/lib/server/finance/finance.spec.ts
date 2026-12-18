import { beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { finAccount, finAudit, finPlanItem, finPlanLeg, person, session } from '../db/schema.ts';
import { createTestDb } from '../auth/test-db.ts';
import { hashPin } from '../auth/pin.ts';
import type { Db } from '../auth/db-type.ts';
import { ALL_MONTHS } from '../../finance/months.ts';
import {
	accountLegCount,
	activeAccountIds,
	createAccount,
	deleteAccount,
	getAccount,
	listAccounts,
	reorderAccount,
	setAccountArchived,
	updateAccount
} from './accounts.ts';
import {
	categoryUsage,
	createCategory,
	deleteCategory,
	listCategories,
	reorderCategory,
	updateCategory
} from './categories.ts';
import { listAudit } from './audit.ts';
import { seedFinanceFixture } from './fixture.ts';
import { reorderPositions } from './order.ts';
import {
	LIMITS,
	parseAccountForm,
	parseCategoryForm,
	parseItemForm,
	parseVersionForm,
	readItemValues,
	type AccountFields,
	type ItemFields
} from './parse.ts';
import {
	createItem,
	createVersion,
	deleteItem,
	deleteVersion,
	getItem,
	getVersion,
	itemValues,
	listItems,
	listVersions,
	restoreDeletedItem,
	setVersionLock,
	updateItem,
	updateVersion
} from './plans.ts';
import { checkFinanceUnlock, FINANCE_UNLOCK_MS, lockFinance, unlockFinance } from './unlock.ts';
import { loadPlanView } from './view.ts';

const NOW = new Date('2026-12-18T10:00:00Z');
let db: Db;
let anna: { id: string; name: string };

function addPerson(name: string, role: 'parent' | 'child' = 'parent', pinHash = 'x') {
	return db
		.insert(person)
		.values({ name, kuerzel: name.slice(0, 2), farbe: '#2563eb', pinHash, role })
		.returning({ id: person.id, name: person.name })
		.get();
}

const accountFields = (name: string, extra: Partial<AccountFields> = {}): AccountFields => ({
	name,
	kind: 'giro',
	bank: '',
	ownerPersonId: null,
	description: '',
	isMain: false,
	liquidity: false,
	cycleStartDay: 1,
	startBalanceCents: 0,
	bufferCents: 0,
	...extra
});

function form(entries: Record<string, string | string[]>): FormData {
	const f = new FormData();
	for (const [k, v] of Object.entries(entries)) for (const x of [v].flat()) f.append(k, x);
	return f;
}

beforeEach(() => {
	db = createTestDb();
	anna = addPerson('Anna');
});

describe('Konten (US-3)', () => {
	it('das erste Konto wird Hauptkonto mit Verlauf, es gibt höchstens ein Hauptkonto (T-125)', () => {
		const a = createAccount(db, accountFields('Hauptgiro'), anna, NOW);
		const b = createAccount(db, accountFields('Zweitgiro', { isMain: true }), anna, NOW);
		expect(a.ok && b.ok).toBe(true);
		const list = listAccounts(db);
		expect(list.map((x) => [x.name, x.isMain, x.position])).toEqual([
			['Hauptgiro', false, 1],
			['Zweitgiro', true, 2]
		]);
		expect(list[0].liquidity).toBe(true);
		// Der Index verhindert ein zweites Hauptkonto auch ohne Fachfunktion.
		expect(() =>
			db.update(finAccount).set({ isMain: true }).where(eq(finAccount.name, 'Hauptgiro')).run()
		).toThrow();
		if (a.ok) updateAccount(db, a.id, accountFields('Hauptgiro', { isMain: true }), anna, NOW);
		expect(
			listAccounts(db)
				.filter((x) => x.isMain)
				.map((x) => x.name)
		).toEqual(['Hauptgiro']);
	});

	it('ändern, umbenennen und sortieren schreiben je einen Protokolleintrag', () => {
		const a = createAccount(db, accountFields('Giro'), anna, NOW);
		const b = createAccount(db, accountFields('Tagesgeld'), anna, NOW);
		if (!a.ok || !b.ok) throw new Error();
		expect(
			updateAccount(db, a.id, accountFields('Hauptgiro', { bank: 'Bank' }), anna, NOW).ok
		).toBe(true);
		expect(getAccount(db, a.id)!.bank).toBe('Bank');
		expect(reorderAccount(db, b.id, a.id, null, anna, NOW)).toBe(true);
		expect(listAccounts(db).map((x) => x.name)).toEqual(['Tagesgeld', 'Hauptgiro']);
		expect(reorderAccount(db, b.id, 'gibt-es-nicht', null, anna, NOW)).toBe(false);
		expect(listAudit(db).map((e) => e.label)).toEqual(
			expect.arrayContaining([
				'Konto „Giro“ geändert (jetzt „Hauptgiro“)',
				'Konto „Tagesgeld“ verschoben'
			])
		);
		expect(updateAccount(db, 'weg', accountFields('X'), anna, NOW)).toEqual({
			ok: false,
			error: 'Konto nicht gefunden.'
		});
		expect(getAccount(db, 'weg')).toBeNull();
	});

	it('Obergrenze: das 51. Konto wird abgelehnt (T-182)', () => {
		for (let i = 0; i < LIMITS.accounts; i++) createAccount(db, accountFields(`K${i}`), anna, NOW);
		expect(createAccount(db, accountFields('zu viel'), anna, NOW)).toEqual({
			ok: false,
			error: 'Höchstens 50 Konten.'
		});
	});

	it('T-178: Konto mit Buchungen lässt sich nicht löschen, nur archivieren; ohne Buchungen löschen', () => {
		const seeded = seedFinanceFixture(db, anna);
		const fixed = seeded.accounts.get('fixed')!;
		expect(accountLegCount(db, fixed)).toBeGreaterThan(0);
		expect(deleteAccount(db, fixed, anna, NOW)).toEqual({
			ok: false,
			error: 'Das Konto hat Buchungen im Plan. Bitte archivieren.'
		});
		expect(setAccountArchived(db, fixed, true, anna, NOW)).toEqual({ ok: true, id: fixed });
		const entries = listAudit(db).length;
		expect(setAccountArchived(db, fixed, true, anna, NOW).ok).toBe(true);
		expect(listAudit(db)).toHaveLength(entries);
		expect(activeAccountIds(db)).not.toContain(fixed);
		expect(setAccountArchived(db, fixed, false, anna, NOW).ok).toBe(true);
		expect(setAccountArchived(db, 'weg', true, anna, NOW).ok).toBe(false);
		const empty = createAccount(db, accountFields('Leer'), anna, NOW);
		if (!empty.ok) throw new Error();
		expect(deleteAccount(db, empty.id, anna, NOW).ok).toBe(true);
		// K-a: ein Hauptkonto (auch nur einer Version) lässt sich nicht löschen.
		const bank = createAccount(db, accountFields('Bank', { isMain: true }), anna, NOW);
		if (!bank.ok) throw new Error();
		const error = { ok: false, error: 'Das Konto ist Hauptkonto und lässt sich nicht löschen.' };
		expect(deleteAccount(db, bank.id, anna, NOW)).toEqual(error);
		updateAccount(
			db,
			seeded.accounts.get('main')!,
			accountFields('Hauptgiro', { isMain: true }),
			anna,
			NOW
		);
		// Die offenen Versionen folgen dem Hauptgiro zurück; nutzt aber eine Version das Konto
		// noch als Hauptkonto, bleibt es gesperrt.
		const other = createAccount(db, accountFields('Anderes'), anna, NOW);
		if (!other.ok) throw new Error();
		updateVersion(
			db,
			seeded.plan2027,
			{ name: '2027', validFrom: '2027-01', mainAccountId: other.id },
			anna,
			NOW
		);
		expect(deleteAccount(db, other.id, anna, NOW)).toEqual(error);
		expect(deleteAccount(db, bank.id, anna, NOW).ok).toBe(true);
		expect(deleteAccount(db, empty.id, anna, NOW).ok).toBe(false);
	});

	it('ein archiviertes Konto kann nicht Hauptkonto werden', () => {
		createAccount(db, accountFields('Giro'), anna, NOW);
		const a = createAccount(db, accountFields('Zweit'), anna, NOW);
		if (!a.ok) throw new Error();
		expect(setAccountArchived(db, a.id, true, anna, NOW).ok).toBe(true);
		expect(getAccount(db, a.id)!.isMain).toBe(false);
		expect(updateAccount(db, a.id, accountFields('Zweit', { isMain: true }), anna, NOW).ok).toBe(
			false
		);
	});

	it('T-181: Person löschen: Inhaber und Bearbeiter werden leer, das Protokoll bleibt lesbar', () => {
		const ben = addPerson('Ben');
		const a = createAccount(db, accountFields('Giro Ben', { ownerPersonId: ben.id }), ben, NOW);
		if (!a.ok) throw new Error();
		db.delete(person).where(eq(person.id, ben.id)).run();
		const acc = getAccount(db, a.id)!;
		expect(acc.ownerPersonId).toBeNull();
		expect(listAudit(db)[0]).toMatchObject({ personId: null, personName: 'Ben' });
	});
});

describe('Kategorien (E-9)', () => {
	it('bringt die Startliste mit Kaskadenstufen mit (Migration)', () => {
		expect(listCategories(db).map((c) => [c.name, c.stage])).toEqual([
			['Einnahmen', 'income'],
			['Laufende Kosten', 'running'],
			['Sparen', 'saving'],
			['Lebensmittel und Einkäufe', 'other'],
			['Haus', 'other'],
			['Versicherungen', 'other'],
			['Kinder', 'other'],
			['Sonstiges', 'other'],
			['Streaming', 'other']
		]);
	});

	it('anlegen, ändern, sortieren und löschen; benutzte Kategorien bleiben', () => {
		const c = createCategory(db, { name: 'Urlaub', stage: 'other' }, anna, NOW);
		if (!c.ok) throw new Error();
		expect(updateCategory(db, c.id, { name: 'Reisen', stage: 'saving' }, anna, NOW).ok).toBe(true);
		const first = listCategories(db)[0].id;
		expect(reorderCategory(db, c.id, first, null, anna, NOW)).toBe(true);
		expect(listCategories(db)[0]).toMatchObject({ name: 'Reisen', stage: 'saving' });
		expect(reorderCategory(db, 'weg', first, null, anna, NOW)).toBe(false);
		expect(deleteCategory(db, c.id, anna, NOW).ok).toBe(true);
		expect(deleteCategory(db, c.id, anna, NOW).ok).toBe(false);
		expect(updateCategory(db, c.id, { name: 'x', stage: 'other' }, anna, NOW).ok).toBe(false);
		const seeded = seedFinanceFixture(db, anna);
		const house = seeded.categories.get('house')!;
		expect(categoryUsage(db).get(house)).toBe(16);
		expect(deleteCategory(db, house, anna, NOW)).toEqual({
			ok: false,
			error: 'Die Kategorie hat noch Posten.'
		});
	});

	it('Obergrenze für Kategorien', () => {
		for (let i = listCategories(db).length; i < LIMITS.categories; i++) {
			createCategory(db, { name: `K${i}`, stage: 'other' }, anna, NOW);
		}
		expect(createCategory(db, { name: 'zu viel', stage: 'other' }, anna, NOW).ok).toBe(false);
	});
});

describe('Versionen (US-7)', () => {
	it('T-174: Kopie übernimmt alle Posten mit neuen IDs; Änderungen an der Kopie lassen das Original unverändert', () => {
		const seeded = seedFinanceFixture(db, anna);
		const copy = createVersion(
			db,
			{ name: '2028', validFrom: '2028-01', copyFrom: seeded.plan2026 },
			anna,
			NOW
		);
		if (!copy.ok) throw new Error(copy.error);
		const original = listItems(db, seeded.plan2026);
		const copied = listItems(db, copy.id);
		expect(copied).toHaveLength(original.length);
		expect(copied.map((i) => i.id).filter((id) => original.some((o) => o.id === id))).toEqual([]);
		expect(copied.map((i) => [i.name, i.legs])).toEqual(original.map((i) => [i.name, i.legs]));
		const strom = copied.find((i) => i.name === 'Strom')!;
		const fields = parseItemForm(
			{ ...itemValues(strom), amount: '210,00' },
			[strom.categoryId],
			activeAccountIds(db)
		).fields!;
		expect(updateItem(db, strom.id, fields, anna, NOW).ok).toBe(true);
		expect(
			listItems(db, seeded.plan2026).find((i) => i.name === 'Strom')!.legs[0].amountCents
		).toBe(-19000);
		expect(listAudit(db).find((e) => e.entityId === copy.id)!.label).toBe(
			'Version „2028“ als Kopie von „2026“ angelegt'
		);
	});

	it('T-174: Fehler mitten im Kopieren speichert nichts', () => {
		const seeded = seedFinanceFixture(db, anna);
		db.run(
			"CREATE TRIGGER fail_leg BEFORE INSERT ON fin_plan_leg WHEN (SELECT count(*) FROM fin_plan_leg) > 80 BEGIN SELECT RAISE(ABORT, 'kaputt'); END"
		);
		const before = {
			plans: listVersions(db, NOW).length,
			items: db.select().from(finPlanItem).all().length
		};
		expect(() =>
			createVersion(db, { name: 'X', validFrom: '2030-01', copyFrom: seeded.plan2026 }, anna, NOW)
		).toThrow('kaputt');
		expect(listVersions(db, NOW)).toHaveLength(before.plans);
		expect(db.select().from(finPlanItem).all()).toHaveLength(before.items);
	});

	it('T-176: zweite Version mit gleichem Beginn wird abgelehnt; Quelle muss existieren', () => {
		expect(
			createVersion(db, { name: 'A', validFrom: '2026-01', copyFrom: null }, anna, NOW).ok
		).toBe(true);
		expect(
			createVersion(db, { name: 'B', validFrom: '2026-01', copyFrom: null }, anna, NOW)
		).toEqual({
			ok: false,
			field: 'validFrom',
			error: 'Ab diesem Monat gibt es schon eine Version.'
		});
		expect(
			createVersion(
				db,
				{ name: 'C', validFrom: '2027-01', copyFrom: crypto.randomUUID() },
				anna,
				NOW
			)
		).toMatchObject({
			ok: false,
			field: 'copyFrom'
		});
	});

	it('Obergrenze: höchstens 30 Versionen (T-182)', () => {
		for (let i = 0; i < LIMITS.versions; i++) {
			createVersion(db, { name: `V${i}`, validFrom: `${2000 + i}-01`, copyFrom: null }, anna, NOW);
		}
		expect(
			createVersion(db, { name: 'zu viel', validFrom: '2099-01', copyFrom: null }, anna, NOW).ok
		).toBe(false);
	});

	it('Zustand: alte Version gesperrt, sobald eine neuere gilt; ändern, umbenennen und löschen', () => {
		const seeded = seedFinanceFixture(db, anna);
		const later = new Date('2027-02-01T10:00:00Z');
		const main = seeded.accounts.get('main')!;
		expect(getVersion(db, seeded.plan2026, NOW)!.state).toMatchObject({
			status: 'current',
			locked: false
		});
		expect(getVersion(db, seeded.plan2026, later)!.state).toMatchObject({
			status: 'past',
			locked: true
		});
		const edit = (validFrom: string, name = '2027 neu', mainAccountId: string | null = main) =>
			updateVersion(db, seeded.plan2027, { name, validFrom, mainAccountId }, anna, NOW);
		expect(edit('2026-01')).toMatchObject({ ok: false, field: 'validFrom' });
		expect(edit('2027-02', '2027 neu', crypto.randomUUID())).toMatchObject({
			ok: false,
			field: 'mainAccountId'
		});
		expect(edit('2027-02').ok).toBe(true);
		expect(listAudit(db)[0].label).toBe('Version „2027“ geändert (jetzt „2027 neu“)');
		expect(
			updateVersion(db, 'weg', { name: 'x', validFrom: '2027-02', mainAccountId: null }, anna, NOW)
				.ok
		).toBe(false);
		expect(deleteVersion(db, seeded.plan2027, anna, NOW).ok).toBe(true);
		expect(deleteVersion(db, seeded.plan2027, anna, NOW).ok).toBe(false);
		expect(listItems(db, seeded.plan2027)).toEqual([]);
	});

	it('T-175: gesperrte Version: Posten anlegen, ändern, löschen → Fehler; Entsperren schreibt das Protokoll', () => {
		const seeded = seedFinanceFixture(db, anna);
		const item = listItems(db, seeded.plan2026)[0];
		const fields = parseItemForm(itemValues(item), [item.categoryId], activeAccountIds(db)).fields!;
		expect(setVersionLock(db, seeded.plan2026, true, anna, NOW)).toBe(true);
		expect(setVersionLock(db, seeded.plan2026, true, anna, NOW)).toBe(false);
		const locked = 'Diese Version ist gesperrt. Zum Ändern bitte erst entsperren.';
		expect(createItem(db, seeded.plan2026, fields, anna, NOW)).toEqual({
			ok: false,
			error: locked
		});
		expect(updateItem(db, item.id, fields, anna, NOW)).toEqual({ ok: false, error: locked });
		expect(deleteItem(db, item.id, anna, NOW)).toEqual({ ok: false, error: locked });
		expect(setVersionLock(db, seeded.plan2026, false, anna, NOW)).toBe(true);
		expect(updateItem(db, item.id, fields, anna, NOW).ok).toBe(true);
		expect(
			listAudit(db)
				.slice(0, 3)
				.map((e) => e.action)
		).toEqual(['update', 'unlock', 'lock']);
		expect(setVersionLock(db, 'weg', true, anna, NOW)).toBe(false);
		// Eine von Hand gesperrte, noch geltende Version kehrt beim Entsperren zum Normalfall
		// zurück: Sobald 2027 gilt, ist 2026 wieder automatisch gesperrt.
		expect(getVersion(db, seeded.plan2026, new Date('2027-03-01'))!.state.locked).toBe(true);
	});

	it('T-175 (S-W1): eine gesperrte Version lässt sich weder umbenennen noch verschieben noch löschen', () => {
		const seeded = seedFinanceFixture(db, anna);
		const later = new Date('2027-02-01T10:00:00Z');
		const main = seeded.accounts.get('main')!;
		const locked = 'Diese Version ist gesperrt. Zum Ändern bitte erst entsperren.';
		// 2026 ist abgelöst: Beginn in die Zukunft verschieben (der Umweg aus dem Review) geht nicht.
		expect(
			updateVersion(
				db,
				seeded.plan2026,
				{ name: '2026', validFrom: '2030-01', mainAccountId: main },
				anna,
				later
			)
		).toEqual({ ok: false, error: locked });
		expect(deleteVersion(db, seeded.plan2026, anna, later)).toEqual({ ok: false, error: locked });
		expect(getVersion(db, seeded.plan2026, later)).toMatchObject({ validFrom: '2026-01' });
	});

	it('S-W1: Beginn einer offenen Version darf keine andere gesperrte Version entsperren', () => {
		const seeded = seedFinanceFixture(db, anna);
		const later = new Date('2027-02-01T10:00:00Z');
		const main = seeded.accounts.get('main')!;
		// 2027 gilt, 2026 ist gesperrt. 2027 auf 2028 zu verschieben, machte 2026 wieder gültig.
		expect(
			updateVersion(
				db,
				seeded.plan2027,
				{ name: '2027', validFrom: '2028-01', mainAccountId: main },
				anna,
				later
			)
		).toMatchObject({ ok: false, field: 'validFrom' });
		// Löschen der geltenden Version hätte dieselbe Wirkung.
		const del = deleteVersion(db, seeded.plan2027, anna, later);
		expect(del.ok).toBe(false);
		expect(!del.ok && del.error).toContain('„2026“');
		// Nach dem Entsperren von 2026 (protokolliert) geht beides.
		expect(setVersionLock(db, seeded.plan2026, false, anna, later)).toBe(true);
		expect(deleteVersion(db, seeded.plan2027, anna, later).ok).toBe(true);
	});

	it('W-a: kein Einschub in den Zeitraum einer gesperrten Version, Jahreswechsel geht weiter', () => {
		const seeded = seedFinanceFixture(db, anna);
		const alt = createVersion(
			db,
			{ name: 'Alt2025', validFrom: '2025-01', copyFrom: null },
			anna,
			NOW
		);
		if (!alt.ok) throw new Error(alt.error);
		expect(getVersion(db, alt.id, NOW)!.state).toMatchObject({ locked: true, validTo: '2025-12' });
		const message =
			'Das liegt im Zeitraum der gesperrten Version „Alt2025“. Bitte diese erst entsperren.';
		// Neue Version mitten in 2025 (Kopie einer offenen) würde Alt2025 still verkürzen.
		expect(
			createVersion(
				db,
				{ name: 'Einschub', validFrom: '2025-06', copyFrom: seeded.plan2026 },
				anna,
				NOW
			)
		).toEqual({ ok: false, field: 'validFrom', error: message });
		// Eine Zukunftsversion in die Vergangenheit zu verschieben ebenso.
		const main = seeded.accounts.get('main')!;
		expect(
			updateVersion(
				db,
				seeded.plan2027,
				{ name: '2027', validFrom: '2025-06', mainAccountId: main },
				anna,
				NOW
			)
		).toEqual({ ok: false, field: 'validFrom', error: message });
		expect(getVersion(db, alt.id, NOW)!.state.validTo).toBe('2025-12');
		// Unterjährige Version, die die geltende offene 2026 ablöst: erlaubt.
		expect(
			createVersion(
				db,
				{ name: '2026 ab Juli', validFrom: '2026-07', copyFrom: seeded.plan2026 },
				anna,
				NOW
			).ok
		).toBe(true);
		// Neueste Version von Hand gesperrt (ohne Ende): eine neue darf sie ablösen.
		expect(setVersionLock(db, seeded.plan2027, true, anna, NOW)).toBe(true);
		expect(
			createVersion(db, { name: '2028', validFrom: '2028-01', copyFrom: null }, anna, NOW).ok
		).toBe(true);
		// Löschen von 2028 würde den Zeitraum der gesperrten 2027 wieder verlängern.
		const v2028 = listVersions(db, NOW).find((v) => v.name === '2028')!;
		expect(deleteVersion(db, v2028.id, anna, NOW)).toEqual({
			ok: false,
			error: 'Das liegt im Zeitraum der gesperrten Version „2027“. Bitte diese erst entsperren.'
		});
	});

	it('W-b: von Hand gesperrte aktuelle Version: kein rückwirkender Einschub, Ablösung ab jetzt geht', () => {
		const seeded = seedFinanceFixture(db, anna);
		// 2027 löschen, damit 2026 die neueste Version ohne Ende ist; dann von Hand sperren.
		expect(deleteVersion(db, seeded.plan2027, anna, NOW).ok).toBe(true);
		expect(setVersionLock(db, seeded.plan2026, true, anna, NOW)).toBe(true);
		const message =
			'Das liegt im Zeitraum der gesperrten Version „2026“. Bitte diese erst entsperren.';
		// Rückwirkend ab März (2026 gälte dann nur noch bis Februar): abgewiesen.
		expect(
			createVersion(
				db,
				{ name: 'März', validFrom: '2026-03', copyFrom: seeded.plan2026 },
				anna,
				NOW
			)
		).toEqual({ ok: false, field: 'validFrom', error: message });
		// Ab dem aktuellen Monat (Dezember) bzw. dem nächsten: erlaubt.
		const dec = createVersion(db, { name: 'Dez', validFrom: '2026-12', copyFrom: null }, anna, NOW);
		expect(dec.ok).toBe(true);
		if (dec.ok) expect(deleteVersion(db, dec.id, anna, NOW).ok).toBe(false); // verlängerte 2026 wieder
		const db2 = createTestDb();
		const anna2 = db2
			.insert(person)
			.values({ name: 'Anna', kuerzel: 'A', farbe: '#2563eb', pinHash: 'x', role: 'parent' })
			.returning({ id: person.id, name: person.name })
			.get();
		const s2 = seedFinanceFixture(db2, anna2);
		deleteVersion(db2, s2.plan2027, anna2, NOW);
		setVersionLock(db2, s2.plan2026, true, anna2, NOW);
		expect(
			createVersion(db2, { name: '2027', validFrom: '2027-01', copyFrom: s2.plan2026 }, anna2, NOW)
				.ok
		).toBe(true);
	});

	it('Entsperren einer abgelösten Version und „Wieder sperren“', () => {
		const seeded = seedFinanceFixture(db, anna);
		const later = new Date('2027-02-01T10:00:00Z');
		expect(setVersionLock(db, seeded.plan2026, false, anna, later)).toBe(true);
		expect(getVersion(db, seeded.plan2026, later)).toMatchObject({
			lockMode: 'unlocked',
			state: { locked: false }
		});
		expect(setVersionLock(db, seeded.plan2026, true, anna, later)).toBe(true);
		expect(getVersion(db, seeded.plan2026, later)).toMatchObject({
			lockMode: 'auto',
			state: { locked: true }
		});
		expect(
			listAudit(db)
				.slice(0, 2)
				.map((e) => e.label)
		).toEqual(['Version „2026“ gesperrt', 'Version „2026“ entsperrt']);
	});

	it('F-W2: Hauptkonto lässt sich erst archivieren, wenn ein anderes Hauptkonto ist', () => {
		const seeded = seedFinanceFixture(db, anna);
		const main = seeded.accounts.get('main')!;
		expect(getVersion(db, seeded.plan2026, NOW)!.mainAccountId).toBe(main);
		expect(setAccountArchived(db, main, true, anna, NOW)).toEqual({
			ok: false,
			error: 'Das Hauptkonto lässt sich erst archivieren, wenn ein anderes Konto Hauptkonto ist.'
		});
	});

	it('N-1 Bankwechsel: offene Versionen folgen dem neuen Hauptkonto, gesperrte behalten das alte', () => {
		const seeded = seedFinanceFixture(db, anna);
		const later = new Date('2027-02-01T10:00:00Z'); // 2027 gilt, 2026 ist gesperrt
		const old = seeded.accounts.get('main')!;
		const bank = createAccount(db, accountFields('Neue Bank', { isMain: true }), anna, later);
		if (!bank.ok) throw new Error(bank.error);
		expect(setAccountArchived(db, old, true, anna, later).ok).toBe(true);
		// Geltende Version rechnet mit dem neuen Konto, mit Protokolleintrag.
		expect(getVersion(db, seeded.plan2027, later)!.mainAccountId).toBe(bank.id);
		expect(listAudit(db).map((e) => e.label)).toContain(
			'Version „2027“: Hauptkonto jetzt „Neue Bank“'
		);
		// Gesperrte Version rechnet weiter mit dem alten Hauptgiro.
		const locked = loadPlanView(db, seeded.plan2026, later).view!;
		expect(locked.main!.id).toBe(old);
		expect(locked.cascade!.free).toBe(97500);
		// Eine Kopie der gesperrten Version nimmt nicht das archivierte, sondern das neue Konto.
		const copy = createVersion(
			db,
			{ name: '2028', validFrom: '2028-01', copyFrom: seeded.plan2026 },
			anna,
			later
		);
		expect(copy.ok && getVersion(db, copy.id, later)!.mainAccountId).toBe(bank.id);
		// Umbenennen einer (entsperrten) Version mit archiviertem Hauptkonto geht …
		expect(setVersionLock(db, seeded.plan2026, false, anna, later)).toBe(true);
		const rename = updateVersion(
			db,
			seeded.plan2026,
			{ name: '2026 alt', validFrom: '2026-01', mainAccountId: old },
			anna,
			later
		);
		expect(rename.ok).toBe(true);
		// … ein archiviertes Konto neu zu wählen nicht.
		const other = createVersion(
			db,
			{ name: '2029', validFrom: '2029-01', copyFrom: null },
			anna,
			later
		);
		expect(
			other.ok &&
				updateVersion(
					db,
					other.id,
					{ name: '2029', validFrom: '2029-01', mainAccountId: old },
					anna,
					later
				)
		).toMatchObject({ ok: false, field: 'mainAccountId' });
	});

	it('ein bestehendes Hauptkonto erneut speichern ändert keine Version', () => {
		const seeded = seedFinanceFixture(db, anna);
		const main = seeded.accounts.get('main')!;
		const before = listAudit(db).length;
		updateAccount(db, main, accountFields('Hauptgiro', { isMain: true }), anna, NOW);
		expect(listAudit(db)).toHaveLength(before + 1);
	});

	it('eine offene Version ohne Hauptkonto bekommt das erste Hauptkonto, eine gesperrte nicht', () => {
		const v = createVersion(db, { name: '2026', validFrom: '2026-01', copyFrom: null }, anna, NOW);
		const old = createVersion(
			db,
			{ name: '2025', validFrom: '2025-01', copyFrom: null },
			anna,
			NOW
		);
		if (!v.ok || !old.ok) throw new Error();
		expect(getVersion(db, v.id, NOW)!.mainAccountId).toBeNull();
		const a = createAccount(db, accountFields('Giro'), anna, NOW);
		if (!a.ok) throw new Error();
		expect(getVersion(db, v.id, NOW)!.mainAccountId).toBe(a.id);
		expect(getVersion(db, old.id, NOW)!.mainAccountId).toBeNull();
	});
});

describe('Posten (US-4, US-21)', () => {
	let accounts: Map<string, string>;
	let plan: string;
	let cats: string[];

	beforeEach(() => {
		const seeded = seedFinanceFixture(db, anna);
		accounts = seeded.accounts;
		plan = seeded.plan2026;
		cats = listCategories(db).map((c) => c.id);
	});

	const values = (extra: Record<string, string | string[]> = {}) =>
		readItemValues(
			form({
				kind: 'expense',
				name: 'Neu',
				categoryId: cats[4],
				amount: '12,50',
				account: accounts.get('main')!,
				...extra
			})
		);

	it('legt einen Posten mit Name und Betrag an (monatlich vorbelegt)', () => {
		const { fields, errors } = parseItemForm(values(), cats, activeAccountIds(db));
		expect(errors).toEqual({});
		const r = createItem(db, plan, fields!, anna, NOW);
		if (!r.ok) throw new Error(r.error);
		const item = getItem(db, r.id)!;
		expect(item).toMatchObject({
			basis: 'month',
			dueMonths: ALL_MONTHS,
			legs: [{ accountId: accounts.get('main'), amountCents: -1250 }]
		});
		expect(item.position).toBe(listItems(db, plan).length);
	});

	it('Umbuchung auf zwei Ziele mit eigenem Betrag; ein Ziel ohne Betrag nimmt den ganzen', () => {
		const two = parseItemForm(
			values({
				kind: 'transfer',
				amount: '50',
				to: [accounts.get('tom')!, accounts.get('mia')!],
				toAmount: ['30', '20']
			}),
			cats,
			activeAccountIds(db)
		);
		expect(two.fields!.legs.map((l) => l.amountCents)).toEqual([-5000, 3000, 2000]);
		const one = parseItemForm(
			values({ kind: 'transfer', to: [accounts.get('etf')!, ''], toAmount: ['', ''] }),
			cats,
			activeAccountIds(db)
		);
		expect(one.fields!.legs.map((l) => l.amountCents)).toEqual([-1250, 1250]);
		const income = parseItemForm(
			values({ kind: 'income', basis: 'year', dueMonths: ['2', '5', '8', '11'] }),
			cats,
			activeAccountIds(db)
		);
		expect(income.fields).toMatchObject({
			basis: 'year',
			dueMonths: 0b10010010010, // Feb, Mai, Aug, Nov
			legs: [{ amountCents: 1250 }]
		});
	});

	it('T-177/T-183: ungültige Eingaben ergeben Feldfehler, nichts wird gespeichert', () => {
		const ids = activeAccountIds(db);
		const cases: [Record<string, string | string[]>, string][] = [
			[{ name: '' }, 'name'],
			[{ name: 'x'.repeat(61) }, 'name'],
			[{ description: 'x'.repeat(1001) }, 'description'],
			[{ kind: 'gift' }, 'kind'],
			[{ categoryId: 'weg' }, 'categoryId'],
			[{ amount: '10.000.000,01' }, 'amount'],
			[{ amount: '0' }, 'amount'],
			[{ amount: 'abc' }, 'amount'],
			[{ basis: 'woche' }, 'basis'],
			[{ account: crypto.randomUUID() }, 'account'],
			[{ bookingDay: '32' }, 'bookingDay'],
			[{ dueMonths: ['3', '13'] }, 'dueMonths'],
			[{ validFrom: '2026-13' }, 'validFrom'],
			[{ validTo: 'bald' }, 'validTo'],
			[{ validFrom: '2026-05', validTo: '2026-04' }, 'validTo'],
			[{ endUncertain: 'on' }, 'validTo'],
			[{ kind: 'transfer' }, 'to'],
			[{ kind: 'transfer', to: [accounts.get('main')!] }, 'to'],
			[{ kind: 'transfer', to: ['weg'] }, 'to'],
			[
				{
					kind: 'transfer',
					to: [accounts.get('tom')!, accounts.get('mia')!],
					toAmount: ['10', '']
				},
				'to'
			],
			[
				{
					kind: 'transfer',
					to: [accounts.get('tom')!, accounts.get('mia')!],
					toAmount: ['10', '10']
				},
				'to'
			],
			[{ kind: 'transfer', to: Array.from({ length: 11 }, () => accounts.get('tom')!) }, 'to']
		];
		for (const [extra, field] of cases) {
			const r = parseItemForm(values(extra), cats, ids);
			expect(r.fields, JSON.stringify(extra)).toBeNull();
			expect(Object.keys(r.errors), JSON.stringify(extra)).toContain(field);
		}
	});

	it('T-177: archivierte Konten nehmen keine neuen Buchungen an', () => {
		setAccountArchived(db, accounts.get('etf')!, true, anna, NOW);
		const r = parseItemForm(values({ account: accounts.get('etf')! }), cats, activeAccountIds(db));
		expect(r.errors.account).toBeDefined();
	});

	it('T-182: der 301. Posten einer Version wird abgelehnt', () => {
		const fields = parseItemForm(values(), cats, activeAccountIds(db)).fields!;
		for (let i = listItems(db, plan).length; i < LIMITS.itemsPerVersion; i++)
			createItem(db, plan, fields, anna, NOW);
		expect(createItem(db, plan, fields, anna, NOW)).toEqual({
			ok: false,
			error: 'Höchstens 300 Posten je Version.'
		});
		expect(createItem(db, crypto.randomUUID(), fields, anna, NOW)).toEqual({
			ok: false,
			error: 'Version nicht gefunden.'
		});
	});

	it('T-180: löschen und „Rückgängig“ stellt alle Felder samt Position wieder her', () => {
		const items = listItems(db, plan);
		const taschengeld = items.find((i) => i.name === 'Taschengeld')!;
		const zeitung = items.find((i) => i.name === 'Zeitung')!;
		for (const original of [taschengeld, zeitung]) {
			const del = deleteItem(db, original.id, anna, NOW);
			if (!del.ok) throw new Error(del.error);
			expect(getItem(db, original.id)).toBeNull();
			expect(db.select().from(finPlanLeg).where(eq(finPlanLeg.itemId, original.id)).all()).toEqual(
				[]
			);
			const { fields } = parseItemForm(del.deleted.values, cats, activeAccountIds(db));
			const r = createItem(db, del.deleted.planId, fields!, anna, NOW, {
				position: del.deleted.position,
				restore: true
			});
			if (!r.ok) throw new Error(r.error);
			const restored = getItem(db, r.id)!;
			expect({ ...restored, id: original.id, updatedAt: original.updatedAt }).toEqual(original);
		}
		expect(listAudit(db)[0].label).toBe('Posten „Zeitung“ wiederhergestellt');
		expect(deleteItem(db, 'weg', anna, NOW).ok).toBe(false);
		expect(
			updateItem(db, 'weg', parseItemForm(values(), cats, activeAccountIds(db)).fields!, anna, NOW)
				.ok
		).toBe(false);
	});

	it('F-W1/K-b: „Rückgängig“ über den Schlüssel des Servers, auch mit inzwischen archiviertem Konto', () => {
		const original = listItems(db, plan).find((i) => i.name === 'ETF-Sparplan')!;
		const del = deleteItem(db, original.id, anna, NOW);
		if (!del.ok) throw new Error(del.error);
		expect(setAccountArchived(db, accounts.get('etf')!, true, anna, NOW).ok).toBe(true);
		const r = restoreDeletedItem(db, del.token, anna, NOW);
		if (!r.ok) throw new Error(r.error);
		expect(getItem(db, r.id)).toMatchObject({ name: 'ETF-Sparplan', legs: original.legs });
		// Jeder Schlüssel gilt nur einmal; unbekannte und abgelaufene gar nicht.
		const gone = { ok: false, error: 'Rückgängig ist nicht mehr möglich.' };
		expect(restoreDeletedItem(db, del.token, anna, NOW)).toEqual(gone);
		expect(restoreDeletedItem(db, crypto.randomUUID(), anna, NOW)).toEqual(gone);
		const again = deleteItem(db, r.id, anna, NOW);
		if (!again.ok) throw new Error();
		expect(
			restoreDeletedItem(db, again.token, anna, new Date(NOW.getTime() + 11 * 60_000))
		).toEqual(gone);
	});

	it('Formularwerte eines Postens enthalten Jahresbetrag, Fälligkeit und Ziele', () => {
		const items = listItems(db, plan);
		expect(itemValues(items.find((i) => i.name === 'Wohngebäudeversicherung')!)).toMatchObject({
			kind: 'expense',
			amount: '762,00',
			basis: 'year',
			bookingDay: '1',
			dueMonths: [],
			to: []
		});
		expect(itemValues(items.find((i) => i.name === 'Taschengeld')!)).toMatchObject({
			amount: '50,00',
			to: [accounts.get('tom'), accounts.get('mia')],
			toAmount: ['30,00', '20,00']
		});
		expect(itemValues(items.find((i) => i.name === 'Gehalt Anna')!).account).toBe(
			accounts.get('main')
		);
	});
});

describe('Plan-Sicht', () => {
	it('rechnet die Version, die jetzt gilt, mit den Werten der Tabelle', () => {
		seedFinanceFixture(db, anna);
		const { versions, view } = loadPlanView(db, null, NOW);
		expect(versions.map((v) => v.name)).toEqual(['2027', '2026']);
		expect(view!.version.name).toBe('2026');
		expect(view!.cascade!.free).toBe(97500);
		expect(view!.columns.map((c) => c.name)).toEqual([
			'Hauptgiro',
			'Gemeinschaft',
			'Fixkosten',
			'Tagesgeld',
			'ETF-Depot',
			'Giro Tom',
			'Giro Mia'
		]);
		expect(view!.liquidity.map((l) => [l.account.name, l.result.min])).toEqual([
			['Hauptgiro', 65800]
		]);
		expect(view!.uncertain.map((i) => i.name)).toEqual(['Zeitung']);
		const next = loadPlanView(db, versions[0].id, NOW).view!;
		expect([next.month, next.cascade!.free]).toEqual(['2027-01', 92800]);
	});

	it('ohne Version keine Sicht', () => {
		expect(loadPlanView(db, null, NOW)).toEqual({ versions: [], view: null });
	});
});

describe('Freigabe mit PIN (E-3)', () => {
	let sessionId: string;
	beforeEach(async () => {
		const ben = addPerson('Ben', 'parent', await hashPin('2468'));
		anna = ben;
		sessionId = 'sitzung-1';
		db.insert(session)
			.values({ id: sessionId, personId: ben.id, expiresAt: new Date('2027-01-01') })
			.run();
	});

	it('ohne Freigabe gesperrt; richtige PIN gibt 30 Minuten frei und protokolliert', async () => {
		expect(checkFinanceUnlock(db, sessionId, NOW)).toBe(false);
		expect(await unlockFinance(db, anna, sessionId, '2468', NOW)).toEqual({ ok: true });
		expect(checkFinanceUnlock(db, sessionId, new Date(NOW.getTime() + 29 * 60_000), false)).toBe(
			true
		);
		expect(checkFinanceUnlock(db, sessionId, new Date(NOW.getTime() + FINANCE_UNLOCK_MS))).toBe(
			false
		);
		expect(listAudit(db)[0]).toMatchObject({ action: 'finance_unlock', personName: 'Ben' });
	});

	it('Nutzung verlängert die Freigabe (gleitend, höchstens einmal pro Minute geschrieben)', async () => {
		await unlockFinance(db, anna, sessionId, '2468', NOW);
		const at = (min: number) => new Date(NOW.getTime() + min * 60_000);
		expect(checkFinanceUnlock(db, sessionId, at(20))).toBe(true);
		expect(checkFinanceUnlock(db, sessionId, at(45))).toBe(true);
		expect(checkFinanceUnlock(db, sessionId, at(80))).toBe(false);
	});

	it('S-K1: Datenabrufe ohne Nutzung verlängern die Freigabe nicht', async () => {
		await unlockFinance(db, anna, sessionId, '2468', NOW);
		const at = (min: number) => new Date(NOW.getTime() + min * 60_000);
		expect(checkFinanceUnlock(db, sessionId, at(20), false)).toBe(true);
		expect(checkFinanceUnlock(db, sessionId, at(31), false)).toBe(false);
	});

	it('S-K8: Fehlversuche stehen im Protokoll, ohne die PIN', async () => {
		await unlockFinance(db, anna, sessionId, '1357', NOW);
		const entry = listAudit(db)[0];
		expect(entry).toMatchObject({
			action: 'finance_unlock_failed',
			label: 'Freigabe der Finanzen mit falscher PIN'
		});
		expect(entry.label).not.toContain('1357');
	});

	it('falsche PIN zählt zur normalen Sperre; leere PIN wird nicht geprüft', async () => {
		expect(await unlockFinance(db, anna, sessionId, '', NOW)).toMatchObject({
			ok: false,
			locked: false
		});
		let last;
		for (let i = 0; i < 5; i++) last = await unlockFinance(db, anna, sessionId, '0000', NOW);
		expect(last).toMatchObject({ ok: false, locked: true });
		expect(await unlockFinance(db, anna, sessionId, '2468', NOW)).toMatchObject({
			ok: false,
			locked: true
		});
		expect(checkFinanceUnlock(db, sessionId, NOW)).toBe(false);
	});

	it('Sperren beendet die Freigabe; eine Freigabe in der Zukunft gilt nicht', async () => {
		await unlockFinance(db, anna, sessionId, '2468', NOW);
		lockFinance(db, sessionId);
		expect(checkFinanceUnlock(db, sessionId, NOW)).toBe(false);
		await unlockFinance(db, anna, sessionId, '2468', new Date(NOW.getTime() + 3600_000));
		expect(checkFinanceUnlock(db, sessionId, NOW)).toBe(false);
		expect(checkFinanceUnlock(db, 'andere', NOW)).toBe(false);
	});
});

describe('Protokoll ohne Beträge (T-184, E-16)', () => {
	it('jede schreibende Fachfunktion erzeugt genau einen Eintrag, keiner enthält einen Betrag', () => {
		const seeded = seedFinanceFixture(db, anna);
		const count = () => db.select().from(finAudit).all().length;
		const item = listItems(db, seeded.plan2026)[0];
		const fields = parseItemForm(itemValues(item), [item.categoryId], activeAccountIds(db))
			.fields as ItemFields;
		const ops: (() => unknown)[] = [
			() => createAccount(db, accountFields('Neu'), anna, NOW),
			() => updateAccount(db, seeded.accounts.get('etf')!, accountFields('ETF'), anna, NOW),
			() => setAccountArchived(db, seeded.accounts.get('etf')!, true, anna, NOW),
			() =>
				reorderAccount(
					db,
					seeded.accounts.get('tom')!,
					seeded.accounts.get('main')!,
					null,
					anna,
					NOW
				),
			() => createCategory(db, { name: 'Reisen', stage: 'other' }, anna, NOW),
			() =>
				createVersion(
					db,
					{ name: '2030', validFrom: '2030-01', copyFrom: seeded.plan2026 },
					anna,
					NOW
				),
			() => setVersionLock(db, seeded.plan2027, true, anna, NOW),
			() => updateItem(db, item.id, fields, anna, NOW),
			() => deleteItem(db, item.id, anna, NOW)
		];
		for (const op of ops) {
			const before = count();
			op();
			expect(count()).toBe(before + 1);
		}
		const amounts = new Set(
			db
				.select()
				.from(finPlanLeg)
				.all()
				.flatMap((l) => {
					const abs = Math.abs(l.amountCents);
					return [String(abs), String(abs / 100).replace('.', ','), String(Math.floor(abs / 100))];
				})
		);
		for (const entry of listAudit(db, 10000)) {
			for (const digits of entry.label.match(/\d[\d.,]*/g) ?? []) {
				// Jahreszahlen in Versionsnamen sind erlaubt, Beträge nicht.
				if (/^20\d\d$/.test(digits)) continue;
				expect(amounts.has(digits), entry.label).toBe(false);
			}
		}
	});
});

describe('Formulare für Konto, Kategorie und Version', () => {
	it('Konto: Pflichtfelder, Längen, Art, Inhaber, Gehaltstag und Beträge', () => {
		const ok = parseAccountForm(
			form({
				name: 'Giro',
				kind: 'giro',
				ownerPersonId: anna.id,
				isMain: 'on',
				cycleStartDay: '28',
				startBalance: '-1.200,00',
				buffer: '1000'
			}),
			[anna.id]
		);
		expect(ok.fields).toMatchObject({
			isMain: true,
			cycleStartDay: 28,
			startBalanceCents: -120000,
			bufferCents: 100000,
			ownerPersonId: anna.id
		});
		expect(parseAccountForm(form({ name: 'Giro', kind: 'giro' }), []).fields).toMatchObject({
			cycleStartDay: 1,
			startBalanceCents: 0,
			ownerPersonId: null
		});
		const bad = parseAccountForm(
			form({
				name: 'x'.repeat(41),
				kind: 'iban',
				bank: 'b'.repeat(41),
				ownerPersonId: 'weg',
				cycleStartDay: '0',
				startBalance: 'x',
				buffer: '-5'
			}),
			[]
		);
		expect(bad.fields).toBeNull();
		expect(Object.keys(bad.errors).sort()).toEqual([
			'bank',
			'buffer',
			'cycleStartDay',
			'kind',
			'name',
			'ownerPersonId',
			'startBalance'
		]);
		expect(
			parseAccountForm(form({ name: 'G', kind: 'giro', buffer: 'x' }), []).errors.buffer
		).toBeDefined();
	});

	it('Kategorie und Version', () => {
		expect(parseCategoryForm(form({ name: 'Reisen' })).fields).toEqual({
			name: 'Reisen',
			stage: 'other'
		});
		expect(Object.keys(parseCategoryForm(form({ name: '', stage: 'x' })).errors)).toEqual([
			'name',
			'stage'
		]);
		expect(
			parseVersionForm(form({ name: '2027', validFrom: '2027-01', copyFrom: '' })).fields
		).toEqual({ name: '2027', validFrom: '2027-01', copyFrom: null });
		expect(
			Object.keys(parseVersionForm(form({ name: '', validFrom: '2027-13', copyFrom: 'x' })).errors)
		).toEqual(['name', 'validFrom', 'copyFrom']);
	});
});

describe('Reihenfolge beim Ziehen', () => {
	const rows = [
		{ id: 'a', position: 1 },
		{ id: 'b', position: 2 },
		{ id: 'c', position: 3 }
	];
	it('fügt ein statt zu tauschen und nummeriert bei Gleichstand neu', () => {
		expect(reorderPositions(rows, 'c', 'a', null)).toEqual([{ id: 'c', position: 0 }]);
		expect(reorderPositions(rows, 'a', null, 'c')).toEqual([{ id: 'a', position: 4 }]);
		expect(reorderPositions(rows, 'a', 'c', null)).toEqual([{ id: 'a', position: 2.5 }]);
		expect(reorderPositions(rows, 'b', null, null)).toEqual([{ id: 'b', position: 4 }]);
		expect(reorderPositions(rows, 'a', 'b', null)).toEqual([]);
		expect(reorderPositions(rows, 'a', 'a', null)).toBeNull();
		expect(reorderPositions(rows, 'x', null, null)).toBeNull();
		expect(reorderPositions(rows, 'a', null, 'x')).toBeNull();
		const same = [
			{ id: 'a', position: 1 },
			{ id: 'b', position: 1 },
			{ id: 'c', position: 2 }
		];
		expect(reorderPositions(same, 'c', 'b', null)).toEqual([
			{ id: 'a', position: 1 },
			{ id: 'c', position: 2 },
			{ id: 'b', position: 3 }
		]);
		expect(reorderPositions([{ id: 'a', position: 1 }], 'a', null, null)).toEqual([]);
	});
});

import { beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { finLoan, finLoanSpecial, finPlanItem, person } from '../db/schema.ts';
import { createTestDb } from '../auth/test-db.ts';
import type { Db } from '../auth/db-type.ts';
import { NOT_COVERED } from '../../finance/loan.ts';
import { listAudit } from './audit.ts';
import { exportSheets, loadExportData } from './export.ts';
import { seedFinanceFixture, seedLoanFixture, seedSavingsFixture } from './fixture.ts';
import { loadLoanView, loadLoanViews, loanItemsAt, loansOverview } from './loan-view.ts';
import {
	createActual,
	createLoan,
	createPeriod,
	createSpecial,
	deleteLoan,
	deleteLoanPart,
	deletedPartLabel,
	getLoan,
	listActuals,
	listLoans,
	listPeriods,
	listSpecials,
	loanItemRefs,
	loanUsage,
	restoreLoanPart,
	updateActual,
	updateLoan,
	updatePeriod,
	updateSpecial
} from './loans.ts';
import {
	LIMITS,
	isDate,
	parseActualForm,
	parseItemForm,
	parseLoanForm,
	parsePct,
	parsePeriodForm,
	parseSpecialForm,
	type LoanFields,
	type SpecialFields
} from './parse.ts';
import {
	createVersion,
	deleteItem,
	getItem,
	itemValues,
	listItems,
	restoreDeletedItem
} from './plans.ts';
import { UNDO_MS } from './undo.ts';

/** Issue #114, Stufe 3 (US-12 bis US-15, US-21, E-20): Kredite. Nur erfundene Daten. */
const NOW = new Date('2026-12-18T10:00:00Z');
const LATER = new Date('2026-12-18T10:05:00Z');
/** Ladezeitpunkt der Formulare: alles in den Tests entsteht zu NOW. */
const T = NOW.getTime();
let db: Db;
let anna: { id: string; name: string };
let ben: { id: string; name: string };

function addPerson(name: string) {
	return db
		.insert(person)
		.values({ name, kuerzel: name.slice(0, 2), farbe: '#2563eb', pinHash: 'x', role: 'parent' })
		.returning({ id: person.id, name: person.name })
		.get();
}

const loanFields = (extra: Partial<LoanFields> = {}): LoanFields => ({
	name: 'Baudarlehen',
	bank: 'Sparkasse',
	accountId: null,
	principalCents: 32_000_000,
	disbursedOn: '2023-10-01',
	firstPaymentMonth: '2023-11',
	rateMilliPct: 3800,
	paymentCents: 154_667,
	fixedUntilMonth: '2038-10',
	specialLimitBp: 500,
	convention: 'monthly_30_360',
	description: '',
	...extra
});

const monthly = (amountCents = 20_000, extra: Partial<SpecialFields> = {}): SpecialFields => ({
	kind: 'monthly',
	amountCents,
	fromMonth: '2024-01',
	toMonth: null,
	month: null,
	comment: '',
	...extra
});

function loan(extra: Partial<LoanFields> = {}): string {
	const r = createLoan(db, loanFields(extra), anna, NOW);
	if (!r.ok) throw new Error(r.error);
	return r.id;
}

function form(values: Record<string, string>): FormData {
	const f = new FormData();
	for (const [k, v] of Object.entries(values)) f.set(k, v);
	return f;
}

beforeEach(() => {
	db = createTestDb();
	anna = addPerson('Anna');
	ben = addPerson('Ben');
});

describe('Kredit anlegen, ändern, löschen (US-12, US-21)', () => {
	it('legt einen Kredit an und protokolliert ohne Beträge', () => {
		const id = loan();
		expect(getLoan(db, id)).toMatchObject({ name: 'Baudarlehen', paymentCents: 154_667 });
		const entry = listAudit(db).find((e) => e.entityId === id)!;
		expect(entry).toMatchObject({ action: 'create', entity: 'loan' });
		expect(entry.label).toBe('Kredit „Baudarlehen“ angelegt');
		expect(entry.label).not.toMatch(/\d{3}/);
	});

	it('T-182: der 21. Kredit wird abgelehnt', () => {
		for (let i = 0; i < LIMITS.loans; i++) loan({ name: `K${i}` });
		const r = createLoan(db, loanFields(), anna, NOW);
		expect(r).toMatchObject({ ok: false, error: 'Höchstens 20 Kredite.' });
		expect(listLoans(db)).toHaveLength(20);
	});

	it('ein unbekanntes Konto wird abgelehnt', () => {
		const r = createLoan(db, loanFields({ accountId: crypto.randomUUID() }), anna, NOW);
		expect(r).toMatchObject({ ok: false, field: 'accountId' });
	});

	it('ändern nur mit aktuellem Ladezeitpunkt (Konfliktprüfung)', () => {
		const id = loan();
		const stale = updateLoan(db, id, loanFields({ name: 'Neu' }), 1, ben, LATER);
		expect(stale).toMatchObject({ ok: false, field: 'form' });
		expect(updateLoan(db, id, loanFields(), null, ben, LATER).ok).toBe(false);
		const ok = updateLoan(db, id, loanFields({ name: 'Neu' }), NOW.getTime(), ben, LATER);
		expect(ok.ok).toBe(true);
		expect(getLoan(db, id)!.name).toBe('Neu');
		expect(updateLoan(db, 'weg', loanFields(), 0, ben).ok).toBe(false);
	});

	it('die erste Rate darf nicht hinter einen Abschnitt rutschen', () => {
		const id = loan();
		createPeriod(
			db,
			id,
			{ fromMonth: '2038-11', rateMilliPct: 4500, paymentCents: 120_000 },
			anna,
			NOW
		);
		const r = updateLoan(
			db,
			id,
			loanFields({ firstPaymentMonth: '2039-01' }),
			NOW.getTime(),
			anna,
			LATER
		);
		expect(r).toMatchObject({ ok: false, field: 'firstPaymentMonth' });
	});

	it('löschen nimmt Sondertilgungen, Abschnitte und Bankstände mit, Posten verlieren nur den Verweis', () => {
		const seeded = seedFinanceFixture(db, anna, new Map(), NOW);
		const id = seedLoanFixture(db, anna, seeded, NOW);
		createPeriod(
			db,
			id,
			{ fromMonth: '2038-11', rateMilliPct: 4500, paymentCents: 120_000 },
			anna,
			NOW
		);
		expect(loanUsage(db, id)).toEqual({ periods: 1, specials: 1, actuals: 1, items: 4 });
		expect(deleteLoan(db, id, T, ben, LATER).ok).toBe(true);
		expect(getLoan(db, id)).toBeNull();
		expect(listSpecials(db)).toEqual([]);
		expect(listPeriods(db)).toEqual([]);
		expect(listActuals(db)).toEqual([]);
		const items = db.select().from(finPlanItem).all();
		expect(items.filter((i) => i.loanId !== null || i.loanPart !== null)).toEqual([]);
		expect(items.some((i) => i.name === 'Kreditrate Baudarlehen')).toBe(true);
		expect(listAudit(db)[0]).toMatchObject({
			action: 'delete',
			label: 'Kredit „Baudarlehen“ gelöscht'
		});
		expect(deleteLoan(db, id, T, ben).ok).toBe(false);
	});
});

describe('Sondertilgungen, Abschnitte und Bankstände', () => {
	it('T-182: die 101. Sondertilgung wird abgelehnt', () => {
		const id = loan();
		for (let i = 0; i < LIMITS.specialsPerLoan; i++) {
			const r = createSpecial(db, id, monthly(100), anna, NOW);
			expect(r.ok).toBe(true);
		}
		expect(createSpecial(db, id, monthly(100), anna, NOW)).toMatchObject({
			ok: false,
			error: 'Höchstens 100 Sondertilgungen je Kredit.'
		});
		expect(createSpecial(db, 'weg', monthly(), anna, NOW).ok).toBe(false);
	});

	it('Sondertilgung ändern mit Konfliktprüfung', () => {
		const id = loan();
		const s = createSpecial(db, id, monthly(), anna, NOW);
		if (!s.ok) throw new Error();
		expect(updateSpecial(db, s.id, monthly(25_000), 5, ben, LATER).ok).toBe(false);
		expect(updateSpecial(db, s.id, monthly(25_000), NOW.getTime(), ben, LATER).ok).toBe(true);
		expect(listSpecials(db, id)[0].amountCents).toBe(25_000);
		expect(updateSpecial(db, 'weg', monthly(), 0, ben).ok).toBe(false);
	});

	it('Abschnitte beginnen nach der ersten Rate, je Monat einer, höchstens 20', () => {
		const id = loan();
		const p = (fromMonth: string) => ({ fromMonth, rateMilliPct: 4500, paymentCents: 120_000 });
		expect(createPeriod(db, id, p('2023-11'), anna, NOW)).toMatchObject({
			ok: false,
			field: 'fromMonth'
		});
		const first = createPeriod(db, id, p('2038-11'), anna, NOW);
		expect(first.ok).toBe(true);
		expect(createPeriod(db, id, p('2038-11'), anna, NOW)).toMatchObject({
			ok: false,
			error: 'Ab diesem Monat gibt es schon einen Abschnitt.'
		});
		for (let i = 1; i < LIMITS.periodsPerLoan; i++) {
			expect(createPeriod(db, id, p(`${2040 + i}-01`), anna, NOW).ok).toBe(true);
		}
		expect(createPeriod(db, id, p('2099-01'), anna, NOW).ok).toBe(false);
		expect(createPeriod(db, 'weg', p('2040-01'), anna, NOW).ok).toBe(false);
		if (!first.ok) throw new Error();
		expect(updatePeriod(db, first.id, p('2041-01'), NOW.getTime(), anna, LATER).ok).toBe(false);
		expect(updatePeriod(db, first.id, p('2039-01'), 1, anna, LATER).ok).toBe(false);
		expect(updatePeriod(db, first.id, p('2039-01'), NOW.getTime(), anna, LATER).ok).toBe(true);
		expect(updatePeriod(db, 'weg', p('2039-01'), 0, anna).ok).toBe(false);
	});

	it('Restschuld laut Bank: ein Eintrag je Tag, Abweichung zum Plan (US-15)', () => {
		const id = loan();
		createSpecial(db, id, monthly(), anna, NOW);
		const a = createActual(
			db,
			id,
			{ date: '2025-12-31', residualCents: 30_059_200, comment: 'Auszug' },
			anna,
			NOW
		);
		expect(a.ok).toBe(true);
		expect(
			createActual(db, id, { date: '2025-12-31', residualCents: 1, comment: '' }, anna, NOW)
		).toMatchObject({ ok: false, field: 'date' });
		const v = loadLoanView(db, getLoan(db, id)!, NOW);
		expect(v.actuals[0]).toMatchObject({ planCents: 30_059_127, deviation: 73 });
		if (!a.ok) throw new Error();
		const b = createActual(
			db,
			id,
			{ date: '2024-12-31', residualCents: 1, comment: '' },
			anna,
			NOW
		);
		expect(b.ok).toBe(true);
		const fields = { date: '2024-12-31', residualCents: 2, comment: '' };
		expect(updateActual(db, a.id, fields, NOW.getTime(), anna, LATER)).toMatchObject({
			ok: false,
			field: 'date'
		});
		expect(updateActual(db, a.id, { ...fields, date: '2025-12-30' }, 9, anna, LATER).ok).toBe(
			false
		);
		expect(
			updateActual(db, a.id, { ...fields, date: '2025-12-30' }, NOW.getTime(), anna, LATER).ok
		).toBe(true);
		expect(updateActual(db, 'weg', fields, 0, anna).ok).toBe(false);
		expect(createActual(db, 'weg', fields, anna).ok).toBe(false);
	});

	it('T-182: höchstens 100 Bankstände je Kredit', () => {
		const id = loan();
		for (let i = 0; i < LIMITS.actualsPerLoan; i++) {
			const day = new Date(Date.UTC(2024, 0, 1 + i)).toISOString().slice(0, 10);
			createActual(db, id, { date: day, residualCents: 1, comment: '' }, anna, NOW);
		}
		expect(
			createActual(db, id, { date: '2030-01-01', residualCents: 1, comment: '' }, anna, NOW).ok
		).toBe(false);
	});

	it('US-21: löschen sofort, Rückgängig nur für dieselbe Person und denselben Kredit', () => {
		const id = loan();
		const other = loan({ name: 'Zweiter' });
		const s = createSpecial(db, id, monthly(), anna, NOW);
		if (!s.ok) throw new Error();
		expect(deleteLoanPart(db, 'loan_special', s.id, other, T, anna, NOW).ok).toBe(false);
		const del = deleteLoanPart(db, 'loan_special', s.id, id, T, anna, NOW);
		if (!del.ok) throw new Error();
		expect(del.label).toBe('Sondertilgung ab 01/2024');
		expect(deletedPartLabel(db, 'loan_special', del.token, id, anna, NOW)).toBe(del.label);
		expect(deletedPartLabel(db, 'loan_special', del.token, id, ben, NOW)).toBeNull();
		expect(deletedPartLabel(db, 'loan_special', del.token, other, anna, NOW)).toBeNull();
		expect(listSpecials(db, id)).toEqual([]);
		expect(restoreLoanPart(db, 'loan_special', del.token, id, ben, NOW).ok).toBe(false);
		expect(restoreLoanPart(db, 'loan_special', del.token, other, anna, NOW).ok).toBe(false);
		expect(restoreLoanPart(db, 'loan_period', del.token, id, anna, NOW).ok).toBe(false);
		const later = new Date(NOW.getTime() + UNDO_MS + 1);
		expect(restoreLoanPart(db, 'loan_special', del.token, id, anna, later).ok).toBe(false);
		expect(restoreLoanPart(db, 'loan_special', del.token, id, anna, NOW).ok).toBe(true);
		expect(listSpecials(db, id)[0]).toMatchObject({ id: s.id, amountCents: 20_000 });
		// Jeder Schlüssel gilt einmal.
		expect(restoreLoanPart(db, 'loan_special', del.token, id, anna, NOW).ok).toBe(false);
		expect(listAudit(db)[0]).toMatchObject({ action: 'restore', entity: 'loan_special' });
	});

	it('Rückgängig bei Abschnitt und Bankstand prüft belegte Monate und Tage; ohne Kredit nicht', () => {
		const id = loan();
		const p = createPeriod(
			db,
			id,
			{ fromMonth: '2038-11', rateMilliPct: 4500, paymentCents: 120_000 },
			anna,
			NOW
		);
		const a = createActual(
			db,
			id,
			{ date: '2025-12-31', residualCents: 1, comment: '' },
			anna,
			NOW
		);
		if (!p.ok || !a.ok) throw new Error();
		const dp = deleteLoanPart(db, 'loan_period', p.id, id, T, anna, NOW);
		const da = deleteLoanPart(db, 'loan_actual', a.id, id, T, anna, NOW);
		if (!dp.ok || !da.ok) throw new Error();
		expect(da.label).toBe('Restschuld laut Bank 31.12.2025');
		createPeriod(
			db,
			id,
			{ fromMonth: '2038-11', rateMilliPct: 4000, paymentCents: 120_000 },
			anna,
			NOW
		);
		createActual(db, id, { date: '2025-12-31', residualCents: 2, comment: '' }, anna, NOW);
		expect(restoreLoanPart(db, 'loan_period', dp.token, id, anna, NOW).ok).toBe(false);
		expect(restoreLoanPart(db, 'loan_actual', da.token, id, anna, NOW).ok).toBe(false);
		db.delete(finLoan).where(eq(finLoan.id, id)).run();
		expect(restoreLoanPart(db, 'loan_period', dp.token, id, anna, NOW)).toMatchObject({
			ok: false,
			error: 'Den Kredit gibt es nicht mehr.'
		});
		expect(deleteLoanPart(db, 'loan_actual', 'weg', id, T, anna, NOW).ok).toBe(false);
	});

	it('Rückgängig mit gelöschter Person lässt den Bearbeiter leer und hält die Obergrenze ein', () => {
		const id = loan();
		const s = createSpecial(db, id, monthly(), ben, NOW);
		if (!s.ok) throw new Error();
		const del = deleteLoanPart(db, 'loan_special', s.id, id, T, anna, NOW);
		if (!del.ok) throw new Error();
		db.delete(person).where(eq(person.id, ben.id)).run();
		expect(restoreLoanPart(db, 'loan_special', del.token, id, anna, NOW).ok).toBe(true);
		expect(
			db.select().from(finLoanSpecial).where(eq(finLoanSpecial.id, s.id)).get()!.updatedBy
		).toBeNull();
		const del2 = deleteLoanPart(db, 'loan_special', s.id, id, T, anna, NOW);
		if (!del2.ok) throw new Error();
		for (let i = 0; i < LIMITS.specialsPerLoan; i++) createSpecial(db, id, monthly(1), anna, NOW);
		expect(restoreLoanPart(db, 'loan_special', del2.token, id, anna, NOW).ok).toBe(false);
	});
});

describe('Review: Konflikte beim Löschen, Plan rechnet durch, Sondertilgung im Zeitraum', () => {
	it('S2: Löschen nur mit aktuellem Ladezeitpunkt – Kredit und Teile', () => {
		const id = loan();
		const s = createSpecial(db, id, monthly(), anna, NOW);
		if (!s.ok) throw new Error();
		const stale = deleteLoanPart(db, 'loan_special', s.id, id, T - 1, anna, NOW);
		expect(stale).toMatchObject({ ok: false, conflict: true });
		expect(deleteLoanPart(db, 'loan_special', s.id, id, null, anna, NOW).ok).toBe(false);
		expect(listSpecials(db, id)).toHaveLength(1);
		expect(deleteLoan(db, id, T - 1, anna, NOW)).toMatchObject({ ok: false, field: 'form' });
		expect(deleteLoan(db, id, null, anna, NOW).ok).toBe(false);
		expect(getLoan(db, id)).not.toBeNull();
		expect(deleteLoan(db, id, T, anna, NOW).ok).toBe(true);
	});

	it('F4: einmalige Sondertilgung heißt im Toast „Sondertilgung 03/2027“, ohne „ab“', () => {
		const id = loan();
		const s = createSpecial(
			db,
			id,
			monthly(100_000, { kind: 'once', fromMonth: '2027-03' }),
			anna,
			NOW
		);
		if (!s.ok) throw new Error();
		const del = deleteLoanPart(db, 'loan_special', s.id, id, T, anna, NOW);
		expect(del).toMatchObject({ ok: true, label: 'Sondertilgung 03/2027' });
		expect(listAudit(db)[0].label).toBe('Kredit „Baudarlehen“: Sondertilgung 03/2027 gelöscht');
	});

	it('F3: Kredit, dessen Rate die Zinsen nicht deckt oder der über 50 Jahre läuft, wird abgewiesen', () => {
		expect(createLoan(db, loanFields({ paymentCents: 101_334 }), anna, NOW)).toMatchObject({
			ok: false,
			field: 'payment',
			error: 'Der Kredit läuft länger als 50 Jahre.'
		});
		const id = loan();
		createPeriod(
			db,
			id,
			{ fromMonth: '2038-11', rateMilliPct: 4500, paymentCents: 120_000 },
			anna,
			NOW
		);
		expect(updateLoan(db, id, loanFields({ paymentCents: 101_334 }), T, anna, LATER)).toMatchObject(
			{
				ok: false,
				field: 'payment'
			}
		);
		// Ein späterer Abschnitt mit zu kleiner Rate wird schon beim Speichern abgewiesen.
		const r = updateLoan(db, id, loanFields({ paymentCents: 160_000 }), T, anna, LATER);
		expect(r.ok).toBe(true);
		const p2 = createPeriod(
			db,
			id,
			{ fromMonth: '2040-01', rateMilliPct: 9000, paymentCents: 50_000 },
			anna,
			LATER
		);
		expect(p2).toMatchObject({
			ok: false,
			field: 'payment',
			error: 'Die Rate deckt ab 01/2040 die Zinsen nicht.'
		});
		const p = listPeriods(db, id)[0];
		expect(
			updatePeriod(
				db,
				p.id,
				{ fromMonth: '2038-11', rateMilliPct: 4500, paymentCents: 100 },
				p.updatedAt.getTime(),
				anna,
				LATER
			)
		).toMatchObject({ ok: false, field: 'payment' });
	});

	it('F10: einmalige Sondertilgung vor der ersten Rate oder nach der letzten wird abgewiesen', () => {
		const id = loan();
		const once = (fromMonth: string) => monthly(100_000, { kind: 'once', fromMonth });
		expect(createSpecial(db, id, once('2023-10'), anna, NOW)).toMatchObject({
			ok: false,
			field: 'fromMonth',
			error: 'Die erste Rate ist erst 11/2023.'
		});
		expect(createSpecial(db, id, once('2052-01'), anna, NOW)).toMatchObject({
			ok: false,
			field: 'fromMonth',
			error: 'Laut Plan ist der Kredit 11/2051 schon getilgt.'
		});
		// Regelmäßige dürfen früher beginnen.
		expect(createSpecial(db, id, monthly(100, { fromMonth: '2023-01' }), anna, NOW).ok).toBe(true);
		const ok = createSpecial(db, id, once('2030-06'), anna, NOW);
		if (!ok.ok) throw new Error();
		expect(updateSpecial(db, ok.id, once('2099-01'), T, anna, LATER)).toMatchObject({
			ok: false,
			field: 'fromMonth'
		});
	});
});

describe('Formulare (US-12, US-14, US-15)', () => {
	const loanForm = (extra: Record<string, string> = {}) =>
		form({
			name: 'Baudarlehen',
			principal: '320.000',
			firstPaymentMonth: '2023-11',
			ratePct: '3,8',
			paymentMode: 'rate',
			payment: '1.546,67',
			specialLimitPct: '5',
			fixedUntil: '2038-10',
			disbursedOn: '2023-10-01',
			...extra
		});

	it('liest Rate, Zins mit drei Nachkommastellen und Sondertilgungsrecht', () => {
		const { fields, errors } = parseLoanForm(loanForm(), []);
		expect(errors).toEqual({});
		expect(fields).toMatchObject({
			principalCents: 32_000_000,
			rateMilliPct: 3800,
			paymentCents: 154_667,
			specialLimitBp: 500,
			disbursedOn: '2023-10-01',
			convention: 'monthly_30_360',
			accountId: null
		});
		expect(parseLoanForm(loanForm({ ratePct: '3,875 %' }), []).fields!.rateMilliPct).toBe(3875);
	});

	it('T-139: anfängliche Tilgung 2 % wird zur Rate 1.546,67 €', () => {
		const { fields } = parseLoanForm(
			loanForm({ paymentMode: 'repayment', payment: '', repaymentPct: '2' }),
			[]
		);
		expect(fields!.paymentCents).toBe(154_667);
	});

	it('S1: eine Rate von 0 € wird nie gespeichert (0 % Zins, winzige Tilgung)', () => {
		const r = parseLoanForm(
			loanForm({ ratePct: '0', paymentMode: 'repayment', repaymentPct: '0,001', principal: '100' }),
			[]
		);
		expect(r.fields).toBeNull();
		expect(r.errors.repaymentPct).toBe('Die Rate wäre 0 €. Bitte mehr Tilgung eingeben.');
	});

	it('F10: Auszahlung nach dem Monat der ersten Rate ist ein Fehler', () => {
		expect(parseLoanForm(loanForm({ disbursedOn: '2023-12-01' }), []).errors.disbursedOn).toBe(
			'Die Auszahlung liegt nach der ersten Rate.'
		);
		expect(parseLoanForm(loanForm({ disbursedOn: '2023-11-30' }), []).errors).toEqual({});
	});

	it('T-137: eine Rate, die die Zinsen nicht deckt, ist ein Fehler am Feld', () => {
		expect(parseLoanForm(loanForm({ payment: '1.013,33' }), []).errors.payment).toBe(NOT_COVERED);
	});

	it('meldet fehlende und falsche Felder einzeln', () => {
		const { fields, errors } = parseLoanForm(
			form({
				name: '',
				principal: '-5',
				firstPaymentMonth: '2023-13',
				ratePct: '25',
				paymentMode: 'rate',
				payment: 'x',
				fixedUntil: '2020-01',
				specialLimitPct: '5,555',
				disbursedOn: '2023-02-30',
				accountId: crypto.randomUUID(),
				convention: 'act_360',
				loaded: 'abc'
			}),
			[]
		);
		expect(fields).toBeNull();
		expect(Object.keys(errors).sort()).toEqual(
			[
				'accountId',
				'convention',
				'disbursedOn',
				'firstPaymentMonth',
				'form',
				'name',
				'payment',
				'principal',
				'ratePct',
				'specialLimitPct'
			].sort()
		);
		const more = parseLoanForm(
			loanForm({ principal: '', ratePct: '', fixedUntil: '2023-01', paymentMode: 'x' }),
			[]
		).errors;
		expect(more).toMatchObject({
			principal: 'Bitte den Darlehensbetrag eingeben.',
			ratePct: 'Bitte den Sollzins eingeben.',
			fixedUntil: 'Die Zinsbindung endet vor der ersten Rate.',
			paymentMode: 'Bitte Rate oder anfängliche Tilgung wählen.'
		});
		expect(parseLoanForm(loanForm({ payment: '' }), []).errors.payment).toBeDefined();
		expect(parseLoanForm(loanForm({ payment: '0' }), []).errors.payment).toBeDefined();
		expect(parseLoanForm(loanForm({ principal: '0' }), []).errors.principal).toBeDefined();
		expect(parseLoanForm(loanForm({ fixedUntil: 'x' }), []).errors.fixedUntil).toBeDefined();
		const rep = (v: string) =>
			parseLoanForm(loanForm({ paymentMode: 'repayment', repaymentPct: v }), []).errors
				.repaymentPct;
		expect(rep('')).toBe('Bitte die anfängliche Tilgung eingeben.');
		expect(rep('abc')).toBeDefined();
		expect(rep('0')).toBe('Bitte eine Tilgung über 0 eingeben.');
	});

	it('Prozent und Datum', () => {
		expect(parsePct('3,8', 3, 20)).toEqual({ ok: true, value: 3800 });
		expect(parsePct('3.875', 3, 20)).toEqual({ ok: true, value: 3875 });
		expect(parsePct('100', 2, 100)).toEqual({ ok: true, value: 10_000 });
		expect(parsePct('-1', 3, 20).ok).toBe(false);
		expect(parsePct('21', 3, 20)).toEqual({ ok: false, error: 'Höchstens 20 %.' });
		expect(isDate('2024-02-29')).toBe(true);
		expect(isDate('2023-02-29')).toBe(false);
		expect(isDate('1980-01-01')).toBe(false);
		expect(isDate('2024-1-1')).toBe(false);
	});

	it('Sondertilgung: monatlich, jährlich (Monat aus „Ab“), einmalig ohne Ende', () => {
		const m = parseSpecialForm(form({ kind: 'monthly', amount: '200', fromMonth: '2024-01' }));
		expect(m.fields).toEqual({
			kind: 'monthly',
			amountCents: 20_000,
			fromMonth: '2024-01',
			toMonth: null,
			month: null,
			comment: ''
		});
		const y = parseSpecialForm(form({ kind: 'yearly', amount: '5.000', fromMonth: '2024-12' }));
		expect(y.fields!.month).toBe(12);
		const y2 = parseSpecialForm(
			form({
				kind: 'yearly',
				amount: '5.000',
				fromMonth: '2024-01',
				month: '6',
				toMonth: '2030-06'
			})
		);
		expect(y2.fields).toMatchObject({ month: 6, toMonth: '2030-06' });
		const o = parseSpecialForm(
			form({
				kind: 'once',
				amount: '10.000',
				fromMonth: '2027-03',
				toMonth: '2030-01',
				loaded: '5'
			})
		);
		expect(o.fields!.toMonth).toBeNull();
		expect(o.loadedAt).toBe(5);
		const bad = parseSpecialForm(
			form({ kind: 'oft', amount: '0', fromMonth: 'x', toMonth: 'y', comment: 'x'.repeat(501) })
		);
		expect(Object.keys(bad.errors).sort()).toEqual([
			'amount',
			'comment',
			'fromMonth',
			'kind',
			'toMonth'
		]);
		expect(
			parseSpecialForm(
				form({ kind: 'monthly', amount: '', fromMonth: '2024-05', toMonth: '2024-01' })
			).errors
		).toMatchObject({
			amount: 'Bitte einen Betrag eingeben.',
			toMonth: 'Das Ende liegt vor dem Beginn.'
		});
		expect(
			parseSpecialForm(form({ kind: 'yearly', amount: '1', fromMonth: 'x', month: '13' })).errors
				.month
		).toBeDefined();
		expect(
			parseSpecialForm(form({ amount: 'abc', fromMonth: '2024-01' })).errors.amount
		).toBeDefined();
	});

	it('Abschnitt und Restschuld laut Bank', () => {
		expect(
			parsePeriodForm(form({ fromMonth: '2038-11', ratePct: '4,5', payment: '1.200' })).fields
		).toEqual({ fromMonth: '2038-11', rateMilliPct: 4500, paymentCents: 120_000 });
		const bad = parsePeriodForm(form({ fromMonth: '', ratePct: '', payment: '' }));
		expect(Object.keys(bad.errors).sort()).toEqual(['fromMonth', 'payment', 'ratePct']);
		expect(
			parsePeriodForm(form({ fromMonth: '2038-11', ratePct: 'x', payment: '-1' })).fields
		).toBeNull();
		expect(
			parsePeriodForm(form({ fromMonth: '2038-11', ratePct: '1', payment: 'x' })).errors.payment
		).toBeDefined();
		expect(
			parseActualForm(form({ date: '2025-12-31', residual: '300.591,27', comment: 'Auszug' }))
				.fields
		).toEqual({ date: '2025-12-31', residualCents: 30_059_127, comment: 'Auszug' });
		expect(Object.keys(parseActualForm(form({ date: 'x', residual: '' })).errors).sort()).toEqual([
			'date',
			'residual'
		]);
		expect(parseActualForm(form({ date: '2025-12-31', residual: '-1' })).errors.residual).toBe(
			'Die Restschuld kann nicht negativ sein.'
		);
		expect(
			parseActualForm(form({ date: '2025-12-31', residual: 'x' })).errors.residual
		).toBeDefined();
	});
});

describe('Plan und Kredit (E-20, E-23c)', () => {
	it('T-142: Plan-Posten 200 € mit Verweis und Kredit-Sondertilgung 250 € → Hinweis', () => {
		const seeded = seedFinanceFixture(db, anna, new Map(), NOW);
		const id = seedLoanFixture(db, anna, seeded, NOW);
		const lines = () => loadLoanView(db, getLoan(db, id)!, NOW).planLines;
		expect(lines().map((l) => [l.part, l.planCents, l.loanCents, l.differs])).toEqual([
			['payment', 154_667, 154_667, false],
			['special', 20_000, 20_000, false]
		]);
		const special = listSpecials(db, id)[0];
		updateSpecial(db, special.id, monthly(25_000), special.updatedAt.getTime(), anna, LATER);
		expect(lines().find((l) => l.part === 'special')).toMatchObject({
			planCents: 20_000,
			loanCents: 25_000,
			differs: true,
			items: ['Sondertilgung monatlich']
		});
		expect(loansOverview(loadLoanViews(db, NOW))[0]).toMatchObject({
			name: 'Baudarlehen',
			planDiffers: true
		});
	});

	it('Kennzahlen des Beispielkredits wie im Mockup (Bild 10)', () => {
		const seeded = seedFinanceFixture(db, anna, new Map(), NOW);
		const id = seedLoanFixture(db, anna, seeded, NOW);
		const v = loadLoanView(db, getLoan(db, id)!, NOW);
		expect(v.month).toBe('2026-12');
		expect(v.comparison).toMatchObject({
			with: { currentResidual: 29_170_875, fixedEndResidual: 14_315_659, debtFreeMonth: '2046-10' },
			without: { fixedEndResidual: 19_087_495, debtFreeMonth: '2051-11' },
			interestSaved: 4_084_646
		});
		expect(v.actuals[0]).toMatchObject({ residualCents: 30_059_127, deviation: 0 });
		expect(v.limitCents).toBe(1_600_000);
		expect(v.years.find((y) => y.year === 2026)!.specialOverLimit).toBe(false);
	});

	it('Verweise gelten nur in der geltenden Version und nur für gültige Posten', () => {
		const seeded = seedFinanceFixture(db, anna, new Map(), NOW);
		const id = seedLoanFixture(db, anna, seeded, NOW);
		expect(loanItemsAt(db, '2026-12', NOW).get(id)).toHaveLength(2);
		expect(loanItemsAt(db, '2027-05', NOW).get(id)).toHaveLength(2);
		expect(loanItemsAt(db, '2020-01', NOW).size).toBe(0);
		expect(loanItemRefs(db)).toHaveLength(4);
	});

	it('Posten-Formular: unbekannter Kredit ist ein Fehler, Teil nur Rate oder Sondertilgung', () => {
		const seeded = seedFinanceFixture(db, anna, new Map(), NOW);
		const id = loan();
		const item = listItems(db, seeded.plan2026).find((i) => i.name === 'Kreditrate Baudarlehen')!;
		const values = itemValues(getItem(db, item.id)!);
		const accounts = item.legs.map((l) => l.accountId);
		expect(values).toMatchObject({ loan: '', loanPart: 'payment' });
		const ok = parseItemForm(
			{ ...values, loan: id, loanPart: 'payment' },
			[item.categoryId],
			accounts,
			[id]
		);
		expect(ok.fields).toMatchObject({ loanId: id, loanPart: 'payment' });
		const none = parseItemForm(values, [item.categoryId], accounts, [id]);
		expect(none.fields).toMatchObject({ loanId: null, loanPart: null });
		expect(
			parseItemForm({ ...values, loan: crypto.randomUUID() }, [item.categoryId], accounts, [id])
				.errors.loan
		).toBe('Bitte einen Kredit wählen.');
		expect(
			parseItemForm({ ...values, loan: id, loanPart: 'zins' }, [item.categoryId], accounts, [id])
				.errors.loanPart
		).toBeDefined();
	});

	it('Kopie einer Version behält den Verweis; Rückgängig nach gelöschtem Kredit ohne Verweis', () => {
		const seeded = seedFinanceFixture(db, anna, new Map(), NOW);
		const id = seedLoanFixture(db, anna, seeded, NOW);
		const copy = createVersion(
			db,
			{ name: '2028', validFrom: '2028-01', copyFrom: seeded.plan2027 },
			anna,
			NOW
		);
		if (!copy.ok) throw new Error(copy.error);
		const copied = listItems(db, copy.id).filter((i) => i.loanId === id);
		expect(copied.map((i) => i.loanPart).sort()).toEqual(['payment', 'special']);
		const del = deleteItem(db, copied[0].id, anna, NOW);
		if (!del.ok) throw new Error(del.error);
		deleteLoan(db, id, T, anna, NOW);
		const restored = restoreDeletedItem(db, del.token, anna, NOW);
		if (!restored.ok) throw new Error(restored.error);
		expect(getItem(db, restored.id)).toMatchObject({ loanId: null, loanPart: null });
	});
});

describe('Export (US-19, T-196, T-197)', () => {
	it('je Kredit Eckdaten, Sondertilgungen und Tilgungsplan; Summen aus loan.ts', () => {
		const seeded = seedFinanceFixture(db, anna, new Map(), NOW);
		seedSavingsFixture(db, anna, seeded, NOW);
		const id = seedLoanFixture(db, anna, seeded, NOW);
		createSpecial(
			db,
			id,
			monthly(500_000, { kind: 'once', fromMonth: '2030-06', comment: 'Erbe' }),
			anna,
			NOW
		);
		const data = loadExportData(db, new Map(), NOW);
		const sheets = exportSheets(data);
		const names = sheets.map((s) => s.name);
		expect(names).toEqual(
			expect.arrayContaining(['Kredite', 'Kreditdetails', 'Tilgung Baudarlehen'])
		);
		expect(names.indexOf('Kredite')).toBeLessThan(names.indexOf('Protokoll'));
		const loans = sheets.find((s) => s.name === 'Kredite')!;
		expect(loans.rows).toHaveLength(2);
		const v = data.loans[0];
		const row = loans.rows[1];
		expect(row[0]).toBe('Baudarlehen');
		expect(row[6]).toEqual({ pct: 0.038, precise: true });
		expect(row[11]).toEqual({ euro: v.comparison!.with.currentResidual });
		expect(row[17]).toEqual({ euro: v.comparison!.with.totalInterest });
		expect(row[19]).toEqual({ euro: v.comparison!.interestSaved });
		// T-196: jede Sondertilgung genau einmal, dazu der Bankstand.
		const details = sheets.find((s) => s.name === 'Kreditdetails')!;
		const specials = details.rows.filter(
			(r) => typeof r[1] === 'string' && r[1].startsWith('Sondertilgung')
		);
		expect(specials).toHaveLength(listSpecials(db).length);
		expect(details.rows.filter((r) => r[1] === 'Restschuld laut Bank')).toHaveLength(1);
		// T-197: Tilgungsplan mit allen Monaten, Summe = Rechnung.
		const schedule = sheets.find((s) => s.name === 'Tilgung Baudarlehen')!;
		expect(schedule.rows.length).toBe(1 + v.plan.rows.length + 2);
		const total = schedule.rows.at(-1)!;
		expect(total[3]).toEqual({ euro: v.plan.rows.reduce((s, r) => s + r.interest, 0), bold: true });
		expect(total[4]).toEqual({
			euro: v.plan.rows.reduce((s, r) => s + r.principal, 0),
			bold: true
		});
	});

	it('ohne Kredite keine Kreditblätter; ein fehlerhafter Plan steht als Hinweis', () => {
		expect(exportSheets(loadExportData(db, new Map(), NOW)).some((s) => s.name === 'Kredite')).toBe(
			false
		);
		// Älterer Datenstand: Heute ließe sich so ein Kredit nicht mehr speichern (F3).
		const ewig = loan({ name: 'Ewig' });
		db.update(finLoan).set({ paymentCents: 101_334 }).where(eq(finLoan.id, ewig)).run();
		const sheets = exportSheets(loadExportData(db, new Map(), NOW));
		const loans = sheets.find((s) => s.name === 'Kredite')!;
		expect(loans.rows[1][20]).toContain('50 Jahre');
		expect(sheets.find((s) => s.name === 'Tilgung Ewig')!.rows.at(-1)![0]).toContain('50 Jahre');
	});
});

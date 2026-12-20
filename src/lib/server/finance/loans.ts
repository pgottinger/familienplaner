/**
 * Kredite (Issue #114, Stufe 3, US-12 bis US-15): Eckdaten, Abschnitte (Anschlussfinanzierung),
 * Sondertilgungen und Restschuld laut Bank. Gespeichert werden nur die Eingaben, den
 * Tilgungsplan rechnet `src/lib/finance/loan.ts`. Ändern mit Konfliktprüfung (veraltetes
 * Formular wird abgelehnt); Kredit löschen mit Rückfrage, Sondertilgungen, Abschnitte und
 * Bankstände sofort mit „Rückgängig“ (US-21). Protokoll ohne Beträge (E-16).
 */
import { and, asc, count, eq, ne } from 'drizzle-orm';
import { monthShort } from '../../finance/months.ts';
import {
	amortize,
	LOAN_CONVENTIONS,
	NOT_COVERED,
	SPECIAL_KINDS,
	type LoanConvention,
	type LoanPeriod,
	type LoanSpecial,
	type LoanTerms,
	type SpecialKind
} from '../../finance/loan.ts';
import {
	finAccount,
	finLoan,
	finLoanActual,
	finLoanPeriod,
	finLoanSpecial,
	finPlanItem
} from '../db/schema.ts';
import type { Db } from '../auth/db-type.ts';
import { writeAudit, type Actor } from './audit.ts';
import {
	LIMITS,
	type ActualFields,
	type LoanFields,
	type PeriodFields,
	type SpecialFields
} from './parse.ts';
import { personOrNull } from './savings-plans.ts';
import { forgetUndo, peekUndo, rememberUndo } from './undo.ts';

export interface Loan extends LoanTerms {
	id: string;
	name: string;
	bank: string;
	accountId: string | null;
	disbursedOn: string | null;
	description: string;
	updatedAt: Date;
}

export interface Period extends LoanPeriod {
	id: string;
	loanId: string;
	updatedAt: Date;
}

export interface Special extends LoanSpecial {
	id: string;
	loanId: string;
	comment: string;
	updatedAt: Date;
}

export interface Actual {
	id: string;
	loanId: string;
	date: string;
	residualCents: number;
	comment: string;
	updatedAt: Date;
}

export type LoanResult = { ok: true; id: string } | { ok: false; error: string; field?: string };

const CONFLICT =
	'Inzwischen von jemand anderem geändert. Bitte die Seite neu laden und noch einmal versuchen.';
const UNDO_GONE = 'Rückgängig ist nicht mehr möglich.';

type Problem = { ok: false; error: string; field: string };

/**
 * Rechnet der Tilgungsplan mit diesen Eingaben durch? Sonst Fehler am Feld (T-137): Rate
 * deckt die Zinsen nicht – auch erst später, etwa nach einem Abschnitt – oder mehr als
 * 50 Jahre Laufzeit.
 */
function planProblem(
	terms: LoanTerms,
	periods: LoanPeriod[],
	specials: LoanSpecial[],
	field: string
): Problem | null {
	const r = amortize(terms, periods, specials);
	if (r.ok) return null;
	const error =
		r.error === NOT_COVERED && r.month !== terms.firstPaymentMonth
			? `Die Rate deckt ab ${monthShort(r.month)} die Zinsen nicht.`
			: r.error;
	return { ok: false, error, field };
}

function toLoan(r: typeof finLoan.$inferSelect): Loan {
	return {
		id: r.id,
		name: r.name,
		bank: r.bank,
		accountId: r.accountId,
		principalCents: r.principalCents,
		disbursedOn: r.disbursedOn,
		firstPaymentMonth: r.firstPaymentMonth,
		rateMilliPct: r.rateMilliPct,
		paymentCents: r.paymentCents,
		fixedUntilMonth: r.fixedUntilMonth,
		specialLimitBp: r.specialLimitBp,
		convention: (LOAN_CONVENTIONS as readonly string[]).includes(r.convention)
			? (r.convention as LoanConvention)
			: 'monthly_30_360',
		description: r.description,
		updatedAt: r.updatedAt
	};
}

function toPeriod(r: typeof finLoanPeriod.$inferSelect): Period {
	return {
		id: r.id,
		loanId: r.loanId,
		fromMonth: r.fromMonth,
		rateMilliPct: r.rateMilliPct,
		paymentCents: r.paymentCents,
		updatedAt: r.updatedAt
	};
}

function toSpecial(r: typeof finLoanSpecial.$inferSelect): Special {
	return {
		id: r.id,
		loanId: r.loanId,
		kind: (SPECIAL_KINDS as readonly string[]).includes(r.kind) ? (r.kind as SpecialKind) : 'once',
		month: r.month,
		fromMonth: r.fromMonth,
		toMonth: r.toMonth,
		amountCents: r.amountCents,
		comment: r.comment,
		updatedAt: r.updatedAt
	};
}

function toActual(r: typeof finLoanActual.$inferSelect): Actual {
	return {
		id: r.id,
		loanId: r.loanId,
		date: r.date,
		residualCents: r.residualCents,
		comment: r.comment,
		updatedAt: r.updatedAt
	};
}

/** Kredite nach erster Rate, dann Name. */
export function listLoans(db: Db): Loan[] {
	return db
		.select()
		.from(finLoan)
		.orderBy(asc(finLoan.firstPaymentMonth), asc(finLoan.name))
		.all()
		.map(toLoan);
}

export function getLoan(db: Db, id: string): Loan | null {
	const row = db.select().from(finLoan).where(eq(finLoan.id, id)).get();
	return row ? toLoan(row) : null;
}

function loanName(db: Db, id: string): string | null {
	return (
		db.select({ name: finLoan.name }).from(finLoan).where(eq(finLoan.id, id)).get()?.name ?? null
	);
}

function loanRow(fields: LoanFields) {
	return {
		name: fields.name,
		bank: fields.bank,
		accountId: fields.accountId,
		principalCents: fields.principalCents,
		disbursedOn: fields.disbursedOn,
		firstPaymentMonth: fields.firstPaymentMonth,
		rateMilliPct: fields.rateMilliPct,
		paymentCents: fields.paymentCents,
		fixedUntilMonth: fields.fixedUntilMonth,
		specialLimitBp: fields.specialLimitBp,
		convention: fields.convention,
		description: fields.description
	};
}

/** Konto muss existieren (archiviert ist erlaubt, wenn es schon eingetragen war). */
function accountOk(db: Db, accountId: string | null): boolean {
	if (!accountId) return true;
	return !!db
		.select({ id: finAccount.id })
		.from(finAccount)
		.where(eq(finAccount.id, accountId))
		.get();
}

export function createLoan(
	db: Db,
	fields: LoanFields,
	actor: Actor,
	now = new Date(),
	id: string = crypto.randomUUID()
): LoanResult {
	return db.transaction((tx): LoanResult => {
		const n = tx.select({ n: count() }).from(finLoan).get()?.n ?? 0;
		if (n >= LIMITS.loans) return { ok: false, error: `Höchstens ${LIMITS.loans} Kredite.` };
		if (!accountOk(tx, fields.accountId)) {
			return { ok: false, field: 'accountId', error: 'Bitte ein Konto wählen.' };
		}
		const problem = planProblem(fields, [], [], 'payment');
		if (problem) return problem;
		tx.insert(finLoan)
			.values({
				id,
				...loanRow(fields),
				createdBy: actor.id,
				createdAt: now,
				updatedBy: actor.id,
				updatedAt: now
			})
			.run();
		writeAudit(tx, {
			actor,
			action: 'create',
			entity: 'loan',
			entityId: id,
			label: `Kredit „${fields.name}“ angelegt`,
			at: now
		});
		return { ok: true, id };
	});
}

/** Kredit ändern; `loadedAt` = Stand beim Laden des Formulars (Konfliktprüfung). */
export function updateLoan(
	db: Db,
	id: string,
	fields: LoanFields,
	loadedAt: number | null,
	actor: Actor,
	now = new Date()
): LoanResult {
	return db.transaction((tx): LoanResult => {
		const old = tx.select().from(finLoan).where(eq(finLoan.id, id)).get();
		if (!old) return { ok: false, error: 'Kredit nicht gefunden.' };
		if (loadedAt === null || old.updatedAt.getTime() !== loadedAt) {
			return { ok: false, field: 'form', error: CONFLICT };
		}
		if (!accountOk(tx, fields.accountId)) {
			return { ok: false, field: 'accountId', error: 'Bitte ein Konto wählen.' };
		}
		const firstPeriod = tx
			.select({ fromMonth: finLoanPeriod.fromMonth })
			.from(finLoanPeriod)
			.where(eq(finLoanPeriod.loanId, id))
			.orderBy(asc(finLoanPeriod.fromMonth))
			.get();
		if (firstPeriod && firstPeriod.fromMonth <= fields.firstPaymentMonth) {
			return {
				ok: false,
				field: 'firstPaymentMonth',
				error: `Ein Abschnitt beginnt schon ${monthShort(firstPeriod.fromMonth)}.`
			};
		}
		const problem = planProblem(fields, listPeriods(tx, id), listSpecials(tx, id), 'payment');
		if (problem) return problem;
		tx.update(finLoan)
			.set({ ...loanRow(fields), updatedBy: actor.id, updatedAt: now })
			.where(eq(finLoan.id, id))
			.run();
		writeAudit(tx, {
			actor,
			action: 'update',
			entity: 'loan',
			entityId: id,
			label: `Kredit „${fields.name}“ geändert`,
			at: now
		});
		return { ok: true, id };
	});
}

export interface LoanUsage {
	periods: number;
	specials: number;
	actuals: number;
	/** Plan-Posten (aller Versionen) mit Verweis auf den Kredit. */
	items: number;
}

/** Was am Kredit hängt (Folgen des Löschens, US-21). */
export function loanUsage(db: Db, id: string): LoanUsage {
	const n = (q: { n: number } | undefined) => q?.n ?? 0;
	return {
		periods: n(
			db.select({ n: count() }).from(finLoanPeriod).where(eq(finLoanPeriod.loanId, id)).get()
		),
		specials: n(
			db.select({ n: count() }).from(finLoanSpecial).where(eq(finLoanSpecial.loanId, id)).get()
		),
		actuals: n(
			db.select({ n: count() }).from(finLoanActual).where(eq(finLoanActual.loanId, id)).get()
		),
		items: n(db.select({ n: count() }).from(finPlanItem).where(eq(finPlanItem.loanId, id)).get())
	};
}

/**
 * Kredit mit allen Abschnitten, Sondertilgungen und Bankständen löschen (Rückfrage auf der
 * Seite). Plan-Posten bleiben und verlieren nur den Verweis – auch in gesperrten Versionen,
 * weil der Verweis sonst ins Leere zeigt.
 */
export function deleteLoan(
	db: Db,
	id: string,
	loadedAt: number | null,
	actor: Actor,
	now = new Date()
): LoanResult {
	return db.transaction((tx): LoanResult => {
		const row = tx
			.select({ name: finLoan.name, updatedAt: finLoan.updatedAt })
			.from(finLoan)
			.where(eq(finLoan.id, id))
			.get();
		if (!row) return { ok: false, error: 'Kredit nicht gefunden.' };
		if (loadedAt === null || row.updatedAt.getTime() !== loadedAt) {
			return { ok: false, error: CONFLICT, field: 'form' };
		}
		const name = row.name;
		tx.update(finPlanItem)
			.set({ loanId: null, loanPart: null })
			.where(eq(finPlanItem.loanId, id))
			.run();
		tx.delete(finLoan).where(eq(finLoan.id, id)).run();
		writeAudit(tx, {
			actor,
			action: 'delete',
			entity: 'loan',
			entityId: id,
			label: `Kredit „${name}“ gelöscht`,
			at: now
		});
		return { ok: true, id };
	});
}

/** Plan-Posten mit Verweis auf einen Kredit (alle Versionen). */
export function loanItemRefs(db: Db): { itemId: string; planId: string; loanId: string }[] {
	return db
		.select({ itemId: finPlanItem.id, planId: finPlanItem.planId, loanId: finPlanItem.loanId })
		.from(finPlanItem)
		.all()
		.filter((r): r is { itemId: string; planId: string; loanId: string } => r.loanId !== null);
}

// ---------------------------------------------------------------------------
// Abschnitte (Anschlussfinanzierung, US-15)

export function listPeriods(db: Db, loanId?: string): Period[] {
	const q = db.select().from(finLoanPeriod);
	return (loanId ? q.where(eq(finLoanPeriod.loanId, loanId)) : q)
		.orderBy(asc(finLoanPeriod.fromMonth))
		.all()
		.map(toPeriod);
}

export function getPeriod(db: Db, id: string): Period | null {
	const row = db.select().from(finLoanPeriod).where(eq(finLoanPeriod.id, id)).get();
	return row ? toPeriod(row) : null;
}

function periodCheck(
	db: Db,
	loanId: string,
	fromMonth: string,
	exceptId: string | null
): { ok: false; error: string; field?: string } | null {
	const loan = db.select().from(finLoan).where(eq(finLoan.id, loanId)).get();
	if (!loan) return { ok: false, error: 'Kredit nicht gefunden.' };
	if (fromMonth <= loan.firstPaymentMonth) {
		return {
			ok: false,
			field: 'fromMonth',
			error: `Ein Abschnitt beginnt nach der ersten Rate (${monthShort(loan.firstPaymentMonth)}).`
		};
	}
	const clash = db
		.select({ id: finLoanPeriod.id })
		.from(finLoanPeriod)
		.where(
			and(
				eq(finLoanPeriod.loanId, loanId),
				eq(finLoanPeriod.fromMonth, fromMonth),
				exceptId ? ne(finLoanPeriod.id, exceptId) : undefined
			)
		)
		.get();
	if (clash) {
		return {
			ok: false,
			field: 'fromMonth',
			error: 'Ab diesem Monat gibt es schon einen Abschnitt.'
		};
	}
	return null;
}

/** Tilgungsplan mit dem neuen bzw. geänderten Abschnitt (F3). */
function periodPlanProblem(
	db: Db,
	loanId: string,
	fields: PeriodFields,
	exceptId: string | null
): Problem | null {
	const loan = getLoan(db, loanId);
	if (!loan) return null;
	const periods = listPeriods(db, loanId).filter((p) => p.id !== exceptId);
	return planProblem(loan, [...periods, fields], listSpecials(db, loanId), 'payment');
}

/**
 * Einmalige Sondertilgung nur zwischen erster und letzter Rate (laut Plan ohne sie selbst);
 * regelmäßige dürfen früher beginnen oder länger laufen, sie greifen nur in Monaten mit Rate.
 */
function specialProblem(
	db: Db,
	loanId: string,
	fields: SpecialFields,
	exceptId: string | null
): Problem | null {
	const loan = getLoan(db, loanId);
	if (!loan || fields.kind !== 'once') return null;
	if (fields.fromMonth < loan.firstPaymentMonth) {
		return {
			ok: false,
			field: 'fromMonth',
			error: `Die erste Rate ist erst ${monthShort(loan.firstPaymentMonth)}.`
		};
	}
	const specials = listSpecials(db, loanId).filter((x) => x.id !== exceptId);
	const plan = amortize(loan, listPeriods(db, loanId), specials);
	const last = plan.rows.at(-1)?.month;
	if (plan.ok && last && fields.fromMonth > last) {
		return {
			ok: false,
			field: 'fromMonth',
			error: `Laut Plan ist der Kredit ${monthShort(last)} schon getilgt.`
		};
	}
	return null;
}

function countOf(db: Db, table: 'period' | 'special' | 'actual', loanId: string): number {
	const t =
		table === 'period' ? finLoanPeriod : table === 'special' ? finLoanSpecial : finLoanActual;
	return db.select({ n: count() }).from(t).where(eq(t.loanId, loanId)).get()?.n ?? 0;
}

export function createPeriod(
	db: Db,
	loanId: string,
	fields: PeriodFields,
	actor: Actor,
	now = new Date()
): LoanResult {
	return db.transaction((tx): LoanResult => {
		const problem = periodCheck(tx, loanId, fields.fromMonth, null);
		if (problem) return problem;
		if (countOf(tx, 'period', loanId) >= LIMITS.periodsPerLoan) {
			return { ok: false, error: `Höchstens ${LIMITS.periodsPerLoan} Abschnitte je Kredit.` };
		}
		const plan = periodPlanProblem(tx, loanId, fields, null);
		if (plan) return plan;
		const id = crypto.randomUUID();
		tx.insert(finLoanPeriod)
			.values({ id, loanId, ...fields, updatedBy: actor.id, updatedAt: now })
			.run();
		writeAudit(tx, {
			actor,
			action: 'create',
			entity: 'loan_period',
			entityId: id,
			label: `Kredit „${loanName(tx, loanId)}“: Abschnitt ab ${monthShort(fields.fromMonth)} angelegt`,
			at: now
		});
		return { ok: true, id };
	});
}

export function updatePeriod(
	db: Db,
	id: string,
	fields: PeriodFields,
	loadedAt: number | null,
	actor: Actor,
	now = new Date()
): LoanResult {
	return db.transaction((tx): LoanResult => {
		const old = getPeriod(tx, id);
		if (!old) return { ok: false, error: 'Abschnitt nicht gefunden.' };
		if (loadedAt === null || old.updatedAt.getTime() !== loadedAt) {
			return { ok: false, field: 'form', error: CONFLICT };
		}
		const problem = periodCheck(tx, old.loanId, fields.fromMonth, id);
		if (problem) return problem;
		const plan = periodPlanProblem(tx, old.loanId, fields, id);
		if (plan) return plan;
		tx.update(finLoanPeriod)
			.set({ ...fields, updatedBy: actor.id, updatedAt: now })
			.where(eq(finLoanPeriod.id, id))
			.run();
		writeAudit(tx, {
			actor,
			action: 'update',
			entity: 'loan_period',
			entityId: id,
			label: `Kredit „${loanName(tx, old.loanId)}“: Abschnitt ab ${monthShort(fields.fromMonth)} geändert`,
			at: now
		});
		return { ok: true, id };
	});
}

// ---------------------------------------------------------------------------
// Sondertilgungen (US-14)

export function listSpecials(db: Db, loanId?: string): Special[] {
	const q = db.select().from(finLoanSpecial);
	return (loanId ? q.where(eq(finLoanSpecial.loanId, loanId)) : q)
		.orderBy(asc(finLoanSpecial.fromMonth), asc(finLoanSpecial.kind))
		.all()
		.map(toSpecial);
}

export function getSpecial(db: Db, id: string): Special | null {
	const row = db.select().from(finLoanSpecial).where(eq(finLoanSpecial.id, id)).get();
	return row ? toSpecial(row) : null;
}

export function createSpecial(
	db: Db,
	loanId: string,
	fields: SpecialFields,
	actor: Actor,
	now = new Date()
): LoanResult {
	return db.transaction((tx): LoanResult => {
		const name = loanName(tx, loanId);
		if (name === null) return { ok: false, error: 'Kredit nicht gefunden.' };
		if (countOf(tx, 'special', loanId) >= LIMITS.specialsPerLoan) {
			return {
				ok: false,
				error: `Höchstens ${LIMITS.specialsPerLoan} Sondertilgungen je Kredit.`
			};
		}
		const problem = specialProblem(tx, loanId, fields, null);
		if (problem) return problem;
		const id = crypto.randomUUID();
		tx.insert(finLoanSpecial)
			.values({ id, loanId, ...fields, updatedBy: actor.id, updatedAt: now })
			.run();
		writeAudit(tx, {
			actor,
			action: 'create',
			entity: 'loan_special',
			entityId: id,
			label: `Kredit „${name}“: ${partLabel('loan_special', fields)} angelegt`,
			at: now
		});
		return { ok: true, id };
	});
}

export function updateSpecial(
	db: Db,
	id: string,
	fields: SpecialFields,
	loadedAt: number | null,
	actor: Actor,
	now = new Date()
): LoanResult {
	return db.transaction((tx): LoanResult => {
		const old = getSpecial(tx, id);
		if (!old) return { ok: false, error: 'Sondertilgung nicht gefunden.' };
		if (loadedAt === null || old.updatedAt.getTime() !== loadedAt) {
			return { ok: false, field: 'form', error: CONFLICT };
		}
		const problem = specialProblem(tx, old.loanId, fields, id);
		if (problem) return problem;
		tx.update(finLoanSpecial)
			.set({ ...fields, updatedBy: actor.id, updatedAt: now })
			.where(eq(finLoanSpecial.id, id))
			.run();
		writeAudit(tx, {
			actor,
			action: 'update',
			entity: 'loan_special',
			entityId: id,
			label: `Kredit „${loanName(tx, old.loanId)}“: ${partLabel('loan_special', fields)} geändert`,
			at: now
		});
		return { ok: true, id };
	});
}

// ---------------------------------------------------------------------------
// Restschuld laut Bank (US-15)

export function listActuals(db: Db, loanId?: string): Actual[] {
	const q = db.select().from(finLoanActual);
	return (loanId ? q.where(eq(finLoanActual.loanId, loanId)) : q)
		.orderBy(asc(finLoanActual.date))
		.all()
		.map(toActual);
}

export function getActual(db: Db, id: string): Actual | null {
	const row = db.select().from(finLoanActual).where(eq(finLoanActual.id, id)).get();
	return row ? toActual(row) : null;
}

const DUPLICATE_DATE = 'Für diesen Tag gibt es schon eine Restschuld.';

function dateClash(db: Db, loanId: string, date: string, exceptId: string | null): boolean {
	return !!db
		.select({ id: finLoanActual.id })
		.from(finLoanActual)
		.where(
			and(
				eq(finLoanActual.loanId, loanId),
				eq(finLoanActual.date, date),
				exceptId ? ne(finLoanActual.id, exceptId) : undefined
			)
		)
		.get();
}

const dateLabel = (date: string) =>
	`${Number(date.slice(8, 10))}.${Number(date.slice(5, 7))}.${date.slice(0, 4)}`;

export function createActual(
	db: Db,
	loanId: string,
	fields: ActualFields,
	actor: Actor,
	now = new Date()
): LoanResult {
	return db.transaction((tx): LoanResult => {
		const name = loanName(tx, loanId);
		if (name === null) return { ok: false, error: 'Kredit nicht gefunden.' };
		if (countOf(tx, 'actual', loanId) >= LIMITS.actualsPerLoan) {
			return { ok: false, error: `Höchstens ${LIMITS.actualsPerLoan} Bankstände je Kredit.` };
		}
		if (dateClash(tx, loanId, fields.date, null)) {
			return { ok: false, field: 'date', error: DUPLICATE_DATE };
		}
		const id = crypto.randomUUID();
		tx.insert(finLoanActual)
			.values({ id, loanId, ...fields, updatedBy: actor.id, updatedAt: now })
			.run();
		writeAudit(tx, {
			actor,
			action: 'create',
			entity: 'loan_actual',
			entityId: id,
			label: `Kredit „${name}“: ${partLabel('loan_actual', fields)} eingetragen`,
			at: now
		});
		return { ok: true, id };
	});
}

export function updateActual(
	db: Db,
	id: string,
	fields: ActualFields,
	loadedAt: number | null,
	actor: Actor,
	now = new Date()
): LoanResult {
	return db.transaction((tx): LoanResult => {
		const old = getActual(tx, id);
		if (!old) return { ok: false, error: 'Eintrag nicht gefunden.' };
		if (loadedAt === null || old.updatedAt.getTime() !== loadedAt) {
			return { ok: false, field: 'form', error: CONFLICT };
		}
		if (dateClash(tx, old.loanId, fields.date, id)) {
			return { ok: false, field: 'date', error: DUPLICATE_DATE };
		}
		tx.update(finLoanActual)
			.set({ ...fields, updatedBy: actor.id, updatedAt: now })
			.where(eq(finLoanActual.id, id))
			.run();
		writeAudit(tx, {
			actor,
			action: 'update',
			entity: 'loan_actual',
			entityId: id,
			label: `Kredit „${loanName(tx, old.loanId)}“: ${partLabel('loan_actual', fields)} geändert`,
			at: now
		});
		return { ok: true, id };
	});
}

// ---------------------------------------------------------------------------
// Löschen sofort mit „Rückgängig“ (US-21): Abschnitt, Sondertilgung, Bankstand

export type LoanPartKind = 'loan_period' | 'loan_special' | 'loan_actual';

const TABLES = {
	loan_period: finLoanPeriod,
	loan_special: finLoanSpecial,
	loan_actual: finLoanActual
} as const;

type Deleted = {
	loanId: string;
	row: Record<string, unknown> & { id: string; updatedBy: string | null };
};

/** Kurzer Name für Toast und Protokoll, z. B. „Sondertilgung 03/2027“ (einmalig). */
function partLabel(kind: LoanPartKind, row: object): string {
	const r = row as Record<string, unknown>;
	if (kind === 'loan_actual') return `Restschuld laut Bank ${dateLabel(String(r.date))}`;
	if (kind === 'loan_period') return `Abschnitt ab ${monthShort(String(r.fromMonth))}`;
	const month = monthShort(String(r.fromMonth));
	return r.kind === 'once' ? `Sondertilgung ${month}` : `Sondertilgung ab ${month}`;
}

/**
 * Eintrag des Kredits `loanId` sofort löschen und für „Rückgängig“ merken – nur mit dem
 * Zeitpunkt der letzten Änderung beim Laden (`loadedAt`), sonst Konflikt statt Löschen.
 */
export function deleteLoanPart(
	db: Db,
	kind: LoanPartKind,
	id: string,
	loanId: string,
	loadedAt: number | null,
	actor: Actor,
	now = new Date()
): { ok: true; token: string; label: string } | { ok: false; error: string; conflict?: true } {
	const table = TABLES[kind];
	const result = db.transaction(
		(
			tx
		):
			| { ok: true; deleted: Deleted; label: string }
			| { ok: false; error: string; conflict?: true } => {
			const row = tx.select().from(table).where(eq(table.id, id)).get();
			if (!row || row.loanId !== loanId) return { ok: false, error: 'Eintrag nicht gefunden.' };
			if (loadedAt === null || row.updatedAt.getTime() !== loadedAt) {
				return { ok: false, error: CONFLICT, conflict: true };
			}
			tx.delete(table).where(eq(table.id, id)).run();
			const label = partLabel(kind, row);
			writeAudit(tx, {
				actor,
				action: 'delete',
				entity: kind,
				entityId: id,
				label: `Kredit „${loanName(tx, loanId) ?? ''}“: ${label} gelöscht`,
				at: now
			});
			return { ok: true, deleted: { loanId, row }, label };
		}
	);
	if (!result.ok) return result;
	return {
		ok: true,
		label: result.label,
		token: rememberUndo(db, kind, actor.id, result.deleted, now)
	};
}

/**
 * Name des gelöschten Eintrags zum Schlüssel (für den Toast nach der Weiterleitung auf die
 * Liste), nur für dieselbe Person und denselben Kredit; sonst null.
 */
export function deletedPartLabel(
	db: Db,
	kind: LoanPartKind,
	token: string,
	loanId: string,
	actor: Actor,
	now = new Date()
): string | null {
	const deleted = peekUndo<Deleted>(db, kind, actor.id, token, now);
	if (!deleted || deleted.loanId !== loanId) return null;
	return partLabel(kind, deleted.row);
}

/**
 * „Rückgängig“: Eintrag mit derselben ID und allen Feldern zurückholen – nur für den Kredit
 * der Seite und die Person, die gelöscht hat. Inzwischen belegte Monate/Tage und Obergrenzen
 * werden wie beim Anlegen geprüft.
 */
export function restoreLoanPart(
	db: Db,
	kind: LoanPartKind,
	token: string,
	loanId: string,
	actor: Actor,
	now = new Date()
): LoanResult {
	const deleted = peekUndo<Deleted>(db, kind, actor.id, token, now);
	if (!deleted || deleted.loanId !== loanId) return { ok: false, error: UNDO_GONE };
	const result = db.transaction((tx): LoanResult => {
		const name = loanName(tx, loanId);
		if (name === null) return { ok: false, error: 'Den Kredit gibt es nicht mehr.' };
		const row = deleted.row;
		const limit =
			kind === 'loan_period'
				? LIMITS.periodsPerLoan
				: kind === 'loan_special'
					? LIMITS.specialsPerLoan
					: LIMITS.actualsPerLoan;
		const which =
			kind === 'loan_period' ? 'period' : kind === 'loan_special' ? 'special' : 'actual';
		if (countOf(tx, which, loanId) >= limit) return { ok: false, error: 'Obergrenze erreicht.' };
		if (kind === 'loan_period') {
			const problem = periodCheck(tx, loanId, String(row.fromMonth), null);
			if (problem) return { ok: false, error: problem.error };
		}
		if (kind === 'loan_actual' && dateClash(tx, loanId, String(row.date), null)) {
			return { ok: false, error: DUPLICATE_DATE };
		}
		const values = { ...row, updatedBy: personOrNull(tx, row.updatedBy) };
		if (kind === 'loan_period') {
			tx.insert(finLoanPeriod)
				.values(values as typeof finLoanPeriod.$inferInsert)
				.run();
		} else if (kind === 'loan_special') {
			tx.insert(finLoanSpecial)
				.values(values as typeof finLoanSpecial.$inferInsert)
				.run();
		} else {
			tx.insert(finLoanActual)
				.values(values as typeof finLoanActual.$inferInsert)
				.run();
		}
		writeAudit(tx, {
			actor,
			action: 'restore',
			entity: kind,
			entityId: row.id,
			label: `Kredit „${name}“: ${partLabel(kind, row)} wiederhergestellt`,
			at: now
		});
		return { ok: true, id: row.id };
	});
	if (result.ok) forgetUndo(db, token);
	return result;
}

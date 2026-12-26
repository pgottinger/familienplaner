/**
 * Rentenrechnung speichern (Issue #153): Einstellungen mit Personen, Einnahmen,
 * Zuordnung der Plan-Posten, zusätzlicher Bedarf und welche Konten zählen. Gerechnet wird in
 * `src/lib/finance/retirement.ts` bzw. `retirement-view.ts`. Jede Änderung schreibt ins
 * Protokoll, **ohne Beträge** (E-16).
 */
import { and, asc, count, eq, max, ne, notInArray } from 'drizzle-orm';
import {
	HOUSINGS,
	INCOME_KINDS,
	INSURANCES,
	ITEM_MODES,
	oneOf,
	suggestScenarios,
	type Housing,
	type IncomeKind,
	type Insurance,
	type ItemMode
} from '../../finance/retirement.ts';
import {
	finAccount,
	finRetirement,
	finRetirementAccount,
	finRetirementExtra,
	finRetirementIncome,
	finRetirementItem,
	finRetirementPerson,
	person
} from '../db/schema.ts';
import type { Db } from '../auth/db-type.ts';
import { writeAudit, type Actor, type AuditAction } from './audit.ts';
import {
	RETIREMENT_LIMITS,
	type DeductionKey,
	type RetirementIncomeFields,
	type RetirementPersonFields,
	type RetirementSettingsFields
} from './retirement-parse.ts';
import { personOrNull } from './savings-plans.ts';
import { forgetUndo, peekUndo, rememberUndo } from './undo.ts';

const ID = 'main';
const STALE = 'Inzwischen geändert. Bitte die Seite neu laden und noch einmal versuchen.';
const NO_UNDO = 'Rückgängig ist nicht mehr möglich.';

export type RetirementResult =
	{ ok: true; id: string } | { ok: false; error: string; field?: string };
export type RetirementDeleted =
	{ ok: true; token: string; label: string } | { ok: false; error: string };

function audit(db: Db, actor: Actor, action: AuditAction, id: string, label: string, at: Date) {
	writeAudit(db, { actor, action, entity: 'retirement', entityId: id, label, at });
}

// ---------------------------------------------------------------------------
// Einstellungen und Personen

export interface RetirementSettings extends RetirementSettingsFields {
	deductions: Record<DeductionKey, number>;
	updatedAt: Date;
}

export interface RetirementPersonRow extends RetirementPersonFields {
	name: string;
}

/** Vorbelegung, solange nichts gespeichert ist (wie die Standardwerte der Tabelle). */
const DEFAULT_ASSUMPTIONS = {
	inflationMilliPct: 2000,
	pensionGrowthMilliPct: 2000,
	returnBeforeMilliPct: 5000,
	returnAfterMilliPct: 3000
};
export const DEFAULT_SETTINGS: RetirementSettingsFields = {
	consume: true,
	consumeUntilAge: 95,
	pensionConsume: true,
	pensionUntilAge: 95,
	reserveCents: 0,
	housing: 'owned',
	maintenanceCents: 0,
	rentCents: 0,
	rentGrowthMilliPct: 2000,
	...DEFAULT_ASSUMPTIONS,
	scenarios: suggestScenarios(DEFAULT_ASSUMPTIONS)
};

export function getRetirementSettings(db: Db): RetirementSettings | null {
	const r = db.select().from(finRetirement).where(eq(finRetirement.id, ID)).get();
	if (!r) return null;
	const suggested = suggestScenarios(r);
	return {
		consume: r.consume,
		consumeUntilAge: r.consumeUntilAge,
		pensionConsume: r.pensionConsume,
		pensionUntilAge: r.pensionUntilAge ?? r.consumeUntilAge,
		reserveCents: r.reserveCents,
		housing: oneOf<Housing>(HOUSINGS, r.housing, 'owned'),
		maintenanceCents: r.maintenanceCents,
		rentCents: r.rentCents,
		rentGrowthMilliPct: r.rentGrowthMilliPct,
		inflationMilliPct: r.inflationMilliPct,
		pensionGrowthMilliPct: r.pensionGrowthMilliPct,
		returnBeforeMilliPct: r.returnBeforeMilliPct,
		returnAfterMilliPct: r.returnAfterMilliPct,
		scenarios: {
			cautious: {
				inflationMilliPct: r.cautiousInflationMilliPct ?? suggested.cautious.inflationMilliPct,
				pensionGrowthMilliPct:
					r.cautiousPensionGrowthMilliPct ?? suggested.cautious.pensionGrowthMilliPct,
				returnBeforeMilliPct:
					r.cautiousReturnBeforeMilliPct ?? suggested.cautious.returnBeforeMilliPct,
				returnAfterMilliPct: r.cautiousReturnAfterMilliPct ?? suggested.cautious.returnAfterMilliPct
			},
			optimistic: {
				inflationMilliPct: r.optimisticInflationMilliPct ?? suggested.optimistic.inflationMilliPct,
				pensionGrowthMilliPct:
					r.optimisticPensionGrowthMilliPct ?? suggested.optimistic.pensionGrowthMilliPct,
				returnBeforeMilliPct:
					r.optimisticReturnBeforeMilliPct ?? suggested.optimistic.returnBeforeMilliPct,
				returnAfterMilliPct:
					r.optimisticReturnAfterMilliPct ?? suggested.optimistic.returnAfterMilliPct
			}
		},
		deductions: {
			statutory: r.deductStatutoryBp,
			company: r.deductCompanyBp,
			private: r.deductPrivateBp,
			pension: r.deductPensionBp,
			assets: r.deductAssetsBp
		},
		updatedAt: r.updatedAt
	};
}

/** Personen der Rechnung nach Name. */
export function listRetirementPersons(db: Db): RetirementPersonRow[] {
	return db
		.select({ p: finRetirementPerson, name: person.name })
		.from(finRetirementPerson)
		.innerJoin(person, eq(person.id, finRetirementPerson.personId))
		.orderBy(asc(person.name))
		.all()
		.map(({ p, name }) => ({
			...p,
			name,
			insurance: oneOf<Insurance>(INSURANCES, p.insurance, 'statutory')
		}));
}

/**
 * Einstellungen speichern (R-1 bis R-4). Personen ohne Geburtsdatum fallen aus der Rechnung;
 * ihre Einnahmen bleiben gespeichert. Beim ersten Speichern übernehmen alle Posten aus
 * `itemKeys` den Vorschlag der App, spätere neue Posten gelten als noch nicht zugeordnet.
 */
export function saveRetirementSettings(
	db: Db,
	fields: { settings: RetirementSettingsFields; persons: RetirementPersonFields[] },
	loaded: number | null,
	itemKeys: string[],
	actor: Actor,
	now = new Date()
): RetirementResult {
	return db.transaction((tx): RetirementResult => {
		const old = getRetirementSettings(tx);
		if ((old?.updatedAt.getTime() ?? null) !== loaded) {
			return { ok: false, field: 'form', error: STALE };
		}
		const {
			scenarios: { cautious, optimistic },
			...settings
		} = fields.settings;
		const row = {
			...settings,
			cautiousInflationMilliPct: cautious.inflationMilliPct,
			cautiousPensionGrowthMilliPct: cautious.pensionGrowthMilliPct,
			cautiousReturnBeforeMilliPct: cautious.returnBeforeMilliPct,
			cautiousReturnAfterMilliPct: cautious.returnAfterMilliPct,
			optimisticInflationMilliPct: optimistic.inflationMilliPct,
			optimisticPensionGrowthMilliPct: optimistic.pensionGrowthMilliPct,
			optimisticReturnBeforeMilliPct: optimistic.returnBeforeMilliPct,
			optimisticReturnAfterMilliPct: optimistic.returnAfterMilliPct,
			updatedBy: actor.id,
			updatedAt: now
		};
		if (old) tx.update(finRetirement).set(row).where(eq(finRetirement.id, ID)).run();
		else {
			tx.insert(finRetirement)
				.values({ id: ID, ...row })
				.run();
			assign(tx, itemKeys, 'auto', null, actor, now);
		}
		const ids = fields.persons.map((p) => p.personId);
		tx.delete(finRetirementPerson).where(notInArray(finRetirementPerson.personId, ids)).run();
		for (const p of fields.persons) {
			tx.insert(finRetirementPerson)
				.values(p)
				.onConflictDoUpdate({ target: finRetirementPerson.personId, set: p })
				.run();
		}
		audit(
			tx,
			actor,
			old ? 'update' : 'create',
			ID,
			`Rente: Einstellungen ${old ? 'geändert' : 'angelegt'}`,
			now
		);
		return { ok: true, id: ID };
	});
}

/** Pauschale Abzüge in Basispunkten. */
export function saveDeductions(
	db: Db,
	d: Record<DeductionKey, number>,
	loaded: number | null,
	actor: Actor,
	now = new Date()
): RetirementResult {
	return db.transaction((tx): RetirementResult => {
		const old = getRetirementSettings(tx);
		if (!old) return { ok: false, error: 'Bitte zuerst die Einstellungen speichern.' };
		if (old.updatedAt.getTime() !== loaded) return { ok: false, field: 'form', error: STALE };
		tx.update(finRetirement)
			.set({
				deductStatutoryBp: d.statutory,
				deductCompanyBp: d.company,
				deductPrivateBp: d.private,
				deductPensionBp: d.pension,
				deductAssetsBp: d.assets,
				updatedBy: actor.id,
				updatedAt: now
			})
			.where(eq(finRetirement.id, ID))
			.run();
		audit(tx, actor, 'update', ID, 'Rente: pauschale Abzüge geändert', now);
		return { ok: true, id: ID };
	});
}

// ---------------------------------------------------------------------------
// Einnahmen

export interface RetirementIncomeRow extends RetirementIncomeFields {
	id: string;
	updatedAt: Date;
}

export function listRetirementIncomes(db: Db): RetirementIncomeRow[] {
	return db
		.select()
		.from(finRetirementIncome)
		.orderBy(asc(finRetirementIncome.name))
		.all()
		.map((r) => ({
			...r,
			kind: oneOf<IncomeKind>(INCOME_KINDS, r.kind, 'other'),
			valueBasis: oneOf(['today', 'start'] as const, r.valueBasis, 'today'),
			payout: oneOf(['monthly', 'once'] as const, r.payout, 'monthly')
		}))
		.sort((a, b) => INCOME_KINDS.indexOf(a.kind) - INCOME_KINDS.indexOf(b.kind));
}

export function getRetirementIncome(db: Db, id: string): RetirementIncomeRow | null {
	return listRetirementIncomes(db).find((i) => i.id === id) ?? null;
}

function personName(db: Db, id: string): string {
	return db.select({ name: person.name }).from(person).where(eq(person.id, id)).get()?.name ?? '';
}

/** Grenze und „nur eine gesetzliche Rente je Person“ prüfen. */
function incomeClash(db: Db, f: { personId: string; kind: string }, exceptId = '') {
	const others = and(
		eq(finRetirementIncome.personId, f.personId),
		eq(finRetirementIncome.kind, 'statutory'),
		ne(finRetirementIncome.id, exceptId)
	);
	if (f.kind === 'statutory' && db.select().from(finRetirementIncome).where(others).get()) {
		return `Für ${personName(db, f.personId)} gibt es schon eine gesetzliche Rente.`;
	}
	const n = db.select({ n: count() }).from(finRetirementIncome).get()?.n ?? 0;
	return !exceptId && n >= RETIREMENT_LIMITS.incomes
		? `Höchstens ${RETIREMENT_LIMITS.incomes} Einnahmen.`
		: null;
}

/** Einnahme anlegen (`id` null) oder ändern. */
export function saveRetirementIncome(
	db: Db,
	id: string | null,
	fields: RetirementIncomeFields,
	loaded: number | null,
	actor: Actor,
	now = new Date()
): RetirementResult {
	return db.transaction((tx): RetirementResult => {
		const row = { ...fields, updatedBy: actor.id, updatedAt: now };
		const label = `Rente: „${fields.name}“ von ${personName(tx, fields.personId)}`;
		if (id === null) {
			const clash = incomeClash(tx, fields);
			if (clash) return { ok: false, field: 'form', error: clash };
			const created = tx
				.insert(finRetirementIncome)
				.values(row)
				.returning({ id: finRetirementIncome.id })
				.get();
			audit(tx, actor, 'create', created.id, `${label} angelegt`, now);
			return { ok: true, id: created.id };
		}
		const old = getRetirementIncome(tx, id);
		if (!old) return { ok: false, error: 'Einnahme nicht gefunden.' };
		if (old.updatedAt.getTime() !== loaded) return { ok: false, field: 'form', error: STALE };
		const clash = incomeClash(tx, fields, id);
		if (clash) return { ok: false, field: 'form', error: clash };
		tx.update(finRetirementIncome).set(row).where(eq(finRetirementIncome.id, id)).run();
		audit(tx, actor, 'update', id, `${label} geändert`, now);
		return { ok: true, id };
	});
}

type DeletedIncome = typeof finRetirementIncome.$inferSelect;

export function deleteRetirementIncome(
	db: Db,
	id: string,
	actor: Actor,
	now = new Date()
): RetirementDeleted {
	const where = eq(finRetirementIncome.id, id);
	const old = db.transaction((tx): DeletedIncome | null => {
		const row = tx.select().from(finRetirementIncome).where(where).get();
		if (!row) return null;
		tx.delete(finRetirementIncome).where(where).run();
		audit(
			tx,
			actor,
			'delete',
			id,
			`Rente: „${row.name}“ von ${personName(tx, row.personId)} gelöscht`,
			now
		);
		return row;
	});
	if (!old) return { ok: false, error: 'Einnahme nicht gefunden.' };
	return {
		ok: true,
		label: old.name,
		token: rememberUndo(db, 'retirement_income', actor.id, old, now)
	};
}

export function restoreRetirementIncome(
	db: Db,
	token: string,
	actor: Actor,
	now = new Date()
): RetirementResult {
	const old = peekUndo<DeletedIncome>(db, 'retirement_income', actor.id, token, now);
	if (!old) return { ok: false, error: NO_UNDO };
	const result = db.transaction((tx): RetirementResult => {
		if (!personOrNull(tx, old.personId)) {
			return { ok: false, error: 'Die Person gibt es nicht mehr.' };
		}
		const clash = incomeClash(tx, old);
		if (clash) return { ok: false, error: clash };
		tx.insert(finRetirementIncome)
			.values({ ...old, updatedBy: personOrNull(tx, old.updatedBy) })
			.run();
		audit(tx, actor, 'restore', old.id, `Rente: „${old.name}“ wiederhergestellt`, now);
		return { ok: true, id: old.id };
	});
	if (result.ok) forgetUndo(db, token);
	return result;
}

// ---------------------------------------------------------------------------
// Bedarf: Zuordnung der Plan-Posten

export type ItemRules = Map<string, { mode: ItemMode; amountCents: number | null }>;

export function listItemRules(db: Db): ItemRules {
	return new Map(
		db
			.select()
			.from(finRetirementItem)
			.all()
			.map((r) => [
				r.key,
				{ mode: oneOf<ItemMode>(ITEM_MODES, r.mode, 'auto'), amountCents: r.amountCents }
			])
	);
}

function assign(
	db: Db,
	keys: string[],
	mode: ItemMode,
	amountCents: number | null,
	actor: Actor,
	now: Date
) {
	const row = { mode, amountCents, updatedBy: actor.id, updatedAt: now };
	for (const key of new Set(keys)) {
		db.insert(finRetirementItem)
			.values({ key, ...row })
			.onConflictDoUpdate({ target: finRetirementItem.key, set: row })
			.run();
	}
}

/** Posten zuordnen; `keys` müssen im Plan vorkommen (prüft der Aufrufer über die Sicht). */
export function assignItems(
	db: Db,
	items: { key: string; name: string }[],
	fields: { mode: ItemMode; amountCents: number | null },
	actor: Actor,
	now = new Date()
): RetirementResult {
	if (!items.length) return { ok: false, error: 'Diesen Posten gibt es im Plan nicht mehr.' };
	return db.transaction((tx): RetirementResult => {
		assign(
			tx,
			items.map((i) => i.key),
			fields.mode,
			fields.amountCents,
			actor,
			now
		);
		const what = items.length === 1 ? `„${items[0].name}“` : `${items.length} Posten`;
		audit(tx, actor, 'update', ID, `Rente: Bedarf ${what} zugeordnet`, now);
		return { ok: true, id: ID };
	});
}

// ---------------------------------------------------------------------------
// Zusätzlicher Bedarf

export interface RetirementExtra {
	id: string;
	name: string;
	amountCents: number;
}

export function listRetirementExtras(db: Db): RetirementExtra[] {
	return db
		.select({
			id: finRetirementExtra.id,
			name: finRetirementExtra.name,
			amountCents: finRetirementExtra.amountCents
		})
		.from(finRetirementExtra)
		.orderBy(asc(finRetirementExtra.position))
		.all();
}

const extraCount = (db: Db) => db.select({ n: count() }).from(finRetirementExtra).get()?.n ?? 0;
const TOO_MANY_EXTRAS = `Höchstens ${RETIREMENT_LIMITS.extras} zusätzliche Posten.`;

export function saveRetirementExtra(
	db: Db,
	id: string | null,
	fields: { name: string; amountCents: number },
	actor: Actor,
	now = new Date()
): RetirementResult {
	return db.transaction((tx): RetirementResult => {
		const row = { ...fields, updatedBy: actor.id, updatedAt: now };
		if (id === null) {
			if (extraCount(tx) >= RETIREMENT_LIMITS.extras) return { ok: false, error: TOO_MANY_EXTRAS };
			const last = tx
				.select({ p: max(finRetirementExtra.position) })
				.from(finRetirementExtra)
				.get();
			const created = tx
				.insert(finRetirementExtra)
				.values({ ...row, position: (last?.p ?? 0) + 1 })
				.returning({ id: finRetirementExtra.id })
				.get();
			audit(tx, actor, 'create', created.id, `Rente: Bedarf „${fields.name}“ angelegt`, now);
			return { ok: true, id: created.id };
		}
		const changed = tx
			.update(finRetirementExtra)
			.set(row)
			.where(eq(finRetirementExtra.id, id))
			.run().changes;
		if (!changed) return { ok: false, error: 'Posten nicht gefunden.' };
		audit(tx, actor, 'update', id, `Rente: Bedarf „${fields.name}“ geändert`, now);
		return { ok: true, id };
	});
}

type DeletedExtra = typeof finRetirementExtra.$inferSelect;

export function deleteRetirementExtra(
	db: Db,
	id: string,
	actor: Actor,
	now = new Date()
): RetirementDeleted {
	const where = eq(finRetirementExtra.id, id);
	const old = db.transaction((tx): DeletedExtra | null => {
		const row = tx.select().from(finRetirementExtra).where(where).get();
		if (!row) return null;
		tx.delete(finRetirementExtra).where(where).run();
		audit(tx, actor, 'delete', id, `Rente: Bedarf „${row.name}“ gelöscht`, now);
		return row;
	});
	if (!old) return { ok: false, error: 'Posten nicht gefunden.' };
	return {
		ok: true,
		label: old.name,
		token: rememberUndo(db, 'retirement_extra', actor.id, old, now)
	};
}

export function restoreRetirementExtra(
	db: Db,
	token: string,
	actor: Actor,
	now = new Date()
): RetirementResult {
	const old = peekUndo<DeletedExtra>(db, 'retirement_extra', actor.id, token, now);
	if (!old) return { ok: false, error: NO_UNDO };
	const result = db.transaction((tx): RetirementResult => {
		if (extraCount(tx) >= RETIREMENT_LIMITS.extras) return { ok: false, error: TOO_MANY_EXTRAS };
		tx.insert(finRetirementExtra)
			.values({ ...old, updatedBy: personOrNull(tx, old.updatedBy) })
			.run();
		audit(tx, actor, 'restore', old.id, `Rente: Bedarf „${old.name}“ wiederhergestellt`, now);
		return { ok: true, id: old.id };
	});
	if (result.ok) forgetUndo(db, token);
	return result;
}

/** Name eines gelöschten Eintrags, solange „Rückgängig“ möglich ist (Toast nach dem Löschen). */
export function deletedRetirementLabel(
	db: Db,
	kind: 'retirement_income' | 'retirement_extra',
	token: string,
	actor: Actor,
	now = new Date()
): string | null {
	return peekUndo<{ name: string }>(db, kind, actor.id, token, now)?.name ?? null;
}

// ---------------------------------------------------------------------------
// Konten

/** Ausnahmen Konto → zählt mit. */
export function listAccountChoices(db: Db): Map<string, boolean> {
	return new Map(
		db
			.select()
			.from(finRetirementAccount)
			.all()
			.map((r) => [r.accountId, r.included])
	);
}

export function setRetirementAccount(
	db: Db,
	accountId: string,
	included: boolean,
	actor: Actor,
	now = new Date()
): RetirementResult {
	return db.transaction((tx): RetirementResult => {
		const account = tx
			.select({ name: finAccount.name })
			.from(finAccount)
			.where(eq(finAccount.id, accountId))
			.get();
		if (!account) return { ok: false, error: 'Konto nicht gefunden.' };
		tx.insert(finRetirementAccount)
			.values({ accountId, included })
			.onConflictDoUpdate({ target: finRetirementAccount.accountId, set: { included } })
			.run();
		audit(
			tx,
			actor,
			'update',
			accountId,
			`Rente: Konto „${account.name}“ zählt ${included ? 'mit' : 'nicht mehr mit'}`,
			now
		);
		return { ok: true, id: accountId };
	});
}

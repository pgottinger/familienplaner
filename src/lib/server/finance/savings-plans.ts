/**
 * Sparpläne (Issue #114, Stufe 2, US-11): Abschnitte je Konto, jeder gilt ab einem Monat bis
 * zum nächsten. Das Soll rechnet `src/lib/finance/savings.ts`. Bearbeiten mit
 * Konfliktprüfung (veraltetes Formular wird abgelehnt), Löschen sofort mit „Rückgängig“.
 */
import { and, asc, count, eq, ne } from 'drizzle-orm';
import { monthShort } from '../../finance/months.ts';
import type { SavingsSection } from '../../finance/savings.ts';
import { finAccount, finSavingsPlan, person } from '../db/schema.ts';
import type { Db } from '../auth/db-type.ts';
import { writeAudit, type Actor } from './audit.ts';
import { LIMITS, type SectionFields } from './parse.ts';
import { forgetUndo, peekUndo, rememberUndo } from './undo.ts';

export interface Section extends SavingsSection {
	id: string;
	accountId: string;
	updatedAt: Date;
}

function toSection(row: typeof finSavingsPlan.$inferSelect): Section {
	return {
		id: row.id,
		accountId: row.accountId,
		fromMonth: row.fromMonth,
		startCents: row.startBalanceCents,
		rateCents: row.rateCents,
		rateMonths: row.rateMonths,
		returnMilliPct: row.returnMilliPct,
		targetCents: row.targetCents,
		targetMonth: row.targetMonth,
		updatedAt: row.updatedAt
	};
}

/** Abschnitte eines Kontos (oder aller) nach Beginn. */
export function listSections(db: Db, accountId?: string): Section[] {
	const q = db.select().from(finSavingsPlan);
	return (accountId ? q.where(eq(finSavingsPlan.accountId, accountId)) : q)
		.orderBy(asc(finSavingsPlan.fromMonth))
		.all()
		.map(toSection);
}

export function sectionsByAccount(db: Db): Map<string, Section[]> {
	const map = new Map<string, Section[]>();
	for (const s of listSections(db)) map.set(s.accountId, [...(map.get(s.accountId) ?? []), s]);
	return map;
}

export function getSection(db: Db, id: string): Section | null {
	const row = db.select().from(finSavingsPlan).where(eq(finSavingsPlan.id, id)).get();
	return row ? toSection(row) : null;
}

export type SectionResult =
	{ ok: true; id: string } | { ok: false; error: string; field?: 'fromMonth' | 'form' };

const DUPLICATE = 'Ab diesem Monat gibt es schon einen Abschnitt.';
const TOO_MANY = `Höchstens ${LIMITS.savingsSections} Abschnitte je Konto.`;

/** Person, falls es sie noch gibt (beim Wiederherstellen, Review S-K2). */
export function personOrNull(db: Db, id: string | null): string | null {
	if (!id) return null;
	return db.select({ id: person.id }).from(person).where(eq(person.id, id)).get()?.id ?? null;
}

function countSections(db: Db, accountId: string): number {
	return (
		db
			.select({ n: count() })
			.from(finSavingsPlan)
			.where(eq(finSavingsPlan.accountId, accountId))
			.get()?.n ?? 0
	);
}

function accountName(db: Db, id: string): string | null {
	return (
		db.select({ name: finAccount.name }).from(finAccount).where(eq(finAccount.id, id)).get()
			?.name ?? null
	);
}

function row(fields: SectionFields) {
	return {
		fromMonth: fields.fromMonth,
		startBalanceCents: fields.startBalanceCents,
		rateCents: fields.rateCents,
		rateMonths: fields.rateMonths,
		returnMilliPct: fields.returnMilliPct,
		targetCents: fields.targetCents,
		targetMonth: fields.targetMonth
	};
}

export function createSection(
	db: Db,
	accountId: string,
	fields: SectionFields,
	actor: Actor,
	now = new Date(),
	id: string = crypto.randomUUID()
): SectionResult {
	return db.transaction((tx): SectionResult => {
		const name = accountName(tx, accountId);
		if (name === null) return { ok: false, error: 'Konto nicht gefunden.' };
		if (countSections(tx, accountId) >= LIMITS.savingsSections) {
			return { ok: false, error: TOO_MANY };
		}
		const clash = tx
			.select({ id: finSavingsPlan.id })
			.from(finSavingsPlan)
			.where(
				and(eq(finSavingsPlan.accountId, accountId), eq(finSavingsPlan.fromMonth, fields.fromMonth))
			)
			.get();
		if (clash) return { ok: false, field: 'fromMonth', error: DUPLICATE };
		tx.insert(finSavingsPlan)
			.values({ id, accountId, ...row(fields), updatedBy: actor.id, updatedAt: now })
			.run();
		writeAudit(tx, {
			actor,
			action: 'create',
			entity: 'savings_plan',
			entityId: id,
			label: `Sparplan „${name}“ ab ${monthShort(fields.fromMonth)} angelegt`,
			at: now
		});
		return { ok: true, id };
	});
}

/** Abschnitt ändern; `loadedAt` = Stand beim Laden des Formulars (Konfliktprüfung). */
export function updateSection(
	db: Db,
	id: string,
	fields: SectionFields,
	loadedAt: number | null,
	actor: Actor,
	now = new Date()
): SectionResult {
	return db.transaction((tx): SectionResult => {
		const old = tx.select().from(finSavingsPlan).where(eq(finSavingsPlan.id, id)).get();
		if (!old) return { ok: false, error: 'Abschnitt nicht gefunden.' };
		if (loadedAt === null || old.updatedAt.getTime() !== loadedAt) {
			return {
				ok: false,
				field: 'form',
				error:
					'Der Abschnitt wurde inzwischen geändert. Bitte die Seite neu laden und noch einmal versuchen.'
			};
		}
		const clash = tx
			.select({ id: finSavingsPlan.id })
			.from(finSavingsPlan)
			.where(
				and(
					eq(finSavingsPlan.accountId, old.accountId),
					eq(finSavingsPlan.fromMonth, fields.fromMonth),
					ne(finSavingsPlan.id, id)
				)
			)
			.get();
		if (clash) return { ok: false, field: 'fromMonth', error: DUPLICATE };
		tx.update(finSavingsPlan)
			.set({ ...row(fields), updatedBy: actor.id, updatedAt: now })
			.where(eq(finSavingsPlan.id, id))
			.run();
		writeAudit(tx, {
			actor,
			action: 'update',
			entity: 'savings_plan',
			entityId: id,
			label: `Sparplan „${accountName(tx, old.accountId) ?? ''}“ ab ${monthShort(fields.fromMonth)} geändert`,
			at: now
		});
		return { ok: true, id };
	});
}

type DeletedSection = typeof finSavingsPlan.$inferSelect;

/** Abschnitt sofort löschen (US-21) und für „Rückgängig“ merken. */
export function deleteSection(
	db: Db,
	id: string,
	actor: Actor,
	now = new Date()
): { ok: true; token: string; accountId: string; label: string } | { ok: false; error: string } {
	const result = db.transaction(
		(tx): { ok: true; deleted: DeletedSection; label: string } | { ok: false; error: string } => {
			const old = tx.select().from(finSavingsPlan).where(eq(finSavingsPlan.id, id)).get();
			if (!old) return { ok: false, error: 'Abschnitt nicht gefunden.' };
			tx.delete(finSavingsPlan).where(eq(finSavingsPlan.id, id)).run();
			const label = `Abschnitt ab ${monthShort(old.fromMonth)}`;
			writeAudit(tx, {
				actor,
				action: 'delete',
				entity: 'savings_plan',
				entityId: id,
				label: `Sparplan „${accountName(tx, old.accountId) ?? ''}“ ab ${monthShort(old.fromMonth)} gelöscht`,
				at: now
			});
			return { ok: true, deleted: old, label };
		}
	);
	if (!result.ok) return result;
	return {
		ok: true,
		accountId: result.deleted.accountId,
		label: result.label,
		token: rememberUndo(db, 'savings_plan', actor.id, result.deleted, now, {
			label: result.label,
			scope: result.deleted.accountId
		})
	};
}

/**
 * „Rückgängig“: Abschnitt mit derselben ID und allen Feldern zurückholen. Nur für das Konto
 * der Seite (`accountId`) und die Person, die gelöscht hat (Review S-K1); gibt es die Person
 * der letzten Änderung nicht mehr, bleibt der Bearbeiter leer (S-K2).
 */
export function restoreSection(
	db: Db,
	token: string,
	accountId: string,
	actor: Actor,
	now = new Date()
): SectionResult {
	const deleted = peekUndo<DeletedSection>(db, 'savings_plan', actor.id, token, now);
	if (!deleted || deleted.accountId !== accountId) {
		return { ok: false, error: 'Rückgängig ist nicht mehr möglich.' };
	}
	const result = db.transaction((tx): SectionResult => {
		const name = accountName(tx, deleted.accountId);
		if (name === null) return { ok: false, error: 'Das Konto gibt es nicht mehr.' };
		if (countSections(tx, deleted.accountId) >= LIMITS.savingsSections) {
			return { ok: false, error: TOO_MANY };
		}
		const clash = tx
			.select({ id: finSavingsPlan.id })
			.from(finSavingsPlan)
			.where(
				and(
					eq(finSavingsPlan.accountId, deleted.accountId),
					eq(finSavingsPlan.fromMonth, deleted.fromMonth)
				)
			)
			.get();
		if (clash) return { ok: false, error: DUPLICATE };
		tx.insert(finSavingsPlan)
			.values({ ...deleted, updatedBy: personOrNull(tx, deleted.updatedBy) })
			.run();
		writeAudit(tx, {
			actor,
			action: 'restore',
			entity: 'savings_plan',
			entityId: deleted.id,
			label: `Sparplan „${name}“ ab ${monthShort(deleted.fromMonth)} wiederhergestellt`,
			at: now
		});
		return { ok: true, id: deleted.id };
	});
	if (result.ok) forgetUndo(db, token);
	return result;
}

export function sectionCount(db: Db, accountId: string): number {
	return countSections(db, accountId);
}

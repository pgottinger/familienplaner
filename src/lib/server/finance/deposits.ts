/**
 * Einmalzahlungen in ein Depot: zusätzlich zur Rate des Sparplans in einem bestimmten Monat.
 * Sie gehen wie die Zulagen als weitere Einzahlung ins Soll ({@link depositInflows},
 * `loadInflows` in `savings-view.ts`). Bearbeiten mit Konfliktprüfung, Löschen sofort mit
 * „Rückgängig“ – wie die Abschnitte in `savings-plans.ts`.
 */
import { asc, count, eq } from 'drizzle-orm';
import { depositMonths } from '../../finance/deposits.ts';
import { monthShort } from '../../finance/months.ts';
import { finAccount, finSavingsDeposit } from '../db/schema.ts';
import type { Db } from '../auth/db-type.ts';
import { writeAudit, type Actor, type AuditAction } from './audit.ts';
import { LIMITS, type DepositFields } from './parse.ts';
import { personOrNull } from './savings-plans.ts';
import { forgetUndo, peekUndo, rememberUndo } from './undo.ts';

export type Deposit = typeof finSavingsDeposit.$inferSelect;

export type DepositResult = { ok: true; id: string } | { ok: false; error: string; field?: 'form' };

const TOO_MANY = `Höchstens ${LIMITS.depositsPerAccount} Einmalzahlungen je Konto.`;

/** Einmalzahlungen eines Kontos (oder aller) nach Monat. */
export function listDeposits(db: Db, accountId?: string): Deposit[] {
	const q = db.select().from(finSavingsDeposit);
	return (accountId ? q.where(eq(finSavingsDeposit.accountId, accountId)) : q)
		.orderBy(asc(finSavingsDeposit.month), asc(finSavingsDeposit.updatedAt))
		.all();
}

export function getDeposit(db: Db, id: string): Deposit | null {
	return db.select().from(finSavingsDeposit).where(eq(finSavingsDeposit.id, id)).get() ?? null;
}

/**
 * Summe der Einmalzahlungen je Konto und Monat (Konto → Monat → Cent), wiederkehrende mit
 * allen Zahlungen bis einschließlich `until`.
 */
export function depositInflows(db: Db, until: string): Map<string, Map<string, number>> {
	const out = new Map<string, Map<string, number>>();
	for (const d of listDeposits(db)) {
		const months = out.get(d.accountId) ?? new Map<string, number>();
		for (const m of depositMonths(d, until)) months.set(m, (months.get(m) ?? 0) + d.amountCents);
		out.set(d.accountId, months);
	}
	return out;
}

export function depositCount(db: Db, accountId: string): number {
	return (
		db
			.select({ n: count() })
			.from(finSavingsDeposit)
			.where(eq(finSavingsDeposit.accountId, accountId))
			.get()?.n ?? 0
	);
}

function findAccount(db: Db, id: string) {
	return db
		.select({ name: finAccount.name, kind: finAccount.kind })
		.from(finAccount)
		.where(eq(finAccount.id, id))
		.get();
}

function audit(
	db: Db,
	action: AuditAction,
	id: string,
	accountName: string,
	month: string,
	actor: Actor,
	at: Date
): void {
	const done = { create: 'angelegt', update: 'geändert', delete: 'gelöscht' } as const;
	writeAudit(db, {
		actor,
		action,
		entity: 'savings_deposit',
		entityId: id,
		label: `Einmalzahlung „${accountName}“ ${monthShort(month)} ${done[action as keyof typeof done] ?? 'wiederhergestellt'}`,
		at
	});
}

export function createDeposit(
	db: Db,
	accountId: string,
	fields: DepositFields,
	actor: Actor,
	now = new Date(),
	id: string = crypto.randomUUID()
): DepositResult {
	return db.transaction((tx): DepositResult => {
		const account = findAccount(tx, accountId);
		if (!account) return { ok: false, error: 'Konto nicht gefunden.' };
		if (account.kind !== 'depot') {
			return { ok: false, error: 'Einmalzahlungen gibt es nur bei Depots.' };
		}
		if (depositCount(tx, accountId) >= LIMITS.depositsPerAccount) {
			return { ok: false, error: TOO_MANY };
		}
		tx.insert(finSavingsDeposit)
			.values({ id, accountId, ...fields, updatedBy: actor.id, updatedAt: now })
			.run();
		audit(tx, 'create', id, account.name, fields.month, actor, now);
		return { ok: true, id };
	});
}

/** Einmalzahlung ändern; `loadedAt` = Stand beim Laden des Formulars (Konfliktprüfung). */
export function updateDeposit(
	db: Db,
	id: string,
	fields: DepositFields,
	loadedAt: number | null,
	actor: Actor,
	now = new Date()
): DepositResult {
	return db.transaction((tx): DepositResult => {
		const old = getDeposit(tx, id);
		if (!old) return { ok: false, error: 'Einmalzahlung nicht gefunden.' };
		if (loadedAt === null || old.updatedAt.getTime() !== loadedAt) {
			return {
				ok: false,
				field: 'form',
				error:
					'Die Einmalzahlung wurde inzwischen geändert. Bitte die Seite neu laden und noch einmal versuchen.'
			};
		}
		tx.update(finSavingsDeposit)
			.set({ ...fields, updatedBy: actor.id, updatedAt: now })
			.where(eq(finSavingsDeposit.id, id))
			.run();
		audit(tx, 'update', id, findAccount(tx, old.accountId)!.name, fields.month, actor, now);
		return { ok: true, id };
	});
}

/** Einmalzahlung sofort löschen und für „Rückgängig“ merken. */
export function deleteDeposit(
	db: Db,
	id: string,
	actor: Actor,
	now = new Date()
): { ok: true; token: string; label: string } | { ok: false; error: string } {
	const deleted = db.transaction((tx) => {
		const old = getDeposit(tx, id);
		if (!old) return null;
		tx.delete(finSavingsDeposit).where(eq(finSavingsDeposit.id, id)).run();
		audit(tx, 'delete', id, findAccount(tx, old.accountId)!.name, old.month, actor, now);
		return old;
	});
	if (!deleted) return { ok: false, error: 'Einmalzahlung nicht gefunden.' };
	// Kurz, damit die Leiste mit „Rückgängig“ auf 375 px passt.
	const label = `Zahlung ${monthShort(deleted.month)}`;
	return {
		ok: true,
		label,
		token: rememberUndo(db, 'savings_deposit', actor.id, deleted, now, {
			label,
			scope: deleted.accountId
		})
	};
}

/** „Rückgängig“: nur für das Konto der Seite und die Person, die gelöscht hat. */
export function restoreDeposit(
	db: Db,
	token: string,
	accountId: string,
	actor: Actor,
	now = new Date()
): DepositResult {
	const deleted = peekUndo<Deposit>(db, 'savings_deposit', actor.id, token, now);
	if (!deleted || deleted.accountId !== accountId) {
		return { ok: false, error: 'Rückgängig ist nicht mehr möglich.' };
	}
	const result = db.transaction((tx): DepositResult => {
		const account = findAccount(tx, accountId);
		if (!account) return { ok: false, error: 'Das Konto gibt es nicht mehr.' };
		if (depositCount(tx, accountId) >= LIMITS.depositsPerAccount) {
			return { ok: false, error: TOO_MANY };
		}
		tx.insert(finSavingsDeposit)
			.values({ ...deleted, updatedBy: personOrNull(tx, deleted.updatedBy) })
			.run();
		audit(tx, 'restore', deleted.id, account.name, deleted.month, actor, now);
		return { ok: true, id: deleted.id };
	});
	if (result.ok) forgetUndo(db, token);
	return result;
}

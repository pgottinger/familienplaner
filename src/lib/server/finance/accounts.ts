/**
 * Konten (Issue #114, US-3). Jedes Konto ist eine Spalte des Plans; die Reihenfolge der
 * Konten ist die Spaltenreihenfolge. Höchstens ein Hauptkonto (Kaskade, E-21).
 */
import { asc, count, eq, isNull, max, ne } from 'drizzle-orm';
import { monthOfDate } from '../../finance/months.ts';
import { toLockMode, versionState } from '../../finance/plan.ts';
import { finAccount, finPlan, finPlanLeg } from '../db/schema.ts';
import type { Db } from '../auth/db-type.ts';
import { toAccountKind, type AccountKind } from '../../finance/accounts.ts';
import { writeAudit, type Actor } from './audit.ts';
import { reorderPositions } from './order.ts';
import { LIMITS, type AccountFields } from './parse.ts';

export interface Account {
	id: string;
	name: string;
	kind: AccountKind;
	bank: string;
	ownerPersonId: string | null;
	description: string;
	position: number;
	isMain: boolean;
	liquidity: boolean;
	cycleStartDay: number;
	startBalanceCents: number;
	bufferCents: number;
	archivedAt: Date | null;
	createdAt: Date;
	updatedAt: Date;
}

function toAccount(row: typeof finAccount.$inferSelect): Account {
	return {
		id: row.id,
		name: row.name,
		kind: toAccountKind(row.kind),
		bank: row.bank,
		ownerPersonId: row.ownerPersonId,
		description: row.description,
		position: row.position,
		isMain: row.isMain,
		liquidity: row.liquidity,
		cycleStartDay: row.cycleStartDay,
		startBalanceCents: row.startBalanceCents,
		bufferCents: row.bufferCents,
		archivedAt: row.archivedAt,
		createdAt: row.createdAt,
		updatedAt: row.updatedAt
	};
}

/** Alle Konten in Spaltenreihenfolge, archivierte eingeschlossen. */
export function listAccounts(db: Db): Account[] {
	return db
		.select()
		.from(finAccount)
		.orderBy(asc(finAccount.position), asc(finAccount.createdAt))
		.all()
		.map(toAccount);
}

export function getAccount(db: Db, id: string): Account | null {
	const row = db.select().from(finAccount).where(eq(finAccount.id, id)).get();
	return row ? toAccount(row) : null;
}

export type AccountResult = { ok: true; id: string } | { ok: false; error: string };

/**
 * Macht `id` zum einzigen Hauptkonto (Bankwechsel, Review N-1). Alle **nicht gesperrten**
 * Versionen, die bisher mit dem alten Hauptkonto (oder ohne) rechneten, rechnen ab jetzt mit
 * dem neuen – je ein Protokolleintrag. Gesperrte Versionen behalten ihr Konto.
 */
function makeMain(db: Db, id: string, name: string, actor: Actor, now: Date): void {
	const previous = db
		.select({ id: finAccount.id })
		.from(finAccount)
		.where(eq(finAccount.isMain, true))
		.get()?.id;
	db.update(finAccount).set({ isMain: false }).where(ne(finAccount.id, id)).run();
	const plans = db.select().from(finPlan).all();
	const versions = plans.map((p) => ({
		id: p.id,
		validFrom: p.validFrom,
		lockMode: toLockMode(p.lockMode),
		lockedAt: p.lockedAt
	}));
	const today = monthOfDate(now);
	for (const p of plans) {
		const v = versions.find((x) => x.id === p.id)!;
		const follows = !p.mainAccountId || (previous && p.mainAccountId === previous);
		if (!follows || p.mainAccountId === id || versionState(versions, v, today).locked) continue;
		db.update(finPlan).set({ mainAccountId: id }).where(eq(finPlan.id, p.id)).run();
		writeAudit(db, {
			actor,
			action: 'update',
			entity: 'plan',
			entityId: p.id,
			label: `Version „${p.name}“: Hauptkonto jetzt „${name}“`,
			at: now
		});
	}
}

export function createAccount(
	db: Db,
	fields: AccountFields,
	actor: Actor,
	now = new Date()
): AccountResult {
	return db.transaction((tx) => {
		const n = tx.select({ n: count() }).from(finAccount).get()?.n ?? 0;
		if (n >= LIMITS.accounts) return { ok: false, error: `Höchstens ${LIMITS.accounts} Konten.` };
		const last =
			tx
				.select({ p: max(finAccount.position) })
				.from(finAccount)
				.get()?.p ?? 0;
		// Das erste Konto wird Hauptkonto, damit die Kaskade sofort rechnet (E-21).
		const isMain = fields.isMain || n === 0;
		const id = crypto.randomUUID();
		// Erst ohne Hauptkonto-Kennzeichen einfügen (eindeutiger Index), dann umstellen.
		tx.insert(finAccount)
			.values({
				id,
				...fields,
				isMain: false,
				liquidity: fields.liquidity || (isMain && n === 0),
				position: last + 1,
				createdBy: actor.id,
				createdAt: now,
				updatedBy: actor.id,
				updatedAt: now
			})
			.run();
		if (isMain) {
			makeMain(tx, id, fields.name, actor, now);
			tx.update(finAccount).set({ isMain: true }).where(eq(finAccount.id, id)).run();
		}
		writeAudit(tx, {
			actor,
			action: 'create',
			entity: 'account',
			entityId: id,
			label: `Konto „${fields.name}“ angelegt`,
			at: now
		});
		return { ok: true, id };
	});
}

export function updateAccount(
	db: Db,
	id: string,
	fields: AccountFields,
	actor: Actor,
	now = new Date()
): AccountResult {
	return db.transaction((tx) => {
		const old = tx.select().from(finAccount).where(eq(finAccount.id, id)).get();
		if (!old) return { ok: false, error: 'Konto nicht gefunden.' };
		if (fields.isMain && old.archivedAt) {
			return { ok: false, error: 'Ein archiviertes Konto kann nicht Hauptkonto sein.' };
		}
		if (fields.isMain && !old.isMain) makeMain(tx, id, fields.name, actor, now);
		tx.update(finAccount)
			.set({ ...fields, updatedBy: actor.id, updatedAt: now })
			.where(eq(finAccount.id, id))
			.run();
		writeAudit(tx, {
			actor,
			action: 'update',
			entity: 'account',
			entityId: id,
			label:
				old.name === fields.name
					? `Konto „${fields.name}“ geändert`
					: `Konto „${old.name}“ geändert (jetzt „${fields.name}“)`,
			at: now
		});
		return { ok: true, id };
	});
}

/**
 * Archivieren bzw. zurückholen (US-3). Archivierte Konten bekommen keine neuen Buchungen.
 * Das Hauptkonto lässt sich erst archivieren, wenn ein anderes Konto Hauptkonto ist.
 */
export function setAccountArchived(
	db: Db,
	id: string,
	archived: boolean,
	actor: Actor,
	now = new Date()
): AccountResult {
	return db.transaction((tx) => {
		const old = tx.select().from(finAccount).where(eq(finAccount.id, id)).get();
		if (!old) return { ok: false, error: 'Konto nicht gefunden.' };
		if (!!old.archivedAt === archived) return { ok: true, id };
		if (archived && old.isMain) {
			return {
				ok: false,
				error: 'Das Hauptkonto lässt sich erst archivieren, wenn ein anderes Konto Hauptkonto ist.'
			};
		}
		tx.update(finAccount)
			.set({
				archivedAt: archived ? now : null,
				updatedBy: actor.id,
				updatedAt: now
			})
			.where(eq(finAccount.id, id))
			.run();
		writeAudit(tx, {
			actor,
			action: archived ? 'archive' : 'unarchive',
			entity: 'account',
			entityId: id,
			label: `Konto „${old.name}“ ${archived ? 'archiviert' : 'zurückgeholt'}`,
			at: now
		});
		return { ok: true, id };
	});
}

/** Zahl der Buchungen auf einem Konto über alle Versionen (Folgen beim Löschen). */
export function accountLegCount(db: Db, id: string): number {
	return (
		db.select({ n: count() }).from(finPlanLeg).where(eq(finPlanLeg.accountId, id)).get()?.n ?? 0
	);
}

/**
 * Löschen nur ohne Buchungen (US-21; Fremdschlüssel `restrict`). Konten mit Buchungen
 * werden archiviert.
 */
export function deleteAccount(db: Db, id: string, actor: Actor, now = new Date()): AccountResult {
	return db.transaction((tx) => {
		const old = tx.select().from(finAccount).where(eq(finAccount.id, id)).get();
		if (!old) return { ok: false, error: 'Konto nicht gefunden.' };
		if (accountLegCount(tx, id) > 0) {
			return { ok: false, error: 'Das Konto hat Buchungen im Plan. Bitte archivieren.' };
		}
		// Hauptkonto einer Version oder das aktuelle Hauptkonto: nicht löschen (Review K-a).
		const usedAsMain = tx
			.select({ id: finPlan.id })
			.from(finPlan)
			.where(eq(finPlan.mainAccountId, id))
			.get();
		if (old.isMain || usedAsMain) {
			return { ok: false, error: 'Das Konto ist Hauptkonto und lässt sich nicht löschen.' };
		}
		tx.delete(finAccount).where(eq(finAccount.id, id)).run();
		writeAudit(tx, {
			actor,
			action: 'delete',
			entity: 'account',
			entityId: id,
			label: `Konto „${old.name}“ gelöscht`,
			at: now
		});
		return { ok: true, id };
	});
}

/** Ziehen: Konto vor `beforeId` bzw. hinter `afterId` (= Spaltenreihenfolge). */
export function reorderAccount(
	db: Db,
	id: string,
	beforeId: string | null,
	afterId: string | null,
	actor: Actor,
	now = new Date()
): boolean {
	return db.transaction((tx) => {
		const rows = tx
			.select({ id: finAccount.id, position: finAccount.position, name: finAccount.name })
			.from(finAccount)
			.all();
		const updates = reorderPositions(rows, id, beforeId, afterId);
		if (!updates) return false;
		for (const u of updates) {
			tx.update(finAccount).set({ position: u.position }).where(eq(finAccount.id, u.id)).run();
		}
		if (updates.length) {
			writeAudit(tx, {
				actor,
				action: 'reorder',
				entity: 'account',
				entityId: id,
				label: `Konto „${rows.find((r) => r.id === id)?.name ?? ''}“ verschoben`,
				at: now
			});
		}
		return true;
	});
}

/** Konten, auf die neue Posten buchen dürfen (nicht archiviert). */
export function activeAccountIds(db: Db): string[] {
	return db
		.select({ id: finAccount.id })
		.from(finAccount)
		.where(isNull(finAccount.archivedAt))
		.all()
		.map((r) => r.id);
}

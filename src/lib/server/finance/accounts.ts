/**
 * Konten (Issue #114, US-3). Jedes Konto ist eine Spalte des Plans; die Reihenfolge der
 * Konten ist die Spaltenreihenfolge. Ein oder mehrere Hauptkonten (Gehaltskonten, E-21);
 * sobald es Konten gibt, ist mindestens eins Hauptkonto.
 */
import { and, asc, count, eq, isNull, max, ne } from 'drizzle-orm';
import { monthOfDate } from '../../finance/months.ts';
import { toLockMode, versionState } from '../../finance/plan.ts';
import {
	finAccount,
	finBalance,
	finPension,
	finPensionYear,
	finPlan,
	finPlanLeg
} from '../db/schema.ts';
import type { Db } from '../auth/db-type.ts';
import { toAccountKind, type AccountKind } from '../../finance/accounts.ts';
import { writeAudit, type Actor } from './audit.ts';
import {
	accountNames,
	currentMainIds,
	isMainOfAnyVersion,
	setVersionMains,
	versionMainIds
} from './main-accounts.ts';
import { reorderPositions } from './order.ts';
import { LIMITS, type AccountFields } from './parse.ts';

export interface Account {
	id: string;
	name: string;
	kind: AccountKind;
	bank: string;
	ownerPersonId: string | null;
	/** Wer eine Vollmacht hat (freier Text). */
	powerOfAttorney: string;
	description: string;
	position: number;
	isMain: boolean;
	liquidity: boolean;
	cycleStartDay: number;
	startBalanceCents: number;
	startFromBalance: boolean;
	bufferCents: number;
	/** Steuern (nur Depot): Freistellungsauftrag, Teilfreistellung, Kirchensteuer. */
	taxAllowanceCents: number;
	partialExemptionBp: number;
	churchTaxBp: number;
	/** Vermögenswirksame Leistungen (nur Art `vl`): Vertragsbeginn und Auszahlung, sonst null. */
	vlStartMonth: string | null;
	vlAvailableFrom: string | null;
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
		powerOfAttorney: row.powerOfAttorney,
		description: row.description,
		position: row.position,
		isMain: row.isMain,
		liquidity: row.liquidity,
		cycleStartDay: row.cycleStartDay,
		startBalanceCents: row.startBalanceCents,
		startFromBalance: row.startFromBalance,
		bufferCents: row.bufferCents,
		taxAllowanceCents: row.taxAllowanceCents,
		partialExemptionBp: row.partialExemptionBp,
		churchTaxBp: row.churchTaxBp,
		vlStartMonth: row.vlStartMonth,
		vlAvailableFrom: row.vlAvailableFrom,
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
 * `liquidityChosen`: Im Formular wurde der Haken „Liquiditätsverlauf“ von Hand gesetzt oder
 * entfernt. Dann gilt er, auch wenn das Konto gerade Hauptkonto wird; sonst schaltet das
 * Markieren als Hauptkonto den Verlauf ein (E-21).
 */
export interface AccountOptions {
	liquidityChosen?: boolean;
}

/**
 * Überträgt das Markieren bzw. Abwählen eines Hauptkontos auf die Versionen (E-21): Alle
 * **nicht gesperrten** Versionen nehmen das Konto auf bzw. geben es ab – je ein
 * Protokolleintrag. Bliebe einer Version so kein Hauptkonto, bekommt sie die aktuellen.
 * Gesperrte Versionen behalten ihre Hauptkonten (E-4). Aufruf **nach** dem Ändern des
 * Kennzeichens am Konto, in derselben Transaktion.
 */
function syncVersionMains(db: Db, id: string, isMain: boolean, actor: Actor, now: Date): void {
	const plans = db.select().from(finPlan).all();
	const versions = plans.map((p) => ({
		id: p.id,
		validFrom: p.validFrom,
		lockMode: toLockMode(p.lockMode),
		lockedAt: p.lockedAt
	}));
	const mains = versionMainIds(db);
	const current = currentMainIds(db);
	const today = monthOfDate(now);
	for (const p of plans) {
		const v = versions.find((x) => x.id === p.id)!;
		if (versionState(versions, v, today).locked) continue;
		const before = mains.get(p.id) ?? [];
		let after = isMain ? [...before, id] : before.filter((x) => x !== id);
		if (after.length === 0) after = current;
		if (new Set(after).size === new Set(before).size && after.every((x) => before.includes(x))) {
			continue;
		}
		setVersionMains(db, p.id, after);
		const ordered = versionMainIds(db).get(p.id) ?? [];
		writeAudit(db, {
			actor,
			action: 'update',
			entity: 'plan',
			entityId: p.id,
			label: `Version „${p.name}“: Hauptkonten jetzt ${accountNames(db, ordered) || 'keine'}`,
			at: now
		});
	}
}

/** Gibt es außer `id` noch ein aktives Hauptkonto? */
function otherMainExists(db: Db, id: string): boolean {
	return !!db
		.select({ id: finAccount.id })
		.from(finAccount)
		.where(and(eq(finAccount.isMain, true), isNull(finAccount.archivedAt), ne(finAccount.id, id)))
		.get();
}

const LAST_MAIN =
	'Mindestens ein Konto muss Hauptkonto sein. Bitte erst ein anderes Konto als Hauptkonto markieren.';

export function createAccount(
	db: Db,
	fields: AccountFields,
	actor: Actor,
	now = new Date(),
	options: AccountOptions = {}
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
		tx.insert(finAccount)
			.values({
				id,
				...fields,
				isMain,
				// Hauptkonten zeigen den Liquiditätsverlauf zunächst (E-21), abschaltbar.
				liquidity: fields.liquidity || (isMain && !options.liquidityChosen),
				position: last + 1,
				createdBy: actor.id,
				createdAt: now,
				updatedBy: actor.id,
				updatedAt: now
			})
			.run();
		writeAudit(tx, {
			actor,
			action: 'create',
			entity: 'account',
			entityId: id,
			label: `Konto „${fields.name}“ angelegt`,
			at: now
		});
		if (isMain) syncVersionMains(tx, id, true, actor, now);
		return { ok: true, id };
	});
}

export function updateAccount(
	db: Db,
	id: string,
	fields: AccountFields,
	actor: Actor,
	now = new Date(),
	options: AccountOptions = {}
): AccountResult {
	return db.transaction((tx) => {
		const old = tx.select().from(finAccount).where(eq(finAccount.id, id)).get();
		if (!old) return { ok: false, error: 'Konto nicht gefunden.' };
		if (fields.isMain && old.archivedAt) {
			return { ok: false, error: 'Ein archiviertes Konto kann nicht Hauptkonto sein.' };
		}
		if (!fields.isMain && old.isMain && !otherMainExists(tx, id)) {
			return { ok: false, error: LAST_MAIN };
		}
		// Ein Vorsorgevertrag gehört zu einem Konto der Art Altersvorsorge (Stufe 4).
		if (
			old.kind === 'pension' &&
			fields.kind !== 'pension' &&
			tx
				.select({ id: finPension.accountId })
				.from(finPension)
				.where(eq(finPension.accountId, id))
				.get()
		) {
			return {
				ok: false,
				error: 'Das Konto hat einen Vorsorgevertrag. Bitte zuerst den Vertrag entfernen.'
			};
		}
		const becomesMain = fields.isMain && !old.isMain;
		tx.update(finAccount)
			.set({
				...fields,
				// Beim Markieren als Hauptkonto den Verlauf einschalten (E-21), abschaltbar.
				liquidity: fields.liquidity || (becomesMain && !options.liquidityChosen),
				updatedBy: actor.id,
				updatedAt: now
			})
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
		if (fields.isMain !== old.isMain) syncVersionMains(tx, id, fields.isMain, actor, now);
		return { ok: true, id };
	});
}

/**
 * Archivieren bzw. zurückholen (US-3). Archivierte Konten bekommen keine neuen Buchungen.
 * Ein Hauptkonto verliert beim Archivieren das Kennzeichen (auch in den nicht gesperrten
 * Versionen); das letzte Hauptkonto lässt sich nicht archivieren.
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
		if (archived && old.isMain && !otherMainExists(tx, id)) {
			return {
				ok: false,
				error:
					'Das letzte Hauptkonto lässt sich nicht archivieren. Bitte erst ein anderes Konto als Hauptkonto markieren.'
			};
		}
		tx.update(finAccount)
			.set({
				archivedAt: archived ? now : null,
				isMain: archived ? false : old.isMain,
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
		if (archived && old.isMain) syncVersionMains(tx, id, false, actor, now);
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
		// Monatsstände sind Geschichte: nicht mit dem Konto löschen (Entscheidung E1). Ein
		// Sparplan allein hindert nicht, er geht mit (cascade).
		if (
			tx.select({ m: finBalance.month }).from(finBalance).where(eq(finBalance.accountId, id)).get()
		) {
			return { ok: false, error: 'Das Konto hat Monatsstände. Bitte archivieren.' };
		}
		// Beitragsjahre der Altersvorsorge (erhaltene Zulagen) sind ebenso Geschichte (Stufe 4).
		if (
			tx
				.select({ y: finPensionYear.year })
				.from(finPensionYear)
				.where(eq(finPensionYear.accountId, id))
				.get()
		) {
			return {
				ok: false,
				error: 'Das Konto hat Beitragsjahre der Altersvorsorge. Bitte archivieren.'
			};
		}
		// Hauptkonto einer Version oder ein aktuelles Hauptkonto: nicht löschen (Review K-a).
		if (old.isMain || isMainOfAnyVersion(tx, id)) {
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

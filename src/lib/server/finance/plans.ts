/**
 * Versionen des Plans und ihre Posten (Issue #114, US-4, US-7). Eine Version gilt ab einem
 * Monat bis zum Vormonat der nächsten; eine neue entsteht als Kopie in **einer**
 * Transaktion. Gesperrte Versionen (E-4) nehmen keine Änderungen an Posten an.
 */
import { count, eq, inArray, max } from 'drizzle-orm';
import {
	finAccount,
	finCategory,
	finLoan,
	finPlan,
	finPlanItem,
	finPlanLeg
} from '../db/schema.ts';
import type { Db } from '../auth/db-type.ts';
import { euroInput } from '../../finance/money.ts';
import {
	addMonths,
	ALL_MONTHS,
	monthOfDate,
	monthShort,
	monthsOfMask
} from '../../finance/months.ts';
import {
	endsBeforeVersion,
	extendedValidTo,
	itemAmount,
	toLockMode,
	versionState,
	type PlanItem,
	type PlanVersion,
	type VersionState
} from '../../finance/plan.ts';
import { LOAN_PARTS, type LoanPart } from '../../finance/loan.ts';
import { writeAudit, type Actor } from './audit.ts';
import { accountNames, currentMainIds, setVersionMains, versionMainIds } from './main-accounts.ts';
import { reorderPositions } from './order.ts';
import { LIMITS, parseItemForm, type ItemFields, type ItemValues } from './parse.ts';

export interface Version extends PlanVersion {
	name: string;
	/** Hauptkonten der Kaskade dieser Version, in Spaltenreihenfolge (E-21). */
	mainAccountIds: string[];
	copiedFromId: string | null;
	createdAt: Date;
}

export interface VersionWithState extends Version {
	state: VersionState;
	itemCount: number;
}

/** Posten mit allem, was das Formular braucht. */
export interface FinItem extends PlanItem {
	planId: string;
	provider: string;
	/** Vertrags- oder Mitgliedsnummer. */
	contractNumber: string;
	description: string;
	dueMonths: number;
	updatedAt: Date;
	/** Verweis auf einen Kredit (E-20). */
	loanId: string | null;
	loanPart: LoanPart | null;
}

function toVersion(row: typeof finPlan.$inferSelect, mains: Map<string, string[]>): Version {
	return {
		id: row.id,
		name: row.name,
		validFrom: row.validFrom,
		lockMode: toLockMode(row.lockMode),
		lockedAt: row.lockedAt,
		mainAccountIds: mains.get(row.id) ?? [],
		copiedFromId: row.copiedFromId,
		createdAt: row.createdAt
	};
}

function allVersions(db: Db): Version[] {
	const mains = versionMainIds(db);
	return db
		.select()
		.from(finPlan)
		.all()
		.map((r) => toVersion(r, mains));
}

/** Alle Versionen, neueste zuerst, mit Zustand am Tag `now` und Zahl der Posten. */
export function listVersions(db: Db, now = new Date()): VersionWithState[] {
	const rows = allVersions(db);
	const counts = new Map(
		db
			.select({ id: finPlanItem.planId, n: count() })
			.from(finPlanItem)
			.groupBy(finPlanItem.planId)
			.all()
			.map((r) => [r.id, r.n])
	);
	const today = monthOfDate(now);
	return rows
		.map((v) => ({ ...v, state: versionState(rows, v, today), itemCount: counts.get(v.id) ?? 0 }))
		.sort((a, b) => b.validFrom.localeCompare(a.validFrom));
}

export function getVersion(db: Db, id: string, now = new Date()): VersionWithState | null {
	return listVersions(db, now).find((v) => v.id === id) ?? null;
}

export type PlanResult = { ok: true; id: string } | { ok: false; error: string; field?: string };

/**
 * Hauptkonten einer neuen Version: die der Vorlage, soweit noch aktiv; bleibt keins übrig
 * (oder ohne Vorlage), die aktuellen Hauptkonten (Review N-1: nach einem Bankwechsel nicht
 * das archivierte alte).
 */
function initialMains(db: Db, fromSource: string[]): string[] {
	const active = new Set(
		db
			.select({ id: finAccount.id, archivedAt: finAccount.archivedAt })
			.from(finAccount)
			.all()
			.filter((a) => !a.archivedAt)
			.map((a) => a.id)
	);
	const kept = fromSource.filter((id) => active.has(id));
	return kept.length ? kept : currentMainIds(db);
}

/**
 * Neue Version (US-7), leer oder als Kopie einer bestehenden mit allen Posten und
 * Buchungen (neue IDs). Alles in einer Transaktion: Ein Fehler beim Kopieren speichert
 * nichts (T-174).
 */
export function createVersion(
	db: Db,
	fields: { name: string; validFrom: string; copyFrom: string | null },
	actor: Actor,
	now = new Date()
): PlanResult {
	return db.transaction((tx) => {
		const n = tx.select({ n: count() }).from(finPlan).get()?.n ?? 0;
		if (n >= LIMITS.versions)
			return { ok: false, error: `Höchstens ${LIMITS.versions} Versionen.` };
		if (
			tx
				.select({ id: finPlan.id })
				.from(finPlan)
				.where(eq(finPlan.validFrom, fields.validFrom))
				.get()
		) {
			return {
				ok: false,
				field: 'validFrom',
				error: 'Ab diesem Monat gibt es schon eine Version.'
			};
		}
		const rows = allVersions(tx);
		const candidate: Version = {
			id: '',
			name: fields.name,
			validFrom: fields.validFrom,
			lockMode: 'auto',
			lockedAt: null,
			mainAccountIds: [],
			copiedFromId: null,
			createdAt: now
		};
		const periodError = lockedPeriodError(rows, [...rows, candidate], monthOfDate(now));
		if (periodError) return { ok: false, field: 'validFrom', error: periodError };
		let source: typeof finPlan.$inferSelect | undefined;
		if (fields.copyFrom) {
			source = tx.select().from(finPlan).where(eq(finPlan.id, fields.copyFrom)).get();
			if (!source) return { ok: false, field: 'copyFrom', error: 'Version nicht gefunden.' };
		}
		const id = crypto.randomUUID();
		tx.insert(finPlan)
			.values({
				id,
				name: fields.name,
				validFrom: fields.validFrom,
				copiedFromId: source?.id ?? null,
				createdBy: actor.id,
				createdAt: now
			})
			.run();
		setVersionMains(
			tx,
			id,
			initialMains(tx, source ? (versionMainIds(tx).get(source.id) ?? []) : [])
		);
		if (source) {
			const items = tx.select().from(finPlanItem).where(eq(finPlanItem.planId, source.id)).all();
			const legs = items.length
				? tx
						.select()
						.from(finPlanLeg)
						.where(
							inArray(
								finPlanLeg.itemId,
								items.map((i) => i.id)
							)
						)
						.all()
				: [];
			const newIds = new Map(items.map((i) => [i.id, crypto.randomUUID()]));
			for (const item of items) {
				tx.insert(finPlanItem)
					.values({
						...item,
						id: newIds.get(item.id)!,
						planId: id,
						updatedBy: actor.id,
						updatedAt: now
					})
					.run();
			}
			for (const leg of legs) {
				tx.insert(finPlanLeg)
					.values({ ...leg, itemId: newIds.get(leg.itemId)! })
					.run();
			}
		}
		writeAudit(tx, {
			actor,
			action: 'create',
			entity: 'plan',
			entityId: id,
			label: source
				? `Version „${fields.name}“ als Kopie von „${source.name}“ angelegt`
				: `Version „${fields.name}“ angelegt`,
			at: now
		});
		return { ok: true, id };
	});
}

/** Gesperrte Versionen mit ihrem Zeitraum (id → Beginn und Ende). */
function lockedPeriods(
	rows: Version[],
	todayMonth: string
): Map<string, { validFrom: string; validTo: string | null }> {
	const out = new Map<string, { validFrom: string; validTo: string | null }>();
	for (const v of rows) {
		const state = versionState(rows, v, todayMonth);
		if (state.locked) out.set(v.id, { validFrom: v.validFrom, validTo: state.validTo });
	}
	return out;
}

/**
 * Würde eine Änderung (Zeilen vorher → nachher) eine gesperrte Version berühren? Gesperrt
 * heißt: Sie bleibt gesperrt, und ihr Zeitraum bleibt gleich (W-a: kein Einschub einer
 * neuen Version und kein Verschieben in ihren Zeitraum). Ausnahme: Hat sie noch kein Ende
 * (die neueste Version), darf eine neue Version sie ablösen – der normale Jahreswechsel –,
 * aber nur ab dem aktuellen Monat: Ihr neues Ende darf nicht vor dem Vormonat liegen, sonst
 * ließe sich rückwirkend in ihren gesperrten Zeitraum buchen (Review W-b).
 * Gibt die Fehlermeldung zurück oder null.
 */
function lockedPeriodError(before: Version[], after: Version[], todayMonth: string): string | null {
	const was = lockedPeriods(before, todayMonth);
	const now = lockedPeriods(after, todayMonth);
	for (const [id, period] of was) {
		const name = before.find((v) => v.id === id)?.name ?? '';
		if (!after.some((v) => v.id === id)) continue; // die Version selbst wird gelöscht
		const next = now.get(id);
		if (!next) {
			return `Das würde die gesperrte Version „${name}“ wieder bearbeitbar machen. Bitte diese erst entsperren.`;
		}
		const replaced =
			period.validTo === null && next.validTo !== null && next.validTo >= addMonths(todayMonth, -1);
		const sameEnd = next.validTo === period.validTo || replaced;
		if (next.validFrom !== period.validFrom || !sameEnd) {
			return `Das liegt im Zeitraum der gesperrten Version „${name}“. Bitte diese erst entsperren.`;
		}
	}
	return null;
}

/** Gleiche Menge von IDs (Reihenfolge egal)? */
function sameIds(a: string[], b: string[]): boolean {
	const x = new Set(a);
	const y = new Set(b);
	return x.size === y.size && [...x].every((id) => y.has(id));
}

const LOCKED_VERSION = 'Diese Version ist gesperrt. Zum Ändern bitte erst entsperren.';

/**
 * Name, Beginn und Hauptkonten einer Version ändern. Gesperrte Versionen bleiben unverändert
 * (E-4), und eine Änderung des Beginns darf keine **andere** gesperrte Version entsperren
 * (sonst ließe sich die Sperre über einen Umweg umgehen: Beginn verschieben, Posten
 * ändern, Beginn zurück).
 */
export function updateVersion(
	db: Db,
	id: string,
	fields: {
		name: string;
		validFrom: string;
		mainAccountIds: string[];
		/**
		 * Hauptkonten, wie das Formular sie geladen hat. Weichen die aktuellen ab (inzwischen am
		 * Konto markiert oder abgewählt), wird abgelehnt statt still zurückgesetzt.
		 */
		loadedMainAccountIds?: string[];
	},
	actor: Actor,
	now = new Date()
): PlanResult {
	return db.transaction((tx) => {
		const rows = allVersions(tx);
		const old = rows.find((v) => v.id === id);
		if (!old) return { ok: false, error: 'Version nicht gefunden.' };
		const today = monthOfDate(now);
		if (versionState(rows, old, today).locked) return { ok: false, error: LOCKED_VERSION };
		if (rows.some((v) => v.id !== id && v.validFrom === fields.validFrom)) {
			return {
				ok: false,
				field: 'validFrom',
				error: 'Ab diesem Monat gibt es schon eine Version.'
			};
		}
		const periodError = lockedPeriodError(
			rows,
			rows.map((v) => (v.id === id ? { ...v, validFrom: fields.validFrom } : v)),
			today
		);
		if (periodError) return { ok: false, field: 'validFrom', error: periodError };
		if (fields.loadedMainAccountIds && !sameIds(fields.loadedMainAccountIds, old.mainAccountIds)) {
			return {
				ok: false,
				field: 'mainAccountIds',
				error:
					'Die Hauptkonten dieser Version wurden inzwischen geändert. Bitte die Seite neu laden und noch einmal versuchen.'
			};
		}
		const accounts = new Map(
			tx
				.select({ id: finAccount.id, archivedAt: finAccount.archivedAt })
				.from(finAccount)
				.all()
				.map((a) => [a.id, a])
		);
		for (const accountId of fields.mainAccountIds) {
			const account = accounts.get(accountId);
			// Ein archiviertes Konto nur, wenn es schon Hauptkonto der Version ist (N-1).
			if (!account || (account.archivedAt && !old.mainAccountIds.includes(accountId))) {
				return { ok: false, field: 'mainAccountIds', error: 'Bitte nur vorhandene Konten wählen.' };
			}
		}
		tx.update(finPlan)
			.set({ name: fields.name, validFrom: fields.validFrom })
			.where(eq(finPlan.id, id))
			.run();
		setVersionMains(tx, id, fields.mainAccountIds);
		const mains = versionMainIds(tx).get(id) ?? [];
		const mainsChanged = !sameIds(mains, old.mainAccountIds);
		writeAudit(tx, {
			actor,
			action: 'update',
			entity: 'plan',
			entityId: id,
			label:
				(old.name === fields.name
					? `Version „${fields.name}“ geändert`
					: `Version „${old.name}“ geändert (jetzt „${fields.name}“)`) +
				(mainsChanged ? `; Hauptkonten jetzt ${accountNames(tx, mains) || 'keine'}` : ''),
			at: now
		});
		return { ok: true, id };
	});
}

/**
 * Sperren bzw. entsperren (E-4).
 * - **Entsperren:** Eine abgelöste Version wird bearbeitbar (`unlocked`); eine von Hand
 *   gesperrte, noch geltende Version kehrt zum Normalfall zurück (`auto`).
 * - **(Wieder) sperren:** Ist eine neuere Version schon in Kraft, genügt `auto` (dann gilt
 *   die automatische Sperre wieder); sonst sofort von Hand (`locked`).
 * Gibt false zurück, wenn die Version fehlt oder sich nichts ändert.
 */
export function setVersionLock(
	db: Db,
	id: string,
	locked: boolean,
	actor: Actor,
	now = new Date()
): boolean {
	return db.transaction((tx) => {
		const rows = allVersions(tx);
		const old = rows.find((v) => v.id === id);
		if (!old) return false;
		const state = versionState(rows, old, monthOfDate(now));
		if (state.locked === locked) return false;
		const set = locked
			? state.superseded
				? { lockMode: 'auto', lockedAt: null }
				: { lockMode: 'locked', lockedAt: now }
			: state.superseded
				? { lockMode: 'unlocked', lockedAt: null }
				: { lockMode: 'auto', lockedAt: null };
		tx.update(finPlan).set(set).where(eq(finPlan.id, id)).run();
		writeAudit(tx, {
			actor,
			action: locked ? 'lock' : 'unlock',
			entity: 'plan',
			entityId: id,
			label: `Version „${old.name}“ ${locked ? 'gesperrt' : 'entsperrt'}`,
			at: now
		});
		return true;
	});
}

/** Version mit allen Posten löschen (Rückfrage in der Oberfläche, US-21); gesperrte erst nach dem Entsperren. */
export function deleteVersion(db: Db, id: string, actor: Actor, now = new Date()): PlanResult {
	return db.transaction((tx) => {
		const rows = allVersions(tx);
		const old = rows.find((v) => v.id === id);
		if (!old) return { ok: false, error: 'Version nicht gefunden.' };
		if (versionState(rows, old, monthOfDate(now)).locked) {
			return { ok: false, error: LOCKED_VERSION };
		}
		const periodError = lockedPeriodError(
			rows,
			rows.filter((v) => v.id !== id),
			monthOfDate(now)
		);
		if (periodError) return { ok: false, error: periodError };
		tx.delete(finPlan).where(eq(finPlan.id, id)).run();
		writeAudit(tx, {
			actor,
			action: 'delete',
			entity: 'plan',
			entityId: id,
			label: `Version „${old.name}“ gelöscht`,
			at: now
		});
		return { ok: true, id };
	});
}

// ---------------------------------------------------------------------------
// Posten

function toItems(
	rows: (typeof finPlanItem.$inferSelect)[],
	legs: (typeof finPlanLeg.$inferSelect)[]
): FinItem[] {
	const byItem = new Map<string, (typeof finPlanLeg.$inferSelect)[]>();
	for (const leg of legs) byItem.set(leg.itemId, [...(byItem.get(leg.itemId) ?? []), leg]);
	return rows
		.map((r) => ({
			id: r.id,
			planId: r.planId,
			kind: ['income', 'expense', 'transfer'].includes(r.kind) ? r.kind : 'expense',
			name: r.name,
			categoryId: r.categoryId,
			basis: r.amountBasis === 'year' ? ('year' as const) : ('month' as const),
			bookingDay: r.bookingDay,
			validFrom: r.validFrom,
			validTo: r.validTo,
			endUncertain: r.endUncertain,
			position: r.position,
			provider: r.provider,
			contractNumber: r.contractNumber,
			description: r.description,
			dueMonths: r.dueMonths,
			updatedAt: r.updatedAt,
			loanId: r.loanId,
			loanPart:
				r.loanId && (LOAN_PARTS as readonly string[]).includes(r.loanPart ?? '')
					? (r.loanPart as LoanPart)
					: null,
			legs: (byItem.get(r.id) ?? [])
				.sort(
					(a, b) => Number(a.amountCents > 0) - Number(b.amountCents > 0) || a.position - b.position
				)
				.map((l) => ({ accountId: l.accountId, amountCents: l.amountCents }))
		}))
		.sort((a, b) => a.position - b.position);
}

/** Alle Posten einer Version (eine Abfrage je Tabelle, T-252). */
export function listItems(db: Db, planId: string): FinItem[] {
	const rows = db.select().from(finPlanItem).where(eq(finPlanItem.planId, planId)).all();
	const legs = rows.length
		? db
				.select()
				.from(finPlanLeg)
				.where(
					inArray(
						finPlanLeg.itemId,
						rows.map((r) => r.id)
					)
				)
				.all()
		: [];
	return toItems(rows, legs);
}

/** Posten aller Versionen auf einmal (Export). */
export function listAllItems(db: Db): FinItem[] {
	return toItems(db.select().from(finPlanItem).all(), db.select().from(finPlanLeg).all());
}

export function getItem(db: Db, id: string): FinItem | null {
	const row = db.select().from(finPlanItem).where(eq(finPlanItem.id, id)).get();
	if (!row) return null;
	return toItems([row], db.select().from(finPlanLeg).where(eq(finPlanLeg.itemId, id)).all())[0];
}

/** Formularwerte eines Postens (Bearbeiten und „Rückgängig“). */
export function itemValues(item: FinItem): ItemValues {
	const targets = item.legs.filter((l) => l.amountCents > 0);
	const due = monthsOfMask(item.dueMonths);
	return {
		kind: item.kind,
		name: item.name,
		categoryId: item.categoryId,
		amount: euroInput(itemAmount(item)),
		basis: item.basis,
		account:
			(item.kind === 'income' ? targets[0] : item.legs.find((l) => l.amountCents < 0))?.accountId ??
			'',
		to: item.kind === 'transfer' ? targets.map((t) => t.accountId) : [],
		toAmount: item.kind === 'transfer' ? targets.map((t) => euroInput(t.amountCents)) : [],
		bookingDay: item.bookingDay ? String(item.bookingDay) : '',
		dueMonths: item.dueMonths === ALL_MONTHS ? [] : due.map(String),
		validFrom: item.validFrom ?? '',
		validTo: item.validTo ?? '',
		endUncertain: item.endUncertain,
		provider: item.provider,
		contractNumber: item.contractNumber,
		description: item.description,
		loan: item.loanId ?? '',
		// Ohne Verweis: „als“ nach dem Namen vorwählen (Review F11).
		loanPart: item.loanPart ?? (/sondertilgung/i.test(item.name) ? 'special' : 'payment')
	};
}

export type ItemResult = { ok: true; id: string } | { ok: false; error: string };

const LOCKED_ERROR = 'Diese Version ist gesperrt. Zum Ändern bitte erst entsperren.';

function versionLocked(db: Db, planId: string, now: Date): boolean | null {
	const v = getVersion(db, planId, now);
	return v ? v.state.locked : null;
}

function writeLegs(db: Db, itemId: string, fields: ItemFields): void {
	db.delete(finPlanLeg).where(eq(finPlanLeg.itemId, itemId)).run();
	fields.legs.forEach((leg, position) => {
		db.insert(finPlanLeg)
			.values({ itemId, accountId: leg.accountId, amountCents: leg.amountCents, position })
			.run();
	});
}

function itemRow(fields: ItemFields) {
	return {
		kind: fields.kind,
		name: fields.name,
		categoryId: fields.categoryId,
		amountBasis: fields.basis,
		dueMonths: fields.dueMonths,
		bookingDay: fields.bookingDay,
		validFrom: fields.validFrom,
		validTo: fields.validTo,
		endUncertain: fields.endUncertain,
		provider: fields.provider,
		contractNumber: fields.contractNumber,
		description: fields.description,
		loanId: fields.loanId,
		loanPart: fields.loanId ? fields.loanPart : null
	};
}

/** Posten anlegen (am Ende der Version) bzw. an alter Position wiederherstellen. */
export function createItem(
	db: Db,
	planId: string,
	fields: ItemFields,
	actor: Actor,
	now = new Date(),
	options: { position?: number; restore?: boolean } = {}
): ItemResult {
	return db.transaction((tx) => {
		const locked = versionLocked(tx, planId, now);
		if (locked === null) return { ok: false, error: 'Version nicht gefunden.' };
		if (locked) return { ok: false, error: LOCKED_ERROR };
		const n =
			tx.select({ n: count() }).from(finPlanItem).where(eq(finPlanItem.planId, planId)).get()?.n ??
			0;
		if (n >= LIMITS.itemsPerVersion) {
			return { ok: false, error: `Höchstens ${LIMITS.itemsPerVersion} Posten je Version.` };
		}
		const last =
			tx
				.select({ p: max(finPlanItem.position) })
				.from(finPlanItem)
				.where(eq(finPlanItem.planId, planId))
				.get()?.p ?? 0;
		const id = crypto.randomUUID();
		tx.insert(finPlanItem)
			.values({
				id,
				planId,
				...itemRow(fields),
				position: options.position ?? last + 1,
				updatedBy: actor.id,
				updatedAt: now
			})
			.run();
		writeLegs(tx, id, fields);
		writeAudit(tx, {
			actor,
			action: options.restore ? 'restore' : 'create',
			entity: 'item',
			entityId: id,
			label: `Posten „${fields.name}“ ${options.restore ? 'wiederhergestellt' : 'angelegt'}`,
			at: now
		});
		return { ok: true, id };
	});
}

export function updateItem(
	db: Db,
	id: string,
	fields: ItemFields,
	actor: Actor,
	now = new Date()
): ItemResult {
	return db.transaction((tx) => {
		const old = tx.select().from(finPlanItem).where(eq(finPlanItem.id, id)).get();
		if (!old) return { ok: false, error: 'Posten nicht gefunden.' };
		if (versionLocked(tx, old.planId, now)) return { ok: false, error: LOCKED_ERROR };
		tx.update(finPlanItem)
			.set({ ...itemRow(fields), updatedBy: actor.id, updatedAt: now })
			.where(eq(finPlanItem.id, id))
			.run();
		writeLegs(tx, id, fields);
		writeAudit(tx, {
			actor,
			action: 'update',
			entity: 'item',
			entityId: id,
			label: `Posten „${fields.name}“ geändert`,
			at: now
		});
		return { ok: true, id };
	});
}

/**
 * Posten für den Zeitraum der Version übernehmen (Issue #154): Endet er vor ihrem Beginn
 * (nach dem Kopieren), gilt er danach bis zum Ende der Version (`extendedValidTo`). Sonst
 * ändert sich nichts (`changed: false`), etwa bei doppeltem Tippen.
 */
export function extendItem(
	db: Db,
	id: string,
	actor: Actor,
	now = new Date()
):
	| { ok: true; id: string; name: string; changed: boolean; validTo: string }
	| { ok: false; error: string } {
	return db.transaction((tx) => {
		const old = tx.select().from(finPlanItem).where(eq(finPlanItem.id, id)).get();
		if (!old) return { ok: false, error: 'Posten nicht gefunden.' };
		const version = getVersion(tx, old.planId, now);
		if (!version) return { ok: false, error: 'Version nicht gefunden.' };
		if (version.state.locked) return { ok: false, error: LOCKED_ERROR };
		const validTo = extendedValidTo(version, version.state);
		if (!endsBeforeVersion(old, version.validFrom)) {
			return { ok: true, id, name: old.name, changed: false, validTo: old.validTo ?? '' };
		}
		tx.update(finPlanItem)
			.set({ validTo, updatedBy: actor.id, updatedAt: now })
			.where(eq(finPlanItem.id, id))
			.run();
		writeAudit(tx, {
			actor,
			action: 'update',
			entity: 'item',
			entityId: id,
			label: `Posten „${old.name}“ für Version „${version.name}“ übernommen (gültig bis ${monthShort(validTo)})`,
			at: now
		});
		return { ok: true, id, name: old.name, changed: true, validTo };
	});
}

/**
 * Posten innerhalb seiner Kategorie verschieben (Ziehen wie überall: einfügen, nicht
 * tauschen). `beforeId`/`afterId` müssen Posten derselben Version und Kategorie sein, sonst
 * wird abgelehnt. Gerechnet wird über alle Posten der Version, damit die Reihenfolge der
 * übrigen Kategorien (und der Stufen der Kaskade) unverändert bleibt.
 */
export function reorderItem(
	db: Db,
	id: string,
	beforeId: string | null,
	afterId: string | null,
	actor: Actor,
	now = new Date()
): ItemResult {
	return db.transaction((tx) => {
		const item = tx.select().from(finPlanItem).where(eq(finPlanItem.id, id)).get();
		if (!item) return { ok: false, error: 'Posten nicht gefunden.' };
		if (versionLocked(tx, item.planId, now)) return { ok: false, error: LOCKED_ERROR };
		const rows = tx
			.select({
				id: finPlanItem.id,
				position: finPlanItem.position,
				categoryId: finPlanItem.categoryId
			})
			.from(finPlanItem)
			.where(eq(finPlanItem.planId, item.planId))
			.all();
		const sameCategory = (other: string | null) =>
			!other || rows.some((r) => r.id === other && r.categoryId === item.categoryId);
		if (!sameCategory(beforeId) || !sameCategory(afterId)) {
			return { ok: false, error: 'Posten lassen sich nur innerhalb ihrer Kategorie verschieben.' };
		}
		const updates = reorderPositions(rows, id, beforeId, afterId);
		if (!updates) return { ok: false, error: 'Posten nicht gefunden.' };
		for (const u of updates) {
			tx.update(finPlanItem).set({ position: u.position }).where(eq(finPlanItem.id, u.id)).run();
		}
		if (updates.length) {
			writeAudit(tx, {
				actor,
				action: 'reorder',
				entity: 'item',
				entityId: id,
				label: `Posten „${item.name}“ verschoben`,
				at: now
			});
		}
		return { ok: true, id };
	});
}

/**
 * Formular für einen Nachfolger (z. B. neues Gehalt): alle Werte des alten Postens, gültig ab
 * Beginn der Version bis zu ihrem Ende wie beim Übernehmen (`extendedValidTo`). Die Beträge bleiben leer
 * und stehen als `defaults` grau im Feld; leer gespeichert gelten sie (`fillSuccessorDefaults`).
 */
export function successorValues(
	item: FinItem,
	version: VersionWithState
): { values: ItemValues; defaults: { amount: string; toAmount: string[] } } {
	const old = itemValues(item);
	return {
		values: {
			...old,
			amount: '',
			toAmount: old.toAmount.map(() => ''),
			validFrom: version.validFrom,
			validTo: extendedValidTo(version, version.state)
		},
		defaults: { amount: old.amount, toAmount: old.toAmount }
	};
}

/**
 * Leere Beträge des Nachfolgers mit den bisherigen füllen. Die Beträge der Zielkonten nur,
 * wenn auch der Gesamtbetrag leer blieb – sonst ginge die Umbuchung nicht mehr auf.
 */
export function fillSuccessorDefaults(
	values: ItemValues,
	defaults: { amount: string; toAmount: string[] }
): ItemValues {
	if (values.amount.trim()) return values;
	return {
		...values,
		amount: defaults.amount,
		toAmount: values.toAmount.map((a, i) => (a.trim() ? a : (defaults.toAmount[i] ?? '')))
	};
}

/**
 * Posten durch einen Nachfolger ersetzen: alten löschen und den neuen an seiner Stelle
 * anlegen, in **einer** Transaktion (scheitert etwas, bleibt der alte). Ein Eintrag im
 * Protokoll.
 */
export function replaceItem(
	db: Db,
	oldId: string,
	fields: ItemFields,
	actor: Actor,
	now = new Date()
): ItemResult {
	return db.transaction((tx) => {
		const old = tx.select().from(finPlanItem).where(eq(finPlanItem.id, oldId)).get();
		if (!old) return { ok: false, error: 'Der bisherige Posten wurde inzwischen gelöscht.' };
		if (versionLocked(tx, old.planId, now)) return { ok: false, error: LOCKED_ERROR };
		tx.delete(finPlanItem).where(eq(finPlanItem.id, oldId)).run();
		const id = crypto.randomUUID();
		tx.insert(finPlanItem)
			.values({
				id,
				planId: old.planId,
				...itemRow(fields),
				position: old.position,
				updatedBy: actor.id,
				updatedAt: now
			})
			.run();
		writeLegs(tx, id, fields);
		writeAudit(tx, {
			actor,
			action: 'create',
			entity: 'item',
			entityId: id,
			label: `Posten „${old.name}“ durch Nachfolger „${fields.name}“ ersetzt`,
			at: now
		});
		return { ok: true, id };
	});
}

export type DeletedItem = { planId: string; position: number; values: ItemValues };

/**
 * Gelöschte Posten für „Rückgängig“ (Review K-b): Der Server merkt sich den Posten kurz unter
 * einem Zufallsschlüssel; der Browser schickt nur diesen Schlüssel zurück, nie die Werte.
 * Liegt im Speicher (je Datenbank), ein Neustart verwirft ihn. Die Leiste mit „Rückgängig“
 * steht 8 Sekunden; der Schlüssel gilt 10 Minuten, damit es auch bei langsamem Netz oder
 * ohne JavaScript (Leiste bleibt bis zur nächsten Aktion) noch klappt.
 */
const UNDO_MS = 10 * 60 * 1000;
const undoStore = new WeakMap<Db, Map<string, { deleted: DeletedItem; until: number }>>();

function rememberDeleted(db: Db, deleted: DeletedItem, now: Date): string {
	let store = undoStore.get(db);
	if (!store) {
		store = new Map();
		undoStore.set(db, store);
	}
	for (const [key, entry] of store) if (entry.until < now.getTime()) store.delete(key);
	const token = crypto.randomUUID();
	store.set(token, { deleted, until: now.getTime() + UNDO_MS });
	return token;
}

type DeleteResult =
	{ ok: true; deleted: DeletedItem; token: string } | { ok: false; error: string };

/** Löscht einen Posten sofort und gibt zurück, was „Rückgängig“ braucht (US-21). */
export function deleteItem(db: Db, id: string, actor: Actor, now = new Date()): DeleteResult {
	return removeItem(db, id, actor, now, false);
}

/**
 * Posten nicht in die Version übernehmen (Gegenstück zu `extendItem`): entfernt ihn nur aus
 * dieser Version, mit „Rückgängig“ wie beim Löschen. Gilt er inzwischen (z. B. auf einem
 * anderen Gerät übernommen), bleibt er stehen.
 */
export function skipItem(db: Db, id: string, actor: Actor, now = new Date()): DeleteResult {
	return removeItem(db, id, actor, now, true);
}

function removeItem(db: Db, id: string, actor: Actor, now: Date, skip: boolean): DeleteResult {
	const result = db.transaction(
		(tx): { ok: true; deleted: DeletedItem } | { ok: false; error: string } => {
			const item = getItem(tx, id);
			if (!item) return { ok: false, error: 'Posten nicht gefunden.' };
			const version = getVersion(tx, item.planId, now);
			if (!version) return { ok: false, error: 'Version nicht gefunden.' };
			if (version.state.locked) return { ok: false, error: LOCKED_ERROR };
			if (skip && !endsBeforeVersion(item, version.validFrom)) {
				return { ok: false, error: `„${item.name}“ gilt in dieser Version bereits.` };
			}
			tx.delete(finPlanItem).where(eq(finPlanItem.id, id)).run();
			writeAudit(tx, {
				actor,
				action: 'delete',
				entity: 'item',
				entityId: id,
				label: skip
					? `Posten „${item.name}“ nicht in Version „${version.name}“ übernommen`
					: `Posten „${item.name}“ gelöscht`,
				at: now
			});
			return {
				ok: true,
				deleted: { planId: item.planId, position: item.position, values: itemValues(item) }
			};
		}
	);
	if (!result.ok) return result;
	return { ...result, token: rememberDeleted(db, result.deleted, now) };
}

/** Posten aller Versionen nach Plan-ID (für Vergleich und Export). */
export function itemsByPlan(items: FinItem[]): Map<string, FinItem[]> {
	const map = new Map<string, FinItem[]>();
	for (const item of items) map.set(item.planId, [...(map.get(item.planId) ?? []), item]);
	return map;
}

/**
 * „Rückgängig“ nach dem Löschen (US-21): holt den gemerkten Posten zum Schlüssel aus
 * `deleteItem`, prüft ihn wie beim Anlegen und legt ihn an seiner alten Position wieder an.
 * Archivierte Konten sind nur erlaubt, wenn sie schon im gelöschten Posten waren (F-W1,
 * K-b). Jeder Schlüssel gilt einmal.
 */
export function restoreDeletedItem(
	db: Db,
	token: string,
	actor: Actor,
	now = new Date()
): ItemResult {
	const store = undoStore.get(db);
	const entry = store?.get(token);
	if (!entry || entry.until < now.getTime()) {
		return { ok: false, error: 'Rückgängig ist nicht mehr möglich.' };
	}
	const { deleted } = entry;
	const own = new Set([deleted.values.account, ...deleted.values.to]);
	const categoryIds = db
		.select({ id: finCategory.id })
		.from(finCategory)
		.all()
		.map((c) => c.id);
	const accountIds = db
		.select({ id: finAccount.id, archivedAt: finAccount.archivedAt })
		.from(finAccount)
		.all()
		.filter((a) => !a.archivedAt || own.has(a.id))
		.map((a) => a.id);
	// Ist der Kredit inzwischen gelöscht, kommt der Posten ohne Verweis zurück.
	const loanIds = db
		.select({ id: finLoan.id })
		.from(finLoan)
		.all()
		.map((l) => l.id);
	const values = loanIds.includes(deleted.values.loan)
		? deleted.values
		: { ...deleted.values, loan: '' };
	const { fields } = parseItemForm(values, categoryIds, accountIds, loanIds);
	if (!fields) return { ok: false, error: 'Wiederherstellen nicht möglich.' };
	const result = createItem(db, deleted.planId, fields, actor, now, {
		position: deleted.position,
		restore: true
	});
	if (result.ok) store?.delete(token);
	return result;
}

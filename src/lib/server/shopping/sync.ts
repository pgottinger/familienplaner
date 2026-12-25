import { and, eq, isNotNull, lt } from 'drizzle-orm';
import { person, shoppingItem, shoppingSyncOp } from '../db/schema.ts';
import type { Db } from '../auth/db-type.ts';
import { isAmountCents } from '../../shopping/amount.ts';
import { clampClientTime } from '../../score/undo.ts';
import {
	MAX_FINISH_ITEMS,
	RETRY_STATUSES,
	SYNC_PROTOCOL_VERSION,
	type FinishOp,
	type SyncOp,
	type SyncResult,
	type SyncStatus
} from '../../shopping/ops.ts';
import { getArticle } from './articles.ts';
import { addItem, addSuggestion, finishShopping, getItem } from './items.ts';
import { getList } from './lists.ts';
import { cleanText, LIMITS } from './text.ts';

/** Höchstzahl Operationen je Abgleich. */
export const MAX_SYNC_OPS = 500;
/** Verarbeitete Operationen so lange merken (für doppelt gesendete Stapel). */
export const SYNC_OP_RETENTION_DAYS = 60;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(v: unknown): v is string {
	return typeof v === 'string' && UUID.test(v);
}

function optionalText(v: unknown): string | null | undefined {
	if (v === null || v === undefined) return null;
	return typeof v === 'string' ? v : undefined;
}

/**
 * Liest eine Operation aus dem JSON-Body. Gibt `null` zurück, wenn nicht einmal
 * die ID brauchbar ist (dann gibt es nichts zurückzumelden), sonst die Operation
 * oder `{ id, invalid: true }`.
 */
export function parseSyncOp(raw: unknown): SyncOp | { id: string; invalid: true } | null {
	if (typeof raw !== 'object' || raw === null) return null;
	const o = raw as Record<string, unknown>;
	if (!isUuid(o.id)) return null;
	const invalid = { id: o.id, invalid: true as const };
	if (!isUuid(o.listId)) return invalid;
	if (typeof o.at !== 'number' || !Number.isFinite(o.at) || o.at <= 0) return invalid;
	if (o.type === 'finish') {
		const ids = o.itemIds;
		if (!Array.isArray(ids) || ids.length === 0 || ids.length > MAX_FINISH_ITEMS) return invalid;
		if (!ids.every(isUuid)) return invalid;
		const amountCents = o.amountCents ?? null;
		if (amountCents !== null && !isAmountCents(amountCents)) return invalid;
		const personId = o.personId ?? null;
		if (personId !== null && !isUuid(personId)) return invalid;
		return {
			id: o.id,
			type: 'finish',
			listId: o.listId,
			at: o.at,
			itemIds: [...new Set(ids)],
			amountCents,
			personId
		};
	}
	if (!isUuid(o.itemId)) return invalid;
	const base = { id: o.id, listId: o.listId, itemId: o.itemId, at: o.at };
	if (o.type === 'check') {
		if (typeof o.checked !== 'boolean') return invalid;
		return { ...base, type: 'check', checked: o.checked };
	}
	const name = typeof o.name === 'string' ? cleanText(o.name) : '';
	const quantity = optionalText(o.quantity);
	if (quantity === undefined) return invalid;
	const q = quantity ? cleanText(quantity) : null;
	if (o.type === 'add') {
		if (!name || [...name].length > LIMITS.name) return invalid;
		if (q && [...q].length > LIMITS.quantity) return invalid;
		return { ...base, type: 'add', name, quantity: q };
	}
	if (o.type === 'suggest') {
		if (!isUuid(o.articleId)) return invalid;
		return { ...base, type: 'suggest', articleId: o.articleId, name, quantity: q };
	}
	return invalid;
}

/**
 * Eintrags-ID auf dem Server: die vom Gerät vergebene, oder – falls der Server
 * beim Hinzufügen einen vorhandenen Eintrag genommen hat – dessen ID.
 */
function resolveItemId(db: Db, clientItemId: string): string {
	const mapped = db
		.select({ itemId: shoppingSyncOp.itemId })
		.from(shoppingSyncOp)
		.where(and(eq(shoppingSyncOp.clientItemId, clientItemId), isNotNull(shoppingSyncOp.itemId)))
		.get();
	return mapped?.itemId ?? clientItemId;
}

/**
 * Abhaken mit Konfliktregeln:
 * - Abhaken: bleibt abgehakt; `checkedAt` = frühester Zeitpunkt, `checkedBy` = wer zuerst.
 * - Zurücknehmen: nur, wenn der Haken nicht erst nach dem Zurücknehmen gesetzt wurde
 *   (sonst `stale`).
 * Der Zeitpunkt kommt vom Gerät (Kaufzeit), ist aber höchstens „jetzt“ und gespeichert
 * höchstens `MAX_BACKDATE_DAYS` zurück (TM-06). Für die Frage „überholt?“ beim
 * Zurücknehmen zählt der ungekürzte Zeitpunkt, damit die Konfliktregel nicht kippt.
 */
function applyCheck(
	db: Db,
	op: Extract<SyncOp, { type: 'check' }>,
	personId: string | null,
	now: Date
): { status: SyncStatus; itemId?: string } {
	const itemId = resolveItemId(db, op.itemId);
	const item = getItem(db, op.listId, itemId);
	if (!item) return { status: 'gone' };
	const at = clampClientTime(op.at, now);

	if (op.checked) {
		if (!item.checkedAt || at.getTime() < item.checkedAt.getTime()) {
			db.update(shoppingItem)
				.set({ checkedAt: at, checkedBy: personId })
				.where(eq(shoppingItem.id, item.id))
				.run();
		}
		return { status: 'ok', itemId: item.id };
	}
	if (!item.checkedAt) return { status: 'ok', itemId: item.id };
	if (item.checkedAt.getTime() > Math.min(op.at, now.getTime())) {
		return { status: 'stale', itemId: item.id };
	}
	db.update(shoppingItem)
		.set({ checkedAt: null, checkedBy: null })
		.where(eq(shoppingItem.id, item.id))
		.run();
	return { status: 'ok', itemId: item.id };
}

export interface SyncOptions {
	/**
	 * Abgleich vom Familiengerät: Einkauf abschließen zählt für die Person aus der
	 * Operation („Wer bist du?“), sofern es sie gibt – sonst für niemanden.
	 */
	device?: boolean;
}

/**
 * Einkauf abschließen (Issue #62) mit Konfliktregeln:
 * - Es zählen nur die Einträge, die auf dem Gerät im Wagen lagen und auf dem Server
 *   noch abgehakt sind. Was ein anderes Gerät inzwischen zurückgenommen hat, bleibt
 *   offen auf der Liste; was andere zusätzlich abgehakt haben, bleibt im Wagen.
 * - Ist davon nichts mehr da (z. B. schon auf einem anderen Gerät abgeschlossen), wird
 *   nichts protokolliert: `empty` – keine doppelten Punkte, kein doppelter Betrag.
 * - Zeitpunkt (Protokoll, Punkte) = Abschluss auf dem Gerät, höchstens „jetzt“ und
 *   höchstens `MAX_BACKDATE_DAYS` zurück (TM-06; ältere Werte gelten als diese Grenze).
 * - Wer abschließt: die angemeldete Person; am Familiengerät die Person aus der Operation.
 */
function applyFinish(
	db: Db,
	op: FinishOp,
	personId: string | null,
	now: Date,
	options: SyncOptions
): { status: SyncStatus } {
	let finisher = personId;
	if (options.device) {
		finisher = op.personId
			? (db.select({ id: person.id }).from(person).where(eq(person.id, op.personId)).get()?.id ??
				null)
			: null;
	}
	const itemIds = new Set(op.itemIds.map((id) => resolveItemId(db, id)));
	const at = clampClientTime(op.at, now);
	const removed = finishShopping(db, op.listId, finisher, at, op.amountCents, itemIds);
	return { status: removed > 0 ? 'ok' : 'empty' };
}

function applyOp(
	db: Db,
	op: SyncOp,
	personId: string | null,
	now: Date,
	options: SyncOptions
): { status: SyncStatus; itemId?: string } {
	if (!getList(db, op.listId)) return { status: 'list_gone' };
	if (op.type === 'finish') return applyFinish(db, op, personId, now, options);
	if (op.type !== 'check') {
		// Eintrag mit dieser Geräte-ID gibt es schon (z. B. Op-Protokoll bereits aufgeräumt).
		const existing = getItem(db, op.listId, resolveItemId(db, op.itemId));
		if (existing) return { status: 'duplicate', itemId: existing.id };
	}
	switch (op.type) {
		case 'check':
			return applyCheck(db, op, personId, now);
		case 'add': {
			const { item, duplicate } = addItem(db, {
				listId: op.listId,
				name: op.name,
				quantity: op.quantity,
				personId,
				id: op.itemId
			});
			return { status: duplicate ? 'duplicate' : 'ok', itemId: item.id };
		}
		case 'suggest': {
			if (!getArticle(db, op.articleId)) return { status: 'gone' };
			const item = addSuggestion(db, op.listId, op.articleId, personId, op.itemId)!;
			return { status: item.id === op.itemId ? 'ok' : 'duplicate', itemId: item.id };
		}
	}
}

/** Einträge (IDs wie auf dem Gerät), die eine Operation betrifft. */
function touchedItems(op: SyncOp): string[] {
	return op.type === 'finish' ? op.itemIds : [op.itemId];
}

/**
 * Verarbeitet einen Stapel Offline-Operationen in der gesendeten Reihenfolge.
 * Jede Operation läuft in einer eigenen Transaktion; Fehler einzelner
 * Operationen brechen den Rest nicht ab. Bereits verarbeitete Operationen
 * (gleiche ID) liefern ihr gespeichertes Ergebnis.
 *
 * Unerwartete Fehler (z. B. `SQLITE_BUSY`, Programmfehler) ergeben `error`: nichts
 * gespeichert, das Gerät sendet erneut (Issue #105). Spätere Operationen desselben
 * Stapels auf dieselben Einträge ergeben `blocked` – sonst käme z. B. ein erneut
 * gesendetes Abhaken nach dem schon übernommenen Zurücknehmen an.
 */
export function applySyncOps(
	db: Db,
	personId: string | null,
	rawOps: unknown[],
	now = new Date(),
	options: SyncOptions = {}
): { results: SyncResult[]; listIds: Set<string> } {
	const results: SyncResult[] = [];
	const listIds = new Set<string>();
	/** Einträge, auf die eine Operation dieses Stapels mit `error` gescheitert ist. */
	const failedItems = new Set<string>();

	for (const raw of rawOps.slice(0, MAX_SYNC_OPS)) {
		const op = parseSyncOp(raw);
		if (!op) continue;
		if ('invalid' in op) {
			results.push({ id: op.id, status: 'invalid' });
			continue;
		}
		const touched = touchedItems(op);
		if (touched.some((id) => failedItems.has(id))) {
			for (const id of touched) failedItems.add(id);
			results.push({ id: op.id, status: 'blocked' });
			continue;
		}
		let result: { status: SyncStatus; itemId?: string; fresh: boolean };
		try {
			result = db.transaction((tx) => {
				const done = tx.select().from(shoppingSyncOp).where(eq(shoppingSyncOp.id, op.id)).get();
				if (done) {
					return {
						status: done.status as SyncStatus,
						itemId: done.itemId ?? undefined,
						fresh: false
					};
				}
				const r = applyOp(tx, op, personId, now, options);
				tx.insert(shoppingSyncOp)
					.values({
						id: op.id,
						clientItemId: op.type === 'add' || op.type === 'suggest' ? op.itemId : null,
						itemId: r.itemId ?? null,
						status: r.status,
						processedAt: now
					})
					.run();
				return { ...r, fresh: true };
			});
		} catch (e) {
			// Unerwarteter Fehler: Transaktion ist zurückgerollt, nichts gespeichert. Das Gerät
			// sendet erneut; der Rest des Stapels läuft weiter.
			console.error(`[einkauf] Abgleich: Operation ${op.id} (${op.type}) fehlgeschlagen`, e);
			for (const id of touched) failedItems.add(id);
			result = { status: 'error', fresh: false };
		}
		if (result.fresh && (result.status === 'ok' || result.status === 'duplicate')) {
			listIds.add(op.listId);
		}
		results.push({
			id: op.id,
			status: result.status,
			...(result.itemId ? { itemId: result.itemId } : {})
		});
	}

	pruneSyncOps(db, now);
	return { results, listIds };
}

/**
 * Muss der Server dem Gerät statt der Ergebnisse 503 senden? Ja, wenn das Gerät
 * `error`/`blocked` noch nicht kennt (Protokoll < 2, z. B. alter Service-Worker-Cache)
 * und solche Ergebnisse dabei sind – es würde sonst alles Gesendete löschen. Mit 503
 * behält es den Stapel; schon übernommene Operationen sind beim nächsten Mal harmlos
 * (idempotent).
 */
export function needsLegacyRetry(results: SyncResult[], protocolVersion: unknown): boolean {
	if (typeof protocolVersion === 'number' && protocolVersion >= SYNC_PROTOCOL_VERSION) return false;
	return results.some((r) => RETRY_STATUSES.has(r.status));
}

/** Entfernt Einträge älter als `SYNC_OP_RETENTION_DAYS`. */
export function pruneSyncOps(db: Db, now = new Date()): void {
	const cutoff = new Date(now.getTime() - SYNC_OP_RETENTION_DAYS * 864e5);
	db.delete(shoppingSyncOp).where(lt(shoppingSyncOp.processedAt, cutoff)).run();
}

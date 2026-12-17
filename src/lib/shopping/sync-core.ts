/**
 * Überträgt die Offline-Warteschlange an `POST /api/einkauf/sync`. Läuft im
 * Browser und im Service Worker (Background Sync). Doppeltes Senden – etwa wenn
 * beide gleichzeitig abgleichen – ist harmlos, weil der Server Op-IDs kennt.
 */
import { outboxAll, outboxSettle, type OutboxEntry, type RetryInfo } from './offline-db.ts';
import { RETRY_STATUSES, SYNC_PROTOCOL_VERSION, type SyncOp, type SyncResult } from './ops.ts';

export const SYNC_URL = '/api/einkauf/sync';
export const SYNC_TAG = 'einkauf-sync';
const BATCH = 100;
const TIMEOUT_MS = 15_000;

/**
 * Gegen „Giftoperationen“, an denen der Server immer wieder scheitert (Issue #105):
 * Erst wenn eine Operation mindestens so oft mit `error` zurückkam **und** der erste
 * Fehlversuch so lange her ist, gibt das Gerät sie auf und meldet sie. Beides, weil
 * schnelles Abhaken viele Versuche in kurzer Zeit auslöst und vorübergehende Fehler
 * (Datenbank gesperrt, Update mit Rücksprung) nach Minuten vorbei sind.
 */
export const MAX_ERROR_ATTEMPTS = 10;
export const MIN_RETRY_MS = 60 * 60_000;

/** Nächster Stand der Fehlversuche nach einem weiteren `error`. */
export function nextRetry(previous: RetryInfo | undefined, now: number): RetryInfo {
	return { attempts: (previous?.attempts ?? 0) + 1, firstErrorAt: previous?.firstErrorAt ?? now };
}

/** Operation aufgeben (verwerfen und melden)? */
export function shouldGiveUp(retry: RetryInfo, now: number): boolean {
	return retry.attempts >= MAX_ERROR_ATTEMPTS && now - retry.firstErrorAt >= MIN_RETRY_MS;
}

export interface FlushOutcome {
	/**
	 * - `done`: Warteschlange leer (ggf. nach Senden)
	 * - `retry`: Server erreichbar, aber einzelne Operationen scheiterten dort
	 *   vorübergehend und warten auf einen erneuten Versuch
	 * - `offline`: kein Netz/Server nicht erreichbar
	 * - `auth`: nicht (mehr) angemeldet
	 * - `error`: anderer Serverfehler
	 */
	status: 'done' | 'retry' | 'offline' | 'auth' | 'error';
	/** Anzahl erledigter (aus der Warteschlange entfernter) Operationen. */
	sent: number;
	/** Endgültige Ergebnisse; aufgegebene Operationen als `error`. */
	results: SyncResult[];
	/** Betroffene Listen (für Neuladen). */
	listIds: string[];
}

let running: Promise<FlushOutcome> | null = null;

/** Sendet alle wartenden Operationen in Reihenfolge (pro Kontext nur ein Lauf gleichzeitig). */
export function flushOutbox(): Promise<FlushOutcome> {
	running ??= run().finally(() => {
		running = null;
	});
	return running;
}

/** Ohne die lokalen Fehlversuche – der Server bekommt nur die Operation. */
function toWire(entry: OutboxEntry): SyncOp {
	const op = { ...entry };
	delete op.retry;
	return op;
}

async function run(): Promise<FlushOutcome> {
	const outcome: FlushOutcome = { status: 'done', sent: 0, results: [], listIds: [] };
	const lists = new Set<string>();
	// Begrenzte Anzahl Runden, falls während des Sendens weitere Operationen hinzukommen.
	for (let round = 0; round < 20; round++) {
		const ops = (await outboxAll()).slice(0, BATCH);
		if (ops.length === 0) break;

		let response: Response;
		const controller = new AbortController();
		const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
		try {
			response = await fetch(SYNC_URL, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				credentials: 'same-origin',
				body: JSON.stringify({ ops: ops.map(toWire), version: SYNC_PROTOCOL_VERSION }),
				signal: controller.signal
			});
		} catch {
			outcome.status = 'offline';
			break;
		} finally {
			clearTimeout(timer);
		}
		if (response.status === 401) {
			outcome.status = 'auth';
			break;
		}
		if (!response.ok) {
			outcome.status = response.status >= 500 ? 'offline' : 'error';
			break;
		}
		const { results } = (await response.json()) as { results: SyncResult[] };
		const byId = new Map(results.map((r) => [r.id, r]));
		const now = Date.now();
		const remove: string[] = [];
		const retry = new Map<string, RetryInfo>();
		let waiting = 0;
		for (const op of ops) {
			const result = byId.get(op.id);
			lists.add(op.listId);
			if (result?.status === 'error') {
				const next = nextRetry(op.retry, now);
				if (shouldGiveUp(next, now)) {
					remove.push(op.id);
					outcome.results.push(result);
				} else {
					retry.set(op.id, next);
					waiting++;
				}
			} else if (result && RETRY_STATUSES.has(result.status)) {
				// `blocked`: wartet auf eine frühere Operation, zählt nicht als Fehlversuch.
				waiting++;
			} else {
				// Erledigt – auch verworfene (Ergebnis wird gemeldet) und solche ohne Ergebnis
				// (unbrauchbare ID, der Server kann sie nie verarbeiten).
				remove.push(op.id);
				if (result) outcome.results.push(result);
			}
		}
		await outboxSettle(remove, retry);
		outcome.sent += remove.length;
		if (waiting > 0) {
			// Nicht sofort erneut senden: die Auslöser (alle 30 s, online, Rückkehr) versuchen es später.
			outcome.status = 'retry';
			break;
		}
	}
	outcome.listIds = [...lists];
	return outcome;
}

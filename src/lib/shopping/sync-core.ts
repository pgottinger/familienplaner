/**
 * Überträgt die Offline-Warteschlange an `POST /api/einkauf/sync`. Läuft im
 * Browser und im Service Worker (Background Sync). Doppeltes Senden – etwa wenn
 * beide gleichzeitig abgleichen – ist harmlos, weil der Server Op-IDs kennt.
 */
import { outboxAll, outboxDelete } from './offline-db.ts';
import type { SyncResult } from './ops.ts';

export const SYNC_URL = '/api/einkauf/sync';
export const SYNC_TAG = 'einkauf-sync';
const BATCH = 100;
const TIMEOUT_MS = 15_000;

export interface FlushOutcome {
	/**
	 * - `done`: Warteschlange leer (ggf. nach Senden)
	 * - `offline`: kein Netz/Server nicht erreichbar
	 * - `auth`: nicht (mehr) angemeldet
	 * - `error`: anderer Serverfehler
	 */
	status: 'done' | 'offline' | 'auth' | 'error';
	/** Anzahl übertragener Operationen. */
	sent: number;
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
				body: JSON.stringify({ ops }),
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
		// Alle gesendeten Operationen sind erledigt – auch verworfene (Ergebnis wird gemeldet).
		await outboxDelete(ops.map((o) => o.id));
		outcome.sent += ops.length;
		outcome.results.push(...results);
		for (const op of ops) lists.add(op.listId);
	}
	outcome.listIds = [...lists];
	return outcome;
}

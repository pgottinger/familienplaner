/**
 * „Rückgängig“ nach dem Löschen (US-21, Review K-b): Der Server merkt sich das Gelöschte
 * kurz unter einem Zufallsschlüssel; der Browser schickt nur den Schlüssel zurück, nie die
 * Werte. Liegt im Speicher (je Datenbank und Art), ein Neustart verwirft es. Die Leiste steht
 * 8 Sekunden, der Schlüssel gilt 10 Minuten (langsames Netz, ohne JavaScript). Jeder
 * Schlüssel gilt einmal und nur für die Person, die gelöscht hat (Review S-K1).
 */
import type { Db } from '../auth/db-type.ts';

export const UNDO_MS = 10 * 60 * 1000;

type Entry = { kind: string; actorId: string; payload: unknown; until: number };
const stores = new WeakMap<Db, Map<string, Entry>>();

export function rememberUndo(
	db: Db,
	kind: string,
	actorId: string,
	payload: unknown,
	now: Date
): string {
	let store = stores.get(db);
	if (!store) {
		store = new Map();
		stores.set(db, store);
	}
	for (const [key, entry] of store) if (entry.until < now.getTime()) store.delete(key);
	const token = crypto.randomUUID();
	store.set(token, { kind, actorId, payload, until: now.getTime() + UNDO_MS });
	return token;
}

/**
 * Gemerktes zum Schlüssel (nur gleiche Art und Person, nicht abgelaufen), sonst null. Entfernt
 * es nicht.
 */
export function peekUndo<T>(
	db: Db,
	kind: string,
	actorId: string,
	token: string,
	now: Date
): T | null {
	const entry = stores.get(db)?.get(token);
	if (!entry || entry.kind !== kind || entry.actorId !== actorId) return null;
	if (entry.until < now.getTime()) return null;
	return entry.payload as T;
}

export function forgetUndo(db: Db, token: string): void {
	stores.get(db)?.delete(token);
}

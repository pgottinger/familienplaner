/**
 * „Rückgängig“ nach dem Löschen (US-21, Review K-b): Der Server merkt sich das Gelöschte
 * kurz unter einem Zufallsschlüssel; der Browser schickt nur den Schlüssel zurück, nie die
 * Werte. Liegt im Speicher (je Datenbank und Art), ein Neustart verwirft es. Die Leiste steht
 * 8 Sekunden, der Schlüssel gilt 10 Minuten (langsames Netz, ohne JavaScript). Jeder
 * Schlüssel gilt einmal und nur für die Person, die gelöscht hat (Review S-K1).
 */
import type { Db } from '../auth/db-type.ts';
import { actualDb } from '../db/context.ts';

export const UNDO_MS = 10 * 60 * 1000;

/** Für die Leiste nach der Weiterleitung: Text und wozu der Eintrag gehört (Konto, Modell …). */
export type UndoInfo = { label: string; scope: string };

type Entry = {
	kind: string;
	actorId: string;
	payload: unknown;
	info?: UndoInfo;
	until: number;
};
const stores = new WeakMap<Db, Map<string, Entry>>();

export function rememberUndo(
	db: Db,
	kind: string,
	actorId: string,
	payload: unknown,
	now: Date,
	info?: UndoInfo
): string {
	let store = stores.get(actualDb(db));
	if (!store) {
		store = new Map();
		stores.set(actualDb(db), store);
	}
	for (const [key, entry] of store) if (entry.until < now.getTime()) store.delete(key);
	const token = crypto.randomUUID();
	store.set(token, { kind, actorId, payload, info, until: now.getTime() + UNDO_MS });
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
	const entry = stores.get(actualDb(db))?.get(token);
	if (!entry || entry.kind !== kind || entry.actorId !== actorId) return null;
	if (entry.until < now.getTime()) return null;
	return entry.payload as T;
}

/**
 * Text der Leiste „… gelöscht – Rückgängig“ zum Schlüssel aus der Adresse, nur für dieselbe
 * Person und dasselbe Ziel (`scope`), sonst null.
 */
export function undoLabel(
	db: Db,
	kind: string,
	scope: string,
	token: string,
	actorId: string,
	now = new Date()
): string | null {
	if (peekUndo(db, kind, actorId, token, now) === null) return null;
	const info = stores.get(actualDb(db))?.get(token)?.info;
	return info?.scope === scope ? info.label : null;
}

export function forgetUndo(db: Db, token: string): void {
	stores.get(actualDb(db))?.delete(token);
}

/**
 * Kleine Hülle um IndexedDB für den Offline-Einkauf. Läuft im Browser und im
 * Service Worker (kein `window`/`document` verwenden).
 *
 * Speicher:
 * - `outbox`: noch nicht übertragene Operationen, in Einfügereihenfolge
 * - `snapshots`: letzter bekannter Stand je Einkaufsliste (für den Kaltstart offline)
 * - `meta`: Kleinkram, z. B. zuletzt benutzte Liste
 *
 * `static/offline.html` liest `snapshots` direkt – Namen dort mit ändern.
 */
import type { SyncOp } from './ops.ts';

export const DB_NAME = 'familienplaner-offline';
const DB_VERSION = 1;
const OUTBOX = 'outbox';
const SNAPSHOTS = 'snapshots';
const META = 'meta';

/** Cache mit den HTML-Seiten der Einkaufslisten (für den Kaltstart offline). */
export const PAGES_CACHE = 'familienplaner-einkauf-seiten';

export interface ListSnapshot<T = unknown> {
	listId: string;
	/** Listenname (für die Offline-Seite). */
	name: string;
	/** Serverzeit des Stands (ms); neuerer Stand gewinnt. */
	loadedAt: number;
	state: T;
}

/** Fehlversuche einer Operation (Server meldete `error`, Issue #105). */
export interface RetryInfo {
	attempts: number;
	/** Erster Fehlversuch (ms seit 1970). */
	firstErrorAt: number;
}

/** Operation in der Warteschlange, ggf. mit bisherigen Fehlversuchen. */
export type OutboxEntry = SyncOp & { retry?: RetryInfo };

/** Gespeicherte Zeile: mit fortlaufender Nummer (Schlüssel, gibt die Reihenfolge vor). */
export type StoredOp = OutboxEntry & { seq?: number };

// Reine Entscheidungen der Hülle (ohne IndexedDB testbar, Issue #71).

/** Gespeicherte Zeile → Operation (ohne die interne Nummer). */
export function fromStored(row: StoredOp): OutboxEntry {
	const op = { ...row };
	delete op.seq;
	return op;
}

/**
 * Was `outboxSettle` mit einer Zeile macht: erledigte löschen, bei den übrigen
 * neue Fehlversuche speichern, sonst unverändert lassen.
 */
export function settleRow(
	row: StoredOp,
	remove: ReadonlySet<string>,
	retry: ReadonlyMap<string, RetryInfo>
): { action: 'delete' } | { action: 'update'; row: StoredOp } | { action: 'keep' } {
	if (remove.has(row.id)) return { action: 'delete' };
	const info = retry.get(row.id);
	if (info) return { action: 'update', row: { ...row, retry: info } };
	return { action: 'keep' };
}

/** Ersetzt `next` den gespeicherten Stand? Neuerer (oder gleich alter) Stand gewinnt. */
export const isNewerSnapshot = (current: ListSnapshot | undefined, next: ListSnapshot) =>
	!current || current.loadedAt <= next.loadedAt;

let dbPromise: Promise<IDBDatabase> | null = null;

function request<T>(req: IDBRequest<T>): Promise<T> {
	return new Promise((resolve, reject) => {
		req.onsuccess = () => resolve(req.result);
		req.onerror = () => reject(req.error ?? new Error('IndexedDB-Fehler'));
	});
}

function done(tx: IDBTransaction): Promise<void> {
	return new Promise((resolve, reject) => {
		tx.oncomplete = () => resolve();
		tx.onerror = () => reject(tx.error ?? new Error('IndexedDB-Fehler'));
		tx.onabort = () => reject(tx.error ?? new Error('IndexedDB abgebrochen'));
	});
}

export function openDb(): Promise<IDBDatabase> {
	dbPromise ??= new Promise<IDBDatabase>((resolve, reject) => {
		const req = indexedDB.open(DB_NAME, DB_VERSION);
		req.onupgradeneeded = () => {
			const db = req.result;
			if (!db.objectStoreNames.contains(OUTBOX)) {
				db.createObjectStore(OUTBOX, { keyPath: 'seq', autoIncrement: true });
			}
			if (!db.objectStoreNames.contains(SNAPSHOTS)) {
				db.createObjectStore(SNAPSHOTS, { keyPath: 'listId' });
			}
			if (!db.objectStoreNames.contains(META)) db.createObjectStore(META);
		};
		req.onsuccess = () => {
			const db = req.result;
			// Andere Version oder Löschen (z. B. Abmelden in anderem Tab): Verbindung freigeben.
			db.onversionchange = () => {
				db.close();
				dbPromise = null;
			};
			resolve(db);
		};
		req.onerror = () => {
			dbPromise = null;
			reject(req.error ?? new Error('IndexedDB nicht verfügbar'));
		};
	});
	return dbPromise;
}

async function store(name: string, mode: IDBTransactionMode) {
	const db = await openDb();
	const tx = db.transaction(name, mode);
	return { tx, store: tx.objectStore(name) };
}

/** Operation hinten an die Warteschlange hängen. */
export async function outboxAdd(op: SyncOp): Promise<void> {
	const { tx, store: s } = await store(OUTBOX, 'readwrite');
	s.add({ ...op });
	await done(tx);
}

/** Alle wartenden Operationen in Reihenfolge. */
export async function outboxAll(): Promise<OutboxEntry[]> {
	const { store: s } = await store(OUTBOX, 'readonly');
	const rows = await request(s.getAll() as IDBRequest<StoredOp[]>);
	return rows.map(fromStored);
}

/**
 * Nach einem Abgleich in einer Transaktion: erledigte Operationen entfernen und bei
 * den übrigen die Fehlversuche speichern (Reihenfolge bleibt erhalten).
 */
export async function outboxSettle(
	remove: Iterable<string>,
	retry: ReadonlyMap<string, RetryInfo> = new Map()
): Promise<void> {
	const wanted = new Set(remove);
	if (wanted.size === 0 && retry.size === 0) return;
	const { tx, store: s } = await store(OUTBOX, 'readwrite');
	const req = s.openCursor();
	req.onsuccess = () => {
		const cursor = req.result;
		if (!cursor) return;
		const decision = settleRow(cursor.value as StoredOp, wanted, retry);
		if (decision.action === 'delete') cursor.delete();
		else if (decision.action === 'update') cursor.update(decision.row);
		cursor.continue();
	};
	await done(tx);
}

export async function snapshotGet<T>(listId: string): Promise<ListSnapshot<T> | undefined> {
	const { store: s } = await store(SNAPSHOTS, 'readonly');
	return request(s.get(listId) as IDBRequest<ListSnapshot<T> | undefined>);
}

/** Speichert den Stand, sofern er nicht älter ist als der gespeicherte. */
export async function snapshotPut(snapshot: ListSnapshot): Promise<void> {
	const { tx, store: s } = await store(SNAPSHOTS, 'readwrite');
	const current = await request(s.get(snapshot.listId) as IDBRequest<ListSnapshot | undefined>);
	if (isNewerSnapshot(current, snapshot)) s.put(snapshot);
	await done(tx);
}

export async function metaGet<T>(key: string): Promise<T | undefined> {
	const { store: s } = await store(META, 'readonly');
	return request(s.get(key) as IDBRequest<T | undefined>);
}

export async function metaSet(key: string, value: unknown): Promise<void> {
	const { tx, store: s } = await store(META, 'readwrite');
	s.put(value, key);
	await done(tx);
}

/** Löscht alle Offline-Daten dieses Geräts (Abmelden). */
export async function clearOfflineData(): Promise<void> {
	try {
		const db = await openDb();
		const tx = db.transaction([OUTBOX, SNAPSHOTS, META], 'readwrite');
		for (const name of [OUTBOX, SNAPSHOTS, META]) tx.objectStore(name).clear();
		await done(tx);
	} catch {
		// IndexedDB nicht verfügbar: nichts zu löschen.
	}
	try {
		await caches.delete(PAGES_CACHE);
	} catch {
		// Cache Storage nicht verfügbar.
	}
}

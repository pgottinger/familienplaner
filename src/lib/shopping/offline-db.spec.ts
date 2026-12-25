// Reine Teile der IndexedDB-Hülle und ihr Verhalten ohne IndexedDB. Die Zugriffe auf
// IndexedDB selbst (Outbox in Reihenfolge, Transaktionen) brauchen einen Ersatz wie
// fake-indexeddb oder einen Browser – siehe docs/qualitaet.md, Abschnitt 11 (Issue #71).
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	clearOfflineData,
	fromStored,
	isNewerSnapshot,
	openDb,
	PAGES_CACHE,
	settleRow,
	type ListSnapshot,
	type StoredOp
} from './offline-db.ts';

const NOW = new Date('2026-12-10T10:00:00Z').getTime();
const L = '00000000-0000-4000-8000-000000000001';

const row = (id: string, extra: Pick<StoredOp, 'retry'> = {}): StoredOp => ({
	id,
	type: 'check',
	listId: L,
	itemId: `item-${id}`,
	checked: true,
	at: NOW,
	seq: 7,
	...extra
});

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('Outbox-Zeilen', () => {
	it('gibt Operationen ohne die interne Nummer heraus und lässt die Zeile unverändert', () => {
		const stored = row('a', { retry: { attempts: 1, firstErrorAt: NOW } });
		const op = fromStored(stored);
		expect(op).not.toHaveProperty('seq');
		expect(op).toMatchObject({ id: 'a', retry: { attempts: 1, firstErrorAt: NOW } });
		expect(stored.seq).toBe(7);
	});

	it('löscht erledigte Operationen, auch wenn für sie ein Fehlversuch vorliegt', () => {
		const retry = new Map([['a', { attempts: 1, firstErrorAt: NOW }]]);
		expect(settleRow(row('a'), new Set(['a']), retry)).toEqual({ action: 'delete' });
	});

	it('speichert neue Fehlversuche und behält dabei Nummer und Reihenfolge', () => {
		const info = { attempts: 3, firstErrorAt: NOW - 1000 };
		expect(settleRow(row('a'), new Set(), new Map([['a', info]]))).toEqual({
			action: 'update',
			row: { ...row('a'), retry: info }
		});
	});

	it('lässt alle anderen Operationen unverändert', () => {
		const retry = new Map([['b', { attempts: 1, firstErrorAt: NOW }]]);
		expect(settleRow(row('a'), new Set(['b']), retry)).toEqual({ action: 'keep' });
	});
});

describe('Snapshots', () => {
	const snap = (loadedAt: number): ListSnapshot => ({
		listId: L,
		name: 'Wocheneinkauf',
		loadedAt,
		state: {}
	});

	it('ein neuerer oder gleich alter Stand ersetzt den gespeicherten, ein älterer nicht', () => {
		expect(isNewerSnapshot(undefined, snap(NOW))).toBe(true);
		expect(isNewerSnapshot(snap(NOW), snap(NOW + 1))).toBe(true);
		expect(isNewerSnapshot(snap(NOW), snap(NOW))).toBe(true);
		expect(isNewerSnapshot(snap(NOW), snap(NOW - 1))).toBe(false);
	});
});

/** IndexedDB, deren Öffnen scheitert (z. B. privater Modus mancher Browser). */
function failingIndexedDb() {
	const db = { attempts: 0 };
	vi.stubGlobal('indexedDB', {
		open: () => {
			db.attempts++;
			const req = {
				error: new DOMException('nicht erlaubt', 'InvalidStateError'),
				onerror: null as (() => void) | null
			};
			queueMicrotask(() => req.onerror?.());
			return req;
		}
	});
	return db;
}

describe('ohne nutzbare IndexedDB (z. B. privater Modus)', () => {
	it('ein gescheitertes Öffnen wird gemeldet und beim nächsten Mal erneut versucht', async () => {
		const db = failingIndexedDb();
		await expect(openDb()).rejects.toThrow('nicht erlaubt');
		await expect(openDb()).rejects.toThrow('nicht erlaubt');
		expect(db.attempts).toBe(2);
	});

	it('Abmelden löscht trotzdem die gespeicherten Einkaufsseiten', async () => {
		failingIndexedDb();
		const deleted: string[] = [];
		vi.stubGlobal('caches', {
			delete: (name: string) => {
				deleted.push(name);
				return Promise.resolve(true);
			}
		});
		await clearOfflineData();
		expect(deleted).toEqual([PAGES_CACHE]);
	});

	// Zuletzt: ohne `indexedDB` bleibt das Öffnen in diesem Modul dauerhaft gescheitert.
	it('Abmelden scheitert nicht, wenn weder IndexedDB noch Cache Storage vorhanden sind', async () => {
		vi.stubGlobal('indexedDB', undefined);
		vi.stubGlobal('caches', undefined);
		await expect(clearOfflineData()).resolves.toBeUndefined();
	});
});

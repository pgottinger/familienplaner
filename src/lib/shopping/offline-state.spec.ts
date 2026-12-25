// Name ohne `.svelte`: `*.svelte.spec.ts` sind für Browser-Tests reserviert (vite.config.ts);
// der Rune-Zustand läuft auch in Node.
// Zustand, Abgleich und Auslöser des Offline-Einkaufs im Browser (Issue #71).
// Warteschlange, Abgleich und Browser-Objekte (window, document, Service Worker) sind
// nachgebildet; das Zusammenspiel im echten Browser bleibt Teil von #70.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OutboxEntry } from './offline-db.ts';
import type { SyncOp } from './ops.ts';
import type { FlushOutcome } from './sync-core.ts';

const outbox: OutboxEntry[] = [];
let storageBroken = false;
const cleared = vi.fn(() => Promise.resolve());
vi.mock('./offline-db.ts', () => ({
	outboxAll: () =>
		storageBroken
			? Promise.reject(new Error('IndexedDB nicht verfügbar'))
			: Promise.resolve(outbox.map((e) => structuredClone(e))),
	outboxAdd: (op: SyncOp) => {
		if (storageBroken) return Promise.reject(new Error('IndexedDB nicht verfügbar'));
		outbox.push(structuredClone(op));
		return Promise.resolve();
	},
	clearOfflineData: () => cleared()
}));

/** Nächstes Ergebnis des Abgleichs; `done` leert die Warteschlange. */
let flush: () => Promise<FlushOutcome>;
const flushOutbox = vi.fn(() => flush());
vi.mock('./sync-core.ts', () => ({ flushOutbox: () => flushOutbox(), SYNC_TAG: 'einkauf-sync' }));

const invalidate = vi.fn<(dep: string) => Promise<void>>(() => Promise.resolve());
vi.mock('$app/navigation', () => ({ invalidate: (dep: string) => invalidate(dep) }));

const {
	offline,
	syncNow,
	enqueue,
	refreshOutbox,
	checkConnection,
	flushBeforeLogout,
	prepareLogout,
	cacheOfflinePages,
	startOfflineSync
} = await import('./offline.svelte.ts');

const L = '00000000-0000-4000-8000-000000000001';
let n = 0;
const op = (): SyncOp => ({
	id: `op-${++n}`,
	type: 'check',
	listId: L,
	itemId: `item-${n}`,
	checked: true,
	at: new Date('2026-12-10T10:00:00Z').getTime()
});

/** Abgleich, der alles überträgt. */
const sendAll = () => {
	const sent = outbox.length;
	outbox.length = 0;
	return Promise.resolve<FlushOutcome>({
		status: 'done',
		sent,
		results: [],
		listIds: sent ? [L] : []
	});
};
const outcome =
	(status: FlushOutcome['status'], extra: Partial<FlushOutcome> = {}) =>
	() =>
		Promise.resolve<FlushOutcome>({ status, sent: 0, results: [], listIds: [], ...extra });

/** Netzstatus des Browsers (`navigator.onLine`). */
function setOnline(onLine: boolean) {
	vi.stubGlobal('navigator', { onLine });
}

beforeEach(() => {
	outbox.length = 0;
	storageBroken = false;
	flush = sendAll;
	flushOutbox.mockClear();
	invalidate.mockClear();
	cleared.mockClear();
	setOnline(true);
	Object.assign(offline, {
		online: true,
		ops: [],
		syncing: false,
		flash: null,
		problem: null,
		authRequired: false,
		storageUnavailable: false
	});
});

afterEach(() => {
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

describe('syncNow', () => {
	it('überträgt, lädt die Daten neu und meldet kurz „Alles übertragen“', async () => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
		outbox.push(op(), op());
		expect(await syncNow()).toBe(true);
		expect(offline).toMatchObject({
			online: true,
			ops: [],
			syncing: false,
			flash: 'Alles übertragen'
		});
		expect(invalidate).toHaveBeenCalledWith('live:shopping');
		vi.advanceTimersByTime(2500);
		expect(offline.flash).toBeNull();
	});

	it('ohne Netz laut Browser: nicht senden, Warteschlange anzeigen', async () => {
		setOnline(false);
		const a = op();
		outbox.push(a);
		expect(await syncNow()).toBe(false);
		expect(flushOutbox).not.toHaveBeenCalled();
		expect(offline).toMatchObject({ online: false, ops: [a] });
	});

	it('Server nicht erreichbar: offline, Warteschlange bleibt', async () => {
		const a = op();
		outbox.push(a);
		flush = outcome('offline');
		expect(await syncNow()).toBe(false);
		expect(offline).toMatchObject({ online: false, ops: [a], syncing: false, flash: null });
		expect(invalidate).not.toHaveBeenCalled();
	});

	it('nicht mehr angemeldet: Hinweis auf Anmeldung, bis ein Abgleich wieder klappt', async () => {
		outbox.push(op());
		flush = outcome('auth');
		await syncNow();
		expect(offline.authRequired).toBe(true);
		flush = sendAll;
		await syncNow();
		expect(offline.authRequired).toBe(false);
	});

	it('vorübergehender Serverfehler (retry): Server erreichbar, Wartendes bleibt sichtbar', async () => {
		offline.online = false;
		const [a, b] = [op(), op()];
		outbox.push(a, b);
		flush = () => {
			outbox.shift();
			return outcome('retry', { sent: 1, listIds: [L] })();
		};
		expect(await syncNow()).toBe(false);
		expect(offline).toMatchObject({ online: true, ops: [b], flash: null });
		expect(invalidate).toHaveBeenCalledWith('live:shopping');
	});

	it('meldet verworfene Operationen', async () => {
		flush = outcome('done', { sent: 1, results: [{ id: 'x', status: 'gone' }] });
		await syncNow();
		expect(offline.problem).toMatch(/^1 Änderung konnte nicht übernommen werden/);
	});

	it('unerwarteter Fehler im Abgleich: false, Zustand bleibt bedienbar', async () => {
		const a = op();
		outbox.push(a);
		flush = () => Promise.reject(new Error('kaputt'));
		expect(await syncNow()).toBe(false);
		expect(offline).toMatchObject({ syncing: false, ops: [a] });
	});
});

describe('enqueue und refreshOutbox', () => {
	it('hängt die Operation an und überträgt sofort', async () => {
		const a = op();
		await enqueue(a);
		expect(offline.ops).toEqual([a]);
		expect(flushOutbox).toHaveBeenCalledTimes(1);
		await vi.waitFor(() => expect(offline.ops).toEqual([]));
	});

	it('wirft, wenn nicht gespeichert werden konnte (dann direkt senden)', async () => {
		storageBroken = true;
		await expect(enqueue(op())).rejects.toThrow();
		expect(offline.ops).toEqual([]);
		expect(flushOutbox).not.toHaveBeenCalled();
	});

	it('IndexedDB nicht nutzbar: wird angezeigt', async () => {
		storageBroken = true;
		await refreshOutbox();
		expect(offline.storageUnavailable).toBe(true);
	});
});

describe('checkConnection', () => {
	it('fragt /healthz ohne Cache und setzt den Status', async () => {
		const calls: [string, RequestInit][] = [];
		vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
			calls.push([url, init]);
			return Promise.resolve(new Response('ok'));
		});
		offline.online = false;
		expect(await checkConnection()).toBe(true);
		expect(calls).toEqual([['/healthz', { cache: 'no-store' }]]);
	});

	it('Fehlerantwort oder kein Netz: offline', async () => {
		vi.stubGlobal('fetch', () => Promise.resolve(new Response('', { status: 502 })));
		expect(await checkConnection()).toBe(false);
		offline.online = true;
		vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')));
		expect(await checkConnection()).toBe(false);
	});
});

describe('Abmelden', () => {
	it('ohne Wartendes: ohne Rückfrage abmelden und die Offline-Daten löschen', async () => {
		const confirm = vi.fn(() => false);
		vi.stubGlobal('confirm', confirm);
		expect(await prepareLogout()).toBe(true);
		expect(confirm).not.toHaveBeenCalled();
		expect(cleared).toHaveBeenCalledTimes(1);
	});

	it('überträgt Wartendes vorher und fragt dann nicht', async () => {
		const confirm = vi.fn(() => false);
		vi.stubGlobal('confirm', confirm);
		outbox.push(op());
		expect(await flushBeforeLogout()).toBe(true);
		expect(flushOutbox).toHaveBeenCalledTimes(1);
		expect(confirm).not.toHaveBeenCalled();
	});

	it('geht noch etwas verloren, fragt nach; Abbrechen behält die Offline-Daten', async () => {
		const confirm = vi.fn(() => false);
		vi.stubGlobal('confirm', confirm);
		setOnline(false);
		outbox.push(op(), op());
		expect(await prepareLogout()).toBe(false);
		expect(flushOutbox).not.toHaveBeenCalled();
		expect(confirm).toHaveBeenCalledWith(
			'2 Änderungen an der Einkaufsliste sind noch nicht übertragen und gehen beim Abmelden verloren. Trotzdem abmelden?'
		);
		expect(cleared).not.toHaveBeenCalled();
		expect(outbox).toHaveLength(2);
	});

	it('bestätigt die Person, wird trotzdem abgemeldet (Einzahl im Text)', async () => {
		const confirm = vi.fn(() => true);
		vi.stubGlobal('confirm', confirm);
		outbox.push(op());
		flush = outcome('offline');
		expect(await prepareLogout()).toBe(true);
		expect(confirm).toHaveBeenCalledWith(
			'1 Änderung an der Einkaufsliste ist noch nicht übertragen und geht beim Abmelden verloren. Trotzdem abmelden?'
		);
		expect(cleared).toHaveBeenCalledTimes(1);
	});
});

/** Alle anstehenden Promise-Ketten (Abgleich, Neuladen) ablaufen lassen. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/** Browser mit Service Worker nachbilden; liefert, was dort ankommt. */
function fakeBrowser(onLine = true) {
	const registered: string[] = [];
	const posted: unknown[] = [];
	const serviceWorker = Object.assign(new EventTarget(), {
		ready: Promise.resolve({
			sync: { register: (tag: string) => Promise.resolve(void registered.push(tag)) },
			active: { postMessage: (message: unknown) => posted.push(message) }
		})
	});
	const document = Object.assign(new EventTarget(), { visibilityState: 'visible' });
	const window = new EventTarget();
	vi.stubGlobal('navigator', { onLine, serviceWorker });
	vi.stubGlobal('document', document);
	vi.stubGlobal('window', window);
	return { registered, posted, serviceWorker, document, window };
}

describe('Service Worker', () => {
	it('enqueue bittet um Background Sync', async () => {
		const browser = fakeBrowser();
		await enqueue(op());
		await vi.waitFor(() => expect(browser.registered).toEqual(['einkauf-sync']));
	});

	it('ohne Background Sync (z. B. Safari) reichen die Auslöser im Browser', async () => {
		vi.stubGlobal('navigator', {
			onLine: true,
			serviceWorker: { ready: Promise.resolve({}) }
		});
		await expect(enqueue(op())).resolves.toBeUndefined();
		await vi.waitFor(() => expect(offline.ops).toEqual([]));
	});

	it('cacheOfflinePages schickt die Seiten an den aktiven Service Worker', async () => {
		const browser = fakeBrowser();
		cacheOfflinePages(['/', `/einkauf/${L}`]);
		await vi.waitFor(() =>
			expect(browser.posted).toEqual([{ type: 'cache-pages', paths: ['/', `/einkauf/${L}`] }])
		);
	});

	it('cacheOfflinePages ohne Service Worker tut nichts', () => {
		vi.stubGlobal('navigator', { onLine: true });
		expect(() => cacheOfflinePages(['/'])).not.toThrow();
	});
});

describe('startOfflineSync: Auslöser', () => {
	it('gleicht beim Start ab und hört nach dem Aufräumen auf alle Auslöser auf', async () => {
		const browser = fakeBrowser();
		outbox.push(op());
		const stop = startOfflineSync();
		await settle();
		expect(flushOutbox).toHaveBeenCalledTimes(1);
		stop();
		flushOutbox.mockClear();
		browser.window.dispatchEvent(new Event('online'));
		browser.document.dispatchEvent(new Event('visibilitychange'));
		await Promise.resolve();
		expect(flushOutbox).not.toHaveBeenCalled();
	});

	it('online, offline und Rückkehr in die App', async () => {
		const browser = fakeBrowser(false);
		const stop = startOfflineSync();
		expect(offline.online).toBe(false);
		await settle();
		expect(flushOutbox).not.toHaveBeenCalled();

		vi.stubGlobal('navigator', { onLine: true, serviceWorker: browser.serviceWorker });
		browser.window.dispatchEvent(new Event('online'));
		expect(offline.online).toBe(true);
		await vi.waitFor(() => expect(flushOutbox).toHaveBeenCalledTimes(1));

		browser.window.dispatchEvent(new Event('offline'));
		expect(offline.online).toBe(false);

		browser.document.visibilityState = 'hidden';
		browser.document.dispatchEvent(new Event('visibilitychange'));
		await Promise.resolve();
		expect(flushOutbox).toHaveBeenCalledTimes(1);
		browser.document.visibilityState = 'visible';
		browser.document.dispatchEvent(new Event('visibilitychange'));
		await vi.waitFor(() => expect(flushOutbox).toHaveBeenCalledTimes(2));
		stop();
	});

	it('Nachricht des Service Workers nach Background Sync lädt die Liste neu', async () => {
		const browser = fakeBrowser();
		const stop = startOfflineSync();
		await settle();
		offline.online = false;
		browser.serviceWorker.dispatchEvent(new MessageEvent('message', { data: { type: 'anderes' } }));
		expect(offline.online).toBe(false);
		browser.serviceWorker.dispatchEvent(
			new MessageEvent('message', { data: { type: 'einkauf-synced', listIds: [L] } })
		);
		expect(offline.online).toBe(true);
		await vi.waitFor(() => expect(invalidate).toHaveBeenCalledWith('live:shopping'));
		stop();
	});

	it('alle 30 Sekunden erneut versuchen, solange etwas wartet', async () => {
		vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
		fakeBrowser();
		flush = outcome('offline');
		outbox.push(op());
		const stop = startOfflineSync();
		await settle();
		expect(flushOutbox).toHaveBeenCalledTimes(1);
		vi.advanceTimersByTime(30_000);
		expect(flushOutbox).toHaveBeenCalledTimes(2);
		await settle();

		// Nichts mehr wartend: kein weiterer Versuch.
		outbox.length = 0;
		await refreshOutbox();
		vi.advanceTimersByTime(30_000);
		expect(flushOutbox).toHaveBeenCalledTimes(2);
		stop();
	});
});

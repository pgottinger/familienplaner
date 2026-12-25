import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OutboxEntry, RetryInfo } from './offline-db.ts';
import { failureMessage, type SyncOp, type SyncResult } from './ops.ts';

// Warteschlange im Speicher statt IndexedDB (gleiches Verhalten wie offline-db.ts).
const outbox: OutboxEntry[] = [];
vi.mock('./offline-db.ts', () => ({
	outboxAll: () => Promise.resolve(outbox.map((e) => structuredClone(e))),
	outboxSettle: (remove: Iterable<string>, retry: ReadonlyMap<string, RetryInfo>) => {
		const gone = new Set(remove);
		for (let i = outbox.length - 1; i >= 0; i--) {
			if (gone.has(outbox[i].id)) outbox.splice(i, 1);
			else if (retry.has(outbox[i].id))
				outbox[i] = { ...outbox[i], retry: retry.get(outbox[i].id) };
		}
		return Promise.resolve();
	}
}));

const { flushOutbox, MAX_ERROR_ATTEMPTS, MIN_RETRY_MS, nextRetry, shouldGiveUp } =
	await import('./sync-core.ts');

const NOW = new Date('2026-12-10T10:00:00Z').getTime();
const L = '00000000-0000-4000-8000-000000000001';

let n = 0;
const op = (): SyncOp => ({
	id: `op-${++n}`,
	type: 'check',
	listId: L,
	itemId: `item-${n}`,
	checked: true,
	at: NOW
});

/** Server-Antwort je Aufruf: Status je Op-ID (fehlende → ok). */
let answer: (ops: SyncOp[]) => Response;
const sent: { ops: SyncOp[]; version: unknown }[] = [];
const respond = (statuses: Record<string, SyncResult['status']>) => (ops: SyncOp[]) =>
	Response.json({ results: ops.map((o) => ({ id: o.id, status: statuses[o.id] ?? 'ok' })) });

beforeEach(() => {
	outbox.length = 0;
	sent.length = 0;
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(NOW);
	vi.stubGlobal('fetch', (_url: string, init: RequestInit) => {
		const body = JSON.parse(init.body as string) as { ops: SyncOp[]; version: unknown };
		sent.push(body);
		return Promise.resolve(answer(body.ops));
	});
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

describe('flushOutbox: Ergebnisse vom Server (Issue #105)', () => {
	it('entfernt übernommene und endgültig verworfene Operationen und meldet sie', async () => {
		const [a, b] = [op(), op()];
		outbox.push(a, b);
		answer = respond({ [b.id]: 'gone' });
		const outcome = await flushOutbox();
		expect(outcome.status).toBe('done');
		expect(outcome.sent).toBe(2);
		expect(outcome.results.map((r) => r.status)).toEqual(['ok', 'gone']);
		expect(outcome.listIds).toEqual([L]);
		expect(outbox).toEqual([]);
	});

	it('sendet die Protokollversion und keine lokalen Fehlversuche mit', async () => {
		const a = op();
		outbox.push({ ...a, retry: { attempts: 2, firstErrorAt: NOW } });
		answer = respond({});
		await flushOutbox();
		expect(sent).toEqual([{ ops: [a], version: 2 }]);
	});

	it('behält Operationen mit error, zählt den Versuch und meldet nichts', async () => {
		const [a, b, c] = [op(), op(), op()];
		outbox.push(a, b, c);
		answer = respond({ [b.id]: 'error' });
		const outcome = await flushOutbox();
		expect(outcome.status).toBe('retry');
		expect(outcome.sent).toBe(2);
		expect(failureMessage(outcome.results)).toBeNull();
		expect(outbox).toEqual([{ ...b, retry: { attempts: 1, firstErrorAt: NOW } }]);
		// Nur ein Stapel – nicht sofort erneut senden.
		expect(sent).toHaveLength(1);

		// Später klappt es: jetzt erledigt.
		vi.setSystemTime(NOW + 30_000);
		answer = respond({});
		const later = await flushOutbox();
		expect(later.status).toBe('done');
		expect(outbox).toEqual([]);
	});

	it('blocked zählt nicht als Fehlversuch', async () => {
		const [a, b] = [op(), op()];
		outbox.push(a, b);
		answer = respond({ [a.id]: 'error', [b.id]: 'blocked' });
		const outcome = await flushOutbox();
		expect(outcome.status).toBe('retry');
		expect(outcome.sent).toBe(0);
		expect(outbox).toEqual([{ ...a, retry: { attempts: 1, firstErrorAt: NOW } }, b]);
	});

	it('gibt eine Giftoperation erst nach genug Versuchen und Zeit auf und meldet einen Serverfehler', async () => {
		const poison = op();
		outbox.push(poison);
		answer = respond({ [poison.id]: 'error' });
		// Viele schnelle Versuche (z. B. beim zügigen Abhaken) reichen nicht.
		for (let i = 0; i < MAX_ERROR_ATTEMPTS + 5; i++) {
			vi.setSystemTime(NOW + i * 1000);
			expect((await flushOutbox()).status).toBe('retry');
		}
		expect(outbox).toHaveLength(1);
		// Nach der Mindestzeit: aufgegeben.
		vi.setSystemTime(NOW + MIN_RETRY_MS);
		const outcome = await flushOutbox();
		expect(outcome.status).toBe('done');
		expect(outbox).toEqual([]);
		expect(failureMessage(outcome.results)).toBe(
			'1 Änderung konnte nicht übernommen werden: Fehler auf dem Server.'
		);
	});

	it('Operationen ohne Ergebnis (unbrauchbare ID) werden entfernt', async () => {
		outbox.push(op());
		answer = () => Response.json({ results: [] });
		const outcome = await flushOutbox();
		expect(outcome).toMatchObject({ status: 'done', sent: 1, results: [] });
		expect(outbox).toEqual([]);
	});
});

describe('flushOutbox: Verbindung und Anmeldung', () => {
	it.each([
		[503, 'offline'],
		[401, 'auth'],
		[400, 'error']
	] as const)('HTTP %i: Status %s, Warteschlange bleibt unverändert', async (code, status) => {
		const a = op();
		outbox.push(a);
		answer = () => new Response('x', { status: code });
		const outcome = await flushOutbox();
		expect(outcome).toMatchObject({ status, sent: 0 });
		expect(outbox).toEqual([a]);
	});

	it('ohne Netz: offline, nichts entfernt', async () => {
		const a = op();
		outbox.push(a);
		vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')));
		expect((await flushOutbox()).status).toBe('offline');
		expect(outbox).toEqual([a]);
	});

	it('leere Warteschlange: nichts senden', async () => {
		expect(await flushOutbox()).toEqual({ status: 'done', sent: 0, results: [], listIds: [] });
		expect(sent).toEqual([]);
	});
});

describe('flushOutbox: Reihenfolge und Stapel (Issue #71)', () => {
	it('sendet die Warteschlange in Reihenfolge in Stapeln zu 100 und leert sie danach', async () => {
		const ops = Array.from({ length: 250 }, op);
		outbox.push(...ops);
		answer = respond({});
		const outcome = await flushOutbox();
		expect(outcome).toMatchObject({ status: 'done', sent: 250, listIds: [L] });
		expect(sent.map((s) => s.ops.length)).toEqual([100, 100, 50]);
		expect(sent.flatMap((s) => s.ops.map((o) => o.id))).toEqual(ops.map((o) => o.id));
		expect(outbox).toEqual([]);
	});

	it('löscht einen Stapel erst nach der Antwort des Servers', async () => {
		const ops = Array.from({ length: 150 }, op);
		outbox.push(...ops);
		const waiting: number[] = [];
		answer = (batch) => {
			// Beim Senden liegt der Stapel noch vollständig in der Warteschlange.
			waiting.push(outbox.length);
			return respond({})(batch);
		};
		await flushOutbox();
		expect(waiting).toEqual([150, 50]);
	});

	it('Netzfehler mitten im Abgleich: gesendete Stapel sind erledigt, der Rest bleibt in Reihenfolge', async () => {
		const ops = Array.from({ length: 150 }, op);
		outbox.push(...ops);
		let calls = 0;
		vi.stubGlobal('fetch', (_url: string, init: RequestInit) => {
			if (++calls > 1) return Promise.reject(new TypeError('Failed to fetch'));
			const body = JSON.parse(init.body as string) as { ops: SyncOp[] };
			return Promise.resolve(respond({})(body.ops));
		});
		const outcome = await flushOutbox();
		expect(outcome).toMatchObject({ status: 'offline', sent: 100 });
		expect(outbox).toEqual(ops.slice(100));
	});

	it('Server antwortet nicht: nach 15 Sekunden abbrechen, offline, nichts entfernt', async () => {
		vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
		vi.setSystemTime(NOW);
		const a = op();
		outbox.push(a);
		vi.stubGlobal(
			'fetch',
			(_url: string, init: RequestInit) =>
				new Promise((_resolve, reject) => {
					init.signal?.addEventListener('abort', () => reject(new DOMException('', 'AbortError')));
				})
		);
		const pending = flushOutbox();
		await vi.advanceTimersByTimeAsync(14_999);
		let settled = false;
		void pending.then(() => (settled = true));
		await Promise.resolve();
		expect(settled).toBe(false);
		await vi.advanceTimersByTimeAsync(1);
		expect((await pending).status).toBe('offline');
		expect(outbox).toEqual([a]);
	});

	it('kommen beim Senden ständig neue Operationen hinzu, endet der Lauf nach 20 Runden', async () => {
		outbox.push(op());
		answer = (batch) => {
			outbox.push(op());
			return respond({})(batch);
		};
		const outcome = await flushOutbox();
		expect(sent).toHaveLength(20);
		expect(outcome).toMatchObject({ status: 'done', sent: 20 });
		expect(outbox).toHaveLength(1);
	});
});

describe('flushOutbox: nur ein Lauf gleichzeitig', () => {
	it('gleichzeitige Aufrufe teilen sich einen Lauf und senden nur einmal', async () => {
		const a = op();
		outbox.push(a);
		answer = respond({});
		const first = flushOutbox();
		const second = flushOutbox();
		expect(second).toBe(first);
		expect(await second).toMatchObject({ status: 'done', sent: 1 });
		expect(sent).toHaveLength(1);
	});

	it('nach dem Ende startet der nächste Aufruf einen neuen Lauf, auch nach einem Fehler', async () => {
		const a = op();
		outbox.push(a);
		vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')));
		const first = flushOutbox();
		expect((await first).status).toBe('offline');

		vi.stubGlobal('fetch', (_url: string, init: RequestInit) => {
			const body = JSON.parse(init.body as string) as { ops: SyncOp[] };
			return Promise.resolve(respond({})(body.ops));
		});
		const second = flushOutbox();
		expect(second).not.toBe(first);
		expect((await second).status).toBe('done');
		expect(outbox).toEqual([]);
	});

	it('eine unbrauchbare Antwort lässt die Warteschlange liegen und blockiert spätere Läufe nicht', async () => {
		const a = op();
		outbox.push(a);
		answer = () => Response.json({});
		await expect(flushOutbox()).rejects.toThrow();
		expect(outbox).toEqual([a]);

		answer = respond({});
		expect((await flushOutbox()).status).toBe('done');
		expect(outbox).toEqual([]);
	});
});

describe('Fehlversuche', () => {
	it('zählt hoch und merkt den ersten Fehlversuch', () => {
		const first = nextRetry(undefined, NOW);
		expect(first).toEqual({ attempts: 1, firstErrorAt: NOW });
		expect(nextRetry(first, NOW + 5)).toEqual({ attempts: 2, firstErrorAt: NOW });
	});

	it('aufgeben erst mit genug Versuchen und genug Zeit', () => {
		const many = { attempts: MAX_ERROR_ATTEMPTS, firstErrorAt: NOW };
		expect(shouldGiveUp(many, NOW + MIN_RETRY_MS - 1)).toBe(false);
		expect(shouldGiveUp(many, NOW + MIN_RETRY_MS)).toBe(true);
		expect(shouldGiveUp({ attempts: MAX_ERROR_ATTEMPTS - 1, firstErrorAt: 0 }, NOW)).toBe(false);
	});
});

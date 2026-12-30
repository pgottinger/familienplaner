import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { contextDb, runInContext } from '../db/context.ts';
import { subscribe } from '../events.ts';
import { checkFinanceUnlock } from '../finance/unlock.ts';
import { createList, listLists } from '../todos/lists.ts';
import { createDemoService, DEMO_IDLE_MS, type DemoService } from './service.ts';

let tempDir: string;
let demo: DemoService;
const db = contextDb();

// PIN-Hashes und Datenmenge dauern in der CI länger als die üblichen 5 s.
vi.setConfig({ testTimeout: 30_000 });

beforeEach(() => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime('2027-03-16T06:40:00Z');
	vi.spyOn(console, 'info').mockImplementation(() => {});
	tempDir = mkdtempSync(join(tmpdir(), 'demo-spec-'));
	demo = createDemoService({ migrationsFolder: 'drizzle', tempDir });
});
afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
	rmSync(tempDir, { recursive: true, force: true });
});

const lists = (token: string) =>
	runInContext(demo.visit(token)!.context, () => listLists(db).map((l) => l.name));
const addList = (token: string, name: string) =>
	runInContext(demo.visit(token)!.context, () => createList(db, name));
const later = (ms: number) => vi.setSystemTime(Date.now() + ms);

describe('Demo-Modus', () => {
	it('meldet als Anna an, mit entsperrten Finanzen', async () => {
		const visit = demo.visit(await demo.start())!;
		expect(visit.person).toMatchObject({ name: 'Anna', role: 'parent', isAdmin: true });
		expect(checkFinanceUnlock(visit.context.db, visit.sessionId)).toBe(true);
	});

	it('teilt eine Demo zwischen allen Browsern, auch bei gleichzeitigem Start', async () => {
		const [a, b] = await Promise.all([demo.start(), demo.start()]);
		expect(a).not.toBe(b);
		addList(a, 'Gemeinsam');
		expect(lists(b)).toContain('Gemeinsam');
		expect(readdirSync(tempDir)).toHaveLength(1);
	});

	it('kennt fremde und alte Tokens nicht', async () => {
		expect(demo.visit('irgendwas')).toBeNull();
		await demo.start();
		expect(demo.visit('irgendwas')).toBeNull();
		expect(demo.visit('')).toBeNull();
	});

	it('setzt neu auf: Änderungen weg, offene Browser bleiben angemeldet und laden neu', async () => {
		const token = await demo.start();
		const before = demo.visit(token)!;
		addList(token, 'Nur zum Ausprobieren');
		const topics: string[] = [];
		const off = runInContext(before.context, () => subscribe((e) => topics.push(e.topic)));
		await demo.reset();
		off();
		const after = demo.visit(token)!;
		expect(after.context.db).not.toBe(before.context.db);
		expect(lists(token)).not.toContain('Nur zum Ausprobieren');
		expect(checkFinanceUnlock(after.context.db, after.sessionId)).toBe(true);
		expect(topics).toEqual(['persons']);
	});

	it('verwirft Daten und Fotos, wenn der letzte Browser beendet', async () => {
		const a = await demo.start();
		const b = await demo.start();
		const dir = demo.visit(a)!.context.attachmentsDir!;
		writeFileSync(join(dir, 'foto.jpg'), 'x');
		demo.end(demo.visit(a)!.sessionId);
		expect(demo.visit(a)).toBeNull();
		expect(demo.visit(b)).not.toBeNull();
		demo.end(demo.visit(b)!.sessionId);
		expect(demo.visit(b)).toBeNull();
		await vi.waitFor(() => expect(existsSync(dir)).toBe(false));
		// Beenden und Neu aufsetzen ohne laufende Demo tun nichts.
		demo.end('x');
		await demo.reset();
		expect(readdirSync(tempDir)).toEqual([]);
	});

	it('endet nach 4 Stunden ohne Nutzung; ein offener Tab allein hält sie nicht', async () => {
		const token = await demo.start();
		later(DEMO_IDLE_MS - 1000);
		expect(demo.visit(token)).not.toBeNull();
		later(DEMO_IDLE_MS - 1000);
		expect(demo.visit(token, false)).not.toBeNull();
		later(1000);
		demo.expire();
		expect(demo.visit(token)).toBeNull();
	});

	it('legt am nächsten Tag beim Start frische Daten an', async () => {
		vi.setSystemTime('2027-03-16T22:00:00Z');
		const token = await demo.start();
		addList(token, 'Von gestern');
		later(90 * 60 * 1000);
		const next = await demo.start();
		expect(lists(next)).not.toContain('Von gestern');
		expect(lists(token)).not.toContain('Von gestern');
	});
});

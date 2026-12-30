import { setTimeout as sleep } from 'node:timers/promises';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Db } from '../auth/db-type.ts';
import { createBus, publish, subscribe } from '../events.ts';
import { createList, listLists } from '../todos/lists.ts';
import { actualDb, contextDb, runInContext } from './context.ts';
import { createTestDb } from './test-db.ts';

let real: Db;
let demo: Db;
const db = contextDb();

beforeEach(() => {
	real = createTestDb();
	demo = createTestDb();
});

const names = () => listLists(db).map((l) => l.name);

describe('Datenbank der Anfrage', () => {
	it('wirft ohne Kontext, statt irgendeine Datenbank zu nehmen', () => {
		expect(names).toThrow('Keine Datenbank für diese Anfrage festgelegt.');
		expect(() => actualDb(db)).toThrow('Keine Datenbank');
	});

	it('trennt gleichzeitige Anfragen auch nach einem await', async () => {
		const request = (own: Db, name: string, ms: number) =>
			runInContext({ db: own }, async () => {
				createList(db, `${name} vorher`);
				await sleep(ms);
				createList(db, `${name} nachher`);
				return names();
			});
		const [a, b] = await Promise.all([request(real, 'echt', 6), request(demo, 'Demo', 2)]);
		expect(a).toEqual(['echt vorher', 'echt nachher']);
		expect(b).toEqual(['Demo vorher', 'Demo nachher']);
	});

	it('macht eine Transaktion bei einem Fehler rückgängig', () => {
		runInContext({ db: demo }, () => {
			expect(() =>
				db.transaction((tx) => {
					createList(tx, 'halb fertig');
					throw new Error('Abbruch');
				})
			).toThrow('Abbruch');
			expect(names()).toEqual([]);
		});
	});

	it('nennt die tatsächliche Datenbank als Schlüssel für Zustand im Speicher', () => {
		expect(runInContext({ db: demo }, () => actualDb(db))).toBe(demo);
		expect(runInContext({ db: real }, () => actualDb(db))).toBe(real);
		expect(actualDb(real)).toBe(real);
	});
});

describe('Live-Meldungen', () => {
	it('bleiben auf ihrer Seite', () => {
		const got: string[] = [];
		const context = { db: demo, bus: createBus() };
		const offReal = subscribe((e) => got.push(`echt: ${e.topic}`));
		const offDemo = runInContext(context, () => subscribe((e) => got.push(`Demo: ${e.topic}`)));
		publish({ topic: 'todos' });
		runInContext(context, () => publish({ topic: 'meals' }));
		offReal();
		offDemo();
		expect(got).toEqual(['echt: todos', 'Demo: meals']);
	});
});

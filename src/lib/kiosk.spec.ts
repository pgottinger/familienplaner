import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ACTOR_ACTION_LIST, formActionName, needsActor } from './kiosk.ts';

const url = (path: string) => new URL(path, 'https://familie.example');

describe('Familiengerät: wann „Wer bist du?“ gefragt wird (Issue #65)', () => {
	it('fragt, wo die Person zählt: Todo abhaken, Aufgabe erledigt/übernehmen, Einkauf abschließen, Bewerten', () => {
		for (const path of [
			'/?/toggle',
			'/?/choreDone',
			'/todos?/toggle',
			'/todos/0f6a1c1e-0000-4000-8000-000000000001?/toggle',
			'/todos/0f6a1c1e-0000-4000-8000-000000000001/0f6a1c1e-0000-4000-8000-000000000002?/toggle',
			'/aufgaben?/done',
			'/aufgaben?/take',
			'/aufgaben/0f6a1c1e-0000-4000-8000-000000000001?/done',
			'/einkauf/0f6a1c1e-0000-4000-8000-000000000001?/finish',
			'/essen?/rate',
			'/essen/rezepte/0f6a1c1e-0000-4000-8000-000000000001?/rate'
		]) {
			expect(needsActor(url(path)), path).toBe(true);
		}
	});

	it('fragt nicht beim Anlegen, Ändern, Sortieren und Löschen – auch nicht beim Abhaken im Einkauf', () => {
		for (const path of [
			'/einkauf/0f6a1c1e-0000-4000-8000-000000000001?/add',
			'/einkauf/0f6a1c1e-0000-4000-8000-000000000001?/check',
			'/einkauf/0f6a1c1e-0000-4000-8000-000000000001?/suggest',
			'/einkauf?/create',
			'/kalender/neu',
			'/kalender/termin/abc/bearbeiten?/save',
			'/kalender/termin/abc/bearbeiten?/delete',
			'/todos/0f6a1c1e-0000-4000-8000-000000000001?/add',
			'/todos?/createList',
			'/essen?/random',
			'/essen?/move',
			'/essen/rezepte/neu',
			'/aufgaben/neu',
			'/aufgaben?/reorder',
			'/statistik/einkauf?/amount',
			'/logout',
			'/geraet?/theme'
		]) {
			expect(needsActor(url(path)), path).toBe(false);
		}
	});

	it('liest den Action-Namen auch neben anderen Parametern', () => {
		expect(formActionName(url('/todos?bearbeiten&/renameList'))).toBe('renameList');
		expect(formActionName(url('/kalender/neu'))).toBe('default');
		expect(needsActor(url('/todos/?/toggle'))).toBe(true);
	});

	it('jede gelistete Action gibt es wirklich (Schutz gegen Umbenennen)', () => {
		const base = join(process.cwd(), 'src', 'routes', '(app)');
		const files: string[] = [];
		const walk = (dir: string) => {
			for (const name of readdirSync(dir)) {
				const p = join(dir, name);
				if (statSync(p).isDirectory()) walk(p);
				else if (name.endsWith('.ts') && !name.endsWith('.spec.ts')) files.push(p);
			}
		};
		walk(base);
		const source = files.map((f) => readFileSync(f, 'utf8')).join('\n');
		for (const [, actions] of ACTOR_ACTION_LIST) {
			for (const action of actions) {
				expect(source, action).toMatch(new RegExp(`^\\t${action}(:|,)`, 'm'));
			}
		}
	});
});

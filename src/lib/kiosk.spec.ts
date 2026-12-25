import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ACTOR_ACTION_LIST, formActionName, needsActor, routeNeedsActor } from './kiosk.ts';

const url = (path: string) => new URL(path, 'https://familie.example');
const ID = '0f6a1c1e-0000-4000-8000-000000000001';
const ID2 = '0f6a1c1e-0000-4000-8000-000000000002';

/** Wo die Person zählt: Route-ID, Action und eine passende Adresse. */
const ACTOR_CASES: [string, string, string][] = [
	['/(app)', 'toggle', '/?/toggle'],
	['/(app)', 'choreDone', '/?/choreDone'],
	['/(app)/todos', 'toggle', '/todos?/toggle'],
	['/(app)/todos/[id]', 'toggle', `/todos/${ID}?/toggle`],
	['/(app)/todos/[id]/[itemId]', 'toggle', `/todos/${ID}/${ID2}?/toggle`],
	['/(app)/aufgaben', 'done', '/aufgaben?/done'],
	['/(app)/aufgaben', 'take', '/aufgaben?/take'],
	['/(app)/aufgaben/[id]', 'done', `/aufgaben/${ID}?/done`],
	['/(app)/aufgaben/[id]', 'take', `/aufgaben/${ID}?/take`],
	['/(app)/einkauf/[id]', 'finish', `/einkauf/${ID}?/finish`],
	['/(app)/essen', 'rate', '/essen?/rate'],
	['/(app)/essen/rezepte/[id]', 'rate', `/essen/rezepte/${ID}?/rate`]
];

/** Wo die Person nicht zählt (Anlegen, Ändern, Sortieren, Löschen, gesperrte Bereiche). */
const NO_ACTOR_CASES: [string | null, string, string][] = [
	['/(app)/einkauf/[id]', 'add', `/einkauf/${ID}?/add`],
	['/(app)/einkauf/[id]', 'check', `/einkauf/${ID}?/check`],
	['/(app)/einkauf/[id]', 'suggest', `/einkauf/${ID}?/suggest`],
	['/(app)/einkauf', 'create', '/einkauf?/create'],
	['/(app)/einkauf/[id]/eintrag/[itemId]', 'update', `/einkauf/${ID}/eintrag/${ID2}?/update`],
	['/(app)/kalender/neu', 'default', '/kalender/neu'],
	['/(app)/kalender/termin/[id]/bearbeiten', 'save', '/kalender/termin/abc/bearbeiten?/save'],
	['/(app)/kalender/termin/[id]/bearbeiten', 'delete', '/kalender/termin/abc/bearbeiten?/delete'],
	['/(app)/todos/[id]', 'add', `/todos/${ID}?/add`],
	['/(app)/todos/[id]/[itemId]', 'attachUpload', `/todos/${ID}/${ID2}?/attachUpload`],
	['/(app)/todos', 'createList', '/todos?/createList'],
	['/(app)/essen', 'random', '/essen?/random'],
	['/(app)/essen', 'move', '/essen?/move'],
	['/(app)/essen/rezepte/[id]', 'plan', `/essen/rezepte/${ID}?/plan`],
	['/(app)/essen/rezepte/neu', 'default', '/essen/rezepte/neu'],
	['/(app)/essen/tag/[date]', 'setRecipe', '/essen/tag/2026-12-24?/setRecipe'],
	['/(app)/aufgaben/neu', 'default', '/aufgaben/neu'],
	['/(app)/aufgaben', 'reorder', '/aufgaben?/reorder'],
	['/(app)/aufgaben/[id]/bearbeiten', 'save', `/aufgaben/${ID}/bearbeiten?/save`],
	['/(app)/statistik/einkauf', 'amount', '/statistik/einkauf?/amount'],
	['/(app)/schule/noten', 'add', '/schule/noten?/add'],
	['/(app)/schule/plan/[planId]', 'lesson', `/schule/plan/${ID}?/lesson`],
	['/(app)/schule/aenderung/neu', 'default', '/schule/aenderung/neu'],
	['/(app)/schule/plan/[planId]/faecher', 'add', `/schule/plan/${ID}/faecher?/add`],
	['/(app)/finanzen', 'default', '/finanzen'],
	['/(app)/einstellungen/geraete', 'setup', '/einstellungen/geraete?/setup'],
	['/logout', 'default', '/logout'],
	['/geraet', 'theme', '/geraet?/theme'],
	[null, 'toggle', '/gibt-es-nicht?/toggle']
];

describe('Familiengerät: wann „Wer bist du?“ gefragt wird (Issue #65)', () => {
	it('fragt, wo die Person zählt: Todo abhaken, Aufgabe erledigt/übernehmen, Einkauf abschließen, Bewerten', () => {
		for (const [routeId, action, path] of ACTOR_CASES) {
			expect(routeNeedsActor(routeId, action), `${routeId} ${action}`).toBe(true);
			expect(needsActor(url(path)), path).toBe(true);
		}
	});

	it('fragt nicht beim Anlegen, Ändern, Sortieren und Löschen – auch nicht beim Abhaken im Einkauf', () => {
		for (const [routeId, action, path] of NO_ACTOR_CASES) {
			expect(routeNeedsActor(routeId, action), `${routeId} ${action}`).toBe(false);
			expect(needsActor(url(path)), path).toBe(false);
		}
	});

	it('liest den Action-Namen auch neben anderen Parametern', () => {
		expect(formActionName(url('/todos?bearbeiten&/renameList'))).toBe('renameList');
		expect(formActionName(url('/kalender/neu'))).toBe('default');
		expect(formActionName(url('/todos?/%74oggle'))).toBe('toggle');
	});

	it('der Server entscheidet über die Route-ID, nicht über den Pfad (TM-05, Issue #97)', () => {
		// SvelteKit wählt für `/to%64os/<id>` und `/todos/<id>/` dieselbe Route `/(app)/todos/[id]`;
		// der Hook bekommt deren ID, egal wie der Pfad geschrieben ist.
		const encoded = url(`/to%64os/${ID}?/toggle`);
		expect(encoded.pathname).toBe(`/to%64os/${ID}`);
		expect(routeNeedsActor('/(app)/todos/[id]', formActionName(encoded))).toBe(true);
		const encodedAction = url(`/todos/${ID}?/%74oggle`);
		expect(routeNeedsActor('/(app)/todos/[id]', formActionName(encodedAction))).toBe(true);
		// Namen, die es nur in der Liste gibt, nicht als Route: kein Treffer über Prototypen.
		expect(routeNeedsActor('constructor', 'toggle')).toBe(false);
		expect(routeNeedsActor('/todos/[id]', 'toggle')).toBe(false);
	});

	it('fragt im Browser auch bei kodiertem Pfad und Schrägstrich am Ende', () => {
		for (const path of [
			`/to%64os/${ID}?/toggle`,
			`/todos/${ID}/?/toggle`,
			'/todos/?/toggle',
			`/%61ufgaben/${ID}?/done`,
			'/essen/?/rate'
		]) {
			expect(needsActor(url(path)), path).toBe(true);
		}
		// Kaputte Kodierung trifft keine Route – SvelteKit antwortet selbst mit einem Fehler.
		expect(needsActor(url('/todos/%E0%A4%A?/toggle'))).toBe(false);
	});

	const routesDir = join(process.cwd(), 'src', 'routes');
	const routeDir = (routeId: string) => join(routesDir, ...routeId.split('/').filter(Boolean));

	it('jede gelistete Route und Action gibt es wirklich (Schutz gegen Umbenennen)', () => {
		for (const [routeId, actions] of ACTOR_ACTION_LIST) {
			expect(routeId, routeId).toMatch(/^\/\(app\)(\/([a-z]+|\[[a-zA-Z]+\]))*$/);
			const file = join(routeDir(routeId), '+page.server.ts');
			expect(existsSync(file), file).toBe(true);
			const source = readFileSync(file, 'utf8');
			for (const action of actions) {
				expect(source, `${routeId} ${action}`).toMatch(new RegExp(`^\\t${action}(:|,)`, 'm'));
			}
		}
	});

	it('jede Route mit einer Action, bei der die Person zählt, steht in der Liste', () => {
		// Neue Seite mit „abhaken“, „erledigt“, „übernehmen“, „abschließen“ oder „bewerten“:
		// muss in ACTOR_ACTIONS – sonst speichert das Gerät ohne Person.
		const counted = new Set(ACTOR_ACTION_LIST.flatMap(([, actions]) => actions));
		const listed = new Map(ACTOR_ACTION_LIST);
		const found: string[] = [];
		const walk = (dir: string) => {
			for (const name of readdirSync(dir)) {
				const p = join(dir, name);
				if (statSync(p).isDirectory()) walk(p);
				else if (name === '+page.server.ts') {
					const source = readFileSync(p, 'utf8');
					const routeId =
						'/' +
						dir
							.slice(routesDir.length + 1)
							.split(/[\\/]/)
							.join('/');
					for (const action of counted) {
						if (new RegExp(`^\\t${action}(:|,)`, 'm').test(source)) {
							found.push(`${routeId} ${action}`);
							expect(listed.get(routeId) ?? [], `${routeId} ${action}`).toContain(action);
						}
					}
				}
			}
		};
		walk(join(routesDir, '(app)'));
		expect(found.length).toBe(ACTOR_ACTION_LIST.flatMap(([, a]) => a).length);
	});
});

import { beforeAll, describe, expect, it, vi } from 'vitest';
import { isHttpError, isRedirect } from '@sveltejs/kit';

/**
 * Schicht 3 des Zugriffsschutzes für die Finanzen (Issue #114): Jeder Export jeder
 * Server-Datei unter `(app)/finanzen/` und `api/finanzen/` – `load`, jede Action und jede
 * HTTP-Methode – wird als Kind, am Familiengerät (mit und ohne „Wer bist du?“), als
 * Elternteil mit persönlicher Anmeldung am Gerät und ohne Anmeldung **ausgeführt** und
 * muss abweisen. Datenbank und Live-Meldungen (`publish`) sind gesperrt: Liest oder meldet
 * eine Route etwas vor der Prüfung, schlägt der Test ebenfalls fehl.
 * (Klammern im Glob wären Muster-Syntax, daher breit holen und filtern.)
 */
vi.mock('#lib/server/db/index.ts', () => ({
	db: new Proxy(
		{},
		{
			get() {
				throw new Error('Datenbankzugriff vor der Rechteprüfung');
			}
		}
	)
}));

// Live-Meldungen sind ein Seiteneffekt: Wer vor der Prüfung `publish` aufruft, fällt auf.
vi.mock('#lib/server/events.ts', () => ({
	publish: () => {
		throw new Error('Live-Meldung vor der Rechteprüfung');
	},
	subscribe: () => {
		throw new Error('Live-Abo vor der Rechteprüfung');
	}
}));

// Freigabe mit PIN (E-3): für den Fall „Eltern ohne Freigabe“ nie freigegeben. Die übrigen
// Funktionen dürfen vor der Prüfung gar nicht laufen.
vi.mock('#lib/server/finance/unlock.ts', () => ({
	FINANCE_UNLOCK_MS: 30 * 60 * 1000,
	checkFinanceUnlock: () => false,
	unlockFinance: () => {
		throw new Error('Freigabe vor der Rechteprüfung');
	},
	lockFinance: () => {
		throw new Error('Sperren vor der Rechteprüfung');
	}
}));

const serverFiles = import.meta.glob<Record<string, unknown>>(
	'/src/routes/**/+{page.server,layout.server,server}.ts'
);
const isFinancePage = (path: string) => path.startsWith('/src/routes/(app)/finanzen/');
const isFinanceApi = (path: string) => path.startsWith('/src/routes/api/finanzen/');
const financePaths = Object.keys(serverFiles).filter((p) => isFinancePage(p) || isFinanceApi(p));

const HTTP_METHODS = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'fallback'];

type Who =
	| 'Kind'
	| 'Familiengerät'
	| 'Familiengerät mit Elternteil'
	| 'Elternteil persönlich am Familiengerät'
	| 'ohne Anmeldung';

const person = (role: 'parent' | 'child', isAdmin = false): CurrentPerson => ({
	id: 'p1',
	name: 'Anna',
	kuerzel: 'A',
	farbe: '#2563eb',
	isAdmin,
	role,
	theme: 'system'
});
const device = { id: 'd1', name: 'Küche', theme: 'system' as const };

const LOCALS: Record<Who, App.Locals> = {
	Kind: {
		person: person('child'),
		sessionId: 's1',
		device: null,
		actor: false,
		deviceSessionEndsAt: null
	},
	Familiengerät: {
		person: { ...person('child'), id: 'd1' },
		sessionId: null,
		device,
		actor: false,
		deviceSessionEndsAt: null
	},
	'Familiengerät mit Elternteil': {
		// Selbst wenn die Auswahl die Rolle Eltern trüge, bleibt das Gerät gesperrt.
		person: person('parent', true),
		sessionId: null,
		device,
		actor: true,
		deviceSessionEndsAt: null
	},
	'Elternteil persönlich am Familiengerät': {
		// Gerätegebundene Sitzung (#94): Kiosk-Locals sind dann nicht gesetzt.
		person: person('parent', true),
		sessionId: 's2',
		device: null,
		actor: false,
		deviceSessionEndsAt: new Date('2026-12-18T21:00:00Z')
	},
	'ohne Anmeldung': {
		person: null,
		sessionId: null,
		device: null,
		actor: false,
		deviceSessionEndsAt: null
	}
};

function event(locals: App.Locals, method = 'GET') {
	const url = new URL('http://localhost/finanzen');
	return {
		locals,
		params: {},
		url,
		route: { id: '/(app)/finanzen' },
		request: new Request(
			url,
			method === 'GET' || method === 'HEAD'
				? { method }
				: {
						method,
						body: new FormData()
					}
		),
		cookies: { get: () => undefined, getAll: () => [], set() {}, delete() {}, serialize: () => '' },
		fetch: () => Promise.reject(new Error('kein fetch im Test')),
		getClientAddress: () => '127.0.0.1',
		platform: undefined,
		setHeaders() {},
		depends() {},
		untrack: <T>(fn: () => T) => fn(),
		parent: () => Promise.resolve({}),
		isDataRequest: false,
		isSubRequest: false,
		isRemoteRequest: false
	};
}

/** Ruft `fn` auf und liefert, wie es abgewiesen hat. */
async function outcome(fn: () => unknown): Promise<string> {
	try {
		await fn();
		return 'durchgelassen';
	} catch (e) {
		if (isHttpError(e)) return `HTTP ${e.status}`;
		if (isRedirect(e)) return e.location.startsWith('/login') ? 'Login' : `→ ${e.location}`;
		return `Fehler: ${e instanceof Error ? e.message : String(e)}`;
	}
}

const expected = (who: Who) => (who === 'ohne Anmeldung' ? ['HTTP 401', 'Login'] : ['HTTP 403']);

type Call = {
	path: string;
	name: string;
	method: string;
	run: (locals: App.Locals) => unknown;
};
const calls: Call[] = [];

beforeAll(async () => {
	for (const path of financePaths) {
		const mod = await serverFiles[path]();
		const fns = (value: unknown, name: string, method = 'GET') => {
			if (typeof value === 'function') {
				const fn = value as (e: ReturnType<typeof event>) => unknown;
				calls.push({ path, name, method, run: (l) => fn(event(l, method)) });
			}
		};
		fns(mod.load, 'load');
		const actions = (mod.actions ?? {}) as Record<string, unknown>;
		for (const [name, action] of Object.entries(actions)) fns(action, `action ${name}`, 'POST');
		for (const method of HTTP_METHODS)
			fns(mod[method], method, method === 'fallback' ? 'POST' : method);
	}
});

describe('Zugriffsschutz der Finanzen', () => {
	it('findet die Dateien des Bereichs, auch das Layout', () => {
		expect(financePaths).toContain('/src/routes/(app)/finanzen/+layout.server.ts');
		expect(financePaths).toContain('/src/routes/(app)/finanzen/+page.server.ts');
	});

	it('Endpunkte (+server.ts) gibt es nur unter /api/finanzen, nicht unter (app)/finanzen', () => {
		// Der Hook bricht nur bei /api/finanzen vor der Route ab; unter (app) liefen
		// Endpunkte bis zum Ersetzen der Antwort durch.
		const endpoints = financePaths.filter((p) => isFinancePage(p) && p.endsWith('/+server.ts'));
		expect(endpoints).toEqual([]);
	});

	it('jede Seite unter finanzen hat eine eigene Server-Datei', () => {
		const pages = Object.keys(import.meta.glob('/src/routes/**/+page.svelte')).filter(
			isFinancePage
		);
		for (const page of pages) {
			expect(financePaths).toContain(page.replace('+page.svelte', '+page.server.ts'));
		}
	});

	it('jedes load, jede Action und jeder Endpunkt weist Kinder, Familiengerät und Unangemeldete ab', async () => {
		expect(calls.length).toBeGreaterThanOrEqual(2);
		const wrong: string[] = [];
		for (const call of calls) {
			for (const who of Object.keys(LOCALS) as Who[]) {
				const result = await outcome(() => call.run(LOCALS[who]));
				if (!expected(who).includes(result)) {
					wrong.push(`${call.path} ${call.name} als ${who}: ${result}`);
				}
			}
		}
		expect(wrong).toEqual([]);
	});

	it('Eltern ohne Freigabe: Seiten leiten zur PIN-Abfrage um, Änderungen und Endpunkte 403', async () => {
		const parent: App.Locals = {
			person: person('parent'),
			sessionId: 's1',
			device: null,
			actor: false,
			deviceSessionEndsAt: null
		};
		// Ausnahmen: das Layout (nur Rolle) und die Freigabe-Seite selbst.
		const guarded = calls.filter(
			(c) =>
				!c.path.endsWith('/finanzen/+layout.server.ts') &&
				!c.path.startsWith('/src/routes/(app)/finanzen/freigabe/')
		);
		expect(guarded.length).toBeGreaterThan(20);
		const wrong: string[] = [];
		for (const call of guarded) {
			const result = await outcome(() => call.run(parent));
			const read = call.method === 'GET' || call.method === 'HEAD';
			const ok = read
				? result.startsWith('→ /finanzen/freigabe?redirectTo=')
				: result === 'HTTP 403';
			if (!ok) wrong.push(`${call.path} ${call.name}: ${result}`);
		}
		expect(wrong).toEqual([]);
	});

	it('Eltern kommen durch das Layout', async () => {
		const layout = await serverFiles['/src/routes/(app)/finanzen/+layout.server.ts']();
		const load = layout.load as (e: unknown) => unknown;
		const parent = {
			person: person('parent'),
			sessionId: 's1',
			device: null,
			actor: false,
			deviceSessionEndsAt: null
		};
		expect(await outcome(() => load(event(parent)))).toBe('durchgelassen');
	});
});

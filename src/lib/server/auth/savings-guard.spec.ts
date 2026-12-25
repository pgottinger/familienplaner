import { beforeAll, describe, expect, it, vi } from 'vitest';
import { isHttpError, isRedirect } from '@sveltejs/kit';

/**
 * Zugriffsschutz des Kindersparplans (Issue #157): Lesen dürfen alle, ändern nur Eltern und
 * nie am Familiengerät. Jede Action unter `(app)/sparen/` und das `load` der Eltern-Seiten
 * (Buchung, Sparplan) wird als Kind, am Familiengerät (mit und ohne „Wer bist du?“), als
 * Elternteil mit persönlicher Anmeldung am Gerät und ohne Anmeldung **ausgeführt** und muss
 * abweisen, bevor die Datenbank oder eine Live-Meldung berührt wird.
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

const serverFiles = import.meta.glob<Record<string, unknown>>(
	'/src/routes/**/+{page.server,layout.server,server}.ts'
);
const savingsPaths = Object.keys(serverFiles).filter((p) =>
	p.startsWith('/src/routes/(app)/sparen/')
);
const PARENT_PAGES = ['/src/routes/(app)/sparen/buchung/', '/src/routes/(app)/sparen/sparplan/'];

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
	const url = new URL('http://localhost/sparen?kind=00000000-0000-4000-8000-000000000001');
	return {
		locals,
		params: {},
		url,
		route: { id: '/(app)/sparen' },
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

const expected = (who: Who) => (who === 'ohne Anmeldung' ? ['HTTP 401'] : ['HTTP 403']);

type Call = { path: string; name: string; run: (locals: App.Locals) => unknown };
const writes: Call[] = [];
const reads: Call[] = [];

beforeAll(async () => {
	for (const path of savingsPaths) {
		const mod = await serverFiles[path]();
		const actions = (mod.actions ?? {}) as Record<string, unknown>;
		for (const [name, action] of Object.entries(actions)) {
			const fn = action as (e: ReturnType<typeof event>) => unknown;
			writes.push({ path, name: `action ${name}`, run: (l) => fn(event(l, 'POST')) });
		}
		if (typeof mod.load === 'function') {
			const fn = mod.load as (e: ReturnType<typeof event>) => unknown;
			const call = { path, name: 'load', run: (l: App.Locals) => fn(event(l)) };
			(PARENT_PAGES.some((p) => path.startsWith(p)) ? writes : reads).push(call);
		}
	}
});

describe('Zugriffsschutz des Kindersparplans', () => {
	it('findet die Server-Dateien des Bereichs; Endpunkte gibt es dort keine', () => {
		expect(savingsPaths).toContain('/src/routes/(app)/sparen/+page.server.ts');
		expect(savingsPaths.filter((p) => p.endsWith('/+server.ts'))).toEqual([]);
	});

	it('jede Action und die Eltern-Seiten weisen Kinder, Familiengerät und Unangemeldete ab', async () => {
		expect(writes.length).toBeGreaterThanOrEqual(7);
		const wrong: string[] = [];
		for (const call of writes) {
			for (const who of Object.keys(LOCALS) as Who[]) {
				const result = await outcome(() => call.run(LOCALS[who]));
				if (!expected(who).includes(result))
					wrong.push(`${call.path} ${call.name} als ${who}: ${result}`);
			}
		}
		expect(wrong).toEqual([]);
	});

	it('die Kontoseite lesen alle Angemeldeten, auch Kinder und das Familiengerät', async () => {
		expect(reads.map((c) => c.path)).toEqual(['/src/routes/(app)/sparen/+page.server.ts']);
		const [load] = reads;
		const passed = 'Fehler: Datenbankzugriff vor der Rechteprüfung';
		expect(await outcome(() => load.run(LOCALS.Kind))).toBe(passed);
		expect(await outcome(() => load.run(LOCALS['Familiengerät']))).toBe(passed);
		expect(await outcome(() => load.run(LOCALS['ohne Anmeldung']))).toBe('HTTP 401');
	});
});

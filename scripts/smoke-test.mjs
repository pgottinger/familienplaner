#!/usr/bin/env node
/**
 * Smoke-Test gegen den Produktions-Build (Ebene 4 im Testkonzept, docs/qualitaet.md).
 *
 * Startet `node build` mit einer frischen, leeren Datenbank und prüft über HTTP, was
 * die Unit-Tests nicht erreichen: Migrationen beim Start, Zugriffsregeln in
 * hooks.server.ts, Ersteinrichtung und Anmeldung, dass jede Seite ohne Fehler rendert
 * (auch jede Detailseite mit Parametern, mit Testdaten aus Form Actions), Familiengerät
 * (Kioskmodus), Änderungen per Form Action samt Live-Ereignis, CSRF-Schutz und PWA-Dateien.
 *
 * Aufruf (nach `npm run build`):  node scripts/smoke-test.mjs
 * Ergebnis: Ausgabe im Terminal und test-results/smoke.json (für die CI-Zusammenfassung).
 * Keine Abhängigkeiten außer Node 24.
 */
import { spawn } from 'node:child_process';
import {
	mkdtempSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	rmSync,
	statSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, sep } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const PORT = Number(process.env.SMOKE_PORT ?? 3399);
const BASE = `http://127.0.0.1:${PORT}`;
const RESULT_FILE = join(ROOT, 'test-results', 'smoke.json');

/** @type {{ group: string; name: string; ok: boolean; detail: string; ms: number }[]} */
const results = [];

async function check(group, name, fn) {
	const start = performance.now();
	try {
		const detail = (await fn()) ?? '';
		results.push({ group, name, ok: true, detail, ms: Math.round(performance.now() - start) });
		console.log(`  ✓ ${group}: ${name}${detail ? ` (${detail})` : ''}`);
	} catch (err) {
		const detail = err instanceof Error ? err.message : String(err);
		results.push({ group, name, ok: false, detail, ms: Math.round(performance.now() - start) });
		console.log(`  ✗ ${group}: ${name} – ${detail}`);
	}
}

function expect(condition, message) {
	if (!condition) throw new Error(message);
}

// --- Cookies (bewusst minimal: Name=Wert, ohne Pfad/Ablauf) ---------------------
const jar = new Map();
function storeCookies(res) {
	for (const line of res.headers.getSetCookie()) {
		const [pair] = line.split(';');
		const i = pair.indexOf('=');
		const name = pair.slice(0, i).trim();
		const value = pair.slice(i + 1).trim();
		if (value === '' || /max-age=0|expires=thu, 01 jan 1970/i.test(line)) jar.delete(name);
		else jar.set(name, value);
	}
}
const cookieHeader = () => [...jar].map(([k, v]) => `${k}=${v}`).join('; ');

/** HTTP-Anfrage ohne automatische Weiterleitung; mit `auth` werden Cookies gesendet. */
async function request(
	path,
	{ method = 'GET', form, multipart, json, auth = true, origin = BASE, headers } = {}
) {
	const h = new Headers(headers);
	if (auth && jar.size) h.set('cookie', cookieHeader());
	let body;
	if (json !== undefined) {
		// Wie fetch() aus der App (z. B. Offline-Abgleich des Einkaufs).
		method = 'POST';
		body = JSON.stringify(json);
		h.set('content-type', 'application/json');
		h.set('origin', origin);
	} else if (multipart) {
		// Datei-Upload wie ein Browser-Formular (Content-Type mit Boundary setzt fetch).
		method = 'POST';
		body = multipart;
		h.set('origin', origin);
		if (!h.has('accept')) h.set('accept', 'text/html');
	} else if (form) {
		method = 'POST';
		body = new URLSearchParams(form);
		h.set('content-type', 'application/x-www-form-urlencoded');
		h.set('origin', origin);
		// Wie ein Browser-Formular ohne JavaScript (sonst antwortet SvelteKit mit JSON).
		if (!h.has('accept')) h.set('accept', 'text/html');
	}
	const res = await fetch(BASE + path, { method, headers: h, body, redirect: 'manual' });
	if (auth) storeCookies(res);
	return res;
}

/**
 * Enthält die Seite einen Link auf den Bereich? Links rendert SvelteKit relativ
 * (`href="./finanzen"`), deshalb nicht nach `href="/finanzen"` suchen.
 */
function menuLinks(html, area) {
	return new RegExp(`href="(?:\\.{1,2}/)*/?${area}"`).test(html);
}

/**
 * Seiten unter src/routes/(app) als URL-Pfade: ohne `params` die statischen (ohne
 * Parameter wie [id]), mit `params` nur die mit Parametern (als Route, z. B. `/todos/[id]`).
 */
function appPages({ params = false } = {}) {
	const base = join(ROOT, 'src', 'routes', '(app)');
	const pages = [];
	const walk = (dir) => {
		for (const name of readdirSync(dir)) {
			const path = join(dir, name);
			if (statSync(path).isDirectory()) {
				if (params || !name.includes('[')) walk(path);
			} else if (name === '+page.svelte' || name === '+page.server.ts') {
				const rel = relative(base, dir).split(sep).filter(Boolean);
				const url = '/' + rel.join('/');
				if (params !== url.includes('[')) continue;
				if (!pages.includes(url)) pages.push(url);
			}
		}
	};
	walk(base);
	return pages.sort();
}

// --- Server starten ----------------------------------------------------------------
const tmp = mkdtempSync(join(tmpdir(), 'familienplaner-smoke-'));
const server = spawn(process.execPath, ['build'], {
	cwd: ROOT,
	env: {
		...process.env,
		NODE_ENV: 'production',
		PORT: String(PORT),
		HOST: '127.0.0.1',
		ORIGIN: BASE,
		// Wie im Dockerfile: Commit des Images für „Über die App“.
		APP_REVISION: 'abc1234',
		DATABASE_URL: join(tmp, 'smoke.db'),
		// Wie im Dockerfile: Platz für Foto-Uploads (Issue #67).
		BODY_SIZE_LIMIT: '6M',
		// Kalender bleibt aus (leere DB, keine Zugangsdaten): kein Zugriff auf Google im Test.
		MIGRATIONS_DIR: join(ROOT, 'drizzle')
	},
	stdio: ['ignore', 'pipe', 'pipe']
});
let serverLog = '';
server.stdout.on('data', (d) => (serverLog += d));
server.stderr.on('data', (d) => (serverLog += d));

async function waitForServer() {
	for (let i = 0; i < 100; i++) {
		if (server.exitCode !== null) throw new Error(`Server beendet (Code ${server.exitCode})`);
		try {
			const res = await fetch(`${BASE}/healthz`);
			if (res.ok) return;
		} catch {
			// noch nicht bereit
		}
		await new Promise((r) => setTimeout(r, 200));
	}
	throw new Error('Server antwortet nicht innerhalb von 20 s');
}

/** Liest Server-Sent Events, bis `predicate` zutrifft oder die Zeit abläuft. */
async function waitForEvent(path, predicate, trigger, timeoutMs = 5000) {
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), timeoutMs);
	try {
		const res = await fetch(BASE + path, {
			headers: { cookie: cookieHeader() },
			signal: controller.signal
		});
		expect(res.status === 200, `Status ${res.status}`);
		const reader = res.body.getReader();
		const decoder = new TextDecoder();
		let buffer = '';
		let triggered = false;
		for (;;) {
			if (!triggered) {
				// Erst auslösen, wenn die Verbindung steht (erste Zeile `retry:` ist da).
				const first = await reader.read();
				buffer += decoder.decode(first.value ?? new Uint8Array());
				triggered = true;
				await trigger();
				continue;
			}
			const { value, done } = await reader.read();
			if (done) throw new Error('Verbindung beendet');
			buffer += decoder.decode(value);
			for (const line of buffer.split('\n')) {
				if (line.startsWith('data: ') && predicate(JSON.parse(line.slice(6)))) return line.slice(6);
			}
		}
	} catch (err) {
		if (controller.signal.aborted)
			throw new Error('kein Ereignis innerhalb von 5 s', { cause: err });
		throw err;
	} finally {
		clearTimeout(timer);
		controller.abort();
	}
}

/** Sammelt alle Ereignisse einer SSE-Verbindung mit eigenem Cookie für `ms` Millisekunden. */
async function collectEvents(path, cookie, ms) {
	const controller = new AbortController();
	const events = [];
	const res = await fetch(BASE + path, { headers: { cookie }, signal: controller.signal });
	expect(res.status === 200, `Status ${res.status}`);
	const reader = res.body.getReader();
	const decoder = new TextDecoder();
	let buffer = '';
	await reader.read(); // `retry:` – Verbindung steht
	const done = (async () => {
		try {
			for (;;) {
				const { value, done: end } = await reader.read();
				if (end) break;
				buffer += decoder.decode(value);
			}
		} catch {
			// abgebrochen
		}
	})();
	return {
		async stop() {
			await new Promise((r) => setTimeout(r, ms));
			controller.abort();
			await done;
			for (const line of buffer.split('\n')) {
				if (line.startsWith('data: ')) events.push(JSON.parse(line.slice(6)));
			}
			return events;
		}
	};
}

/** UUID der ersten Fundstelle von `pattern` (z. B. Link auf eine Detailseite). */
function firstId(html, pattern) {
	return new RegExp(
		`${pattern}([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})`
	).exec(html)?.[1];
}

/** IDs der Testdaten für die Gruppe „Detailseiten“ (werden unterwegs gesammelt). */
const ids = {};

let exitCode = 0;
try {
	console.log(`Smoke-Test gegen ${BASE} (Datenbank ${tmp})`);
	await check('Start', 'Server startet, Migrationen laufen, /healthz meldet ok', async () => {
		await waitForServer();
		const res = await request('/healthz', { auth: false });
		const body = await res.json();
		expect(body.status === 'ok', `Antwort ${JSON.stringify(body)}`);
	});

	// --- Zugriffsschutz ohne Anmeldung ---
	await check('Zugriff', 'Geschützte Seite leitet auf /login um', async () => {
		const res = await request('/todos', { auth: false });
		const location = res.headers.get('location') ?? '';
		expect(res.status === 303 && location.startsWith('/login'), `${res.status} → ${location}`);
	});
	await check('Zugriff', 'Live-Ereignisse ohne Anmeldung: 401', async () => {
		const res = await request('/api/events', { auth: false });
		expect(res.status === 401, `Status ${res.status}`);
	});
	await check('Zugriff', 'Offline-Abgleich ohne Anmeldung: 401', async () => {
		const res = await request('/api/einkauf/sync', {
			method: 'POST',
			auth: false,
			headers: { 'content-type': 'application/json', origin: BASE },
			form: undefined
		});
		expect(res.status === 401, `Status ${res.status}`);
	});
	await check(
		'Zugriff',
		'Finanzen ohne Anmeldung: Umleitung auf /login, Schreiben 401',
		async () => {
			const res = await request('/finanzen', { auth: false });
			const location = res.headers.get('location') ?? '';
			expect(res.status === 303 && location.startsWith('/login'), `${res.status} → ${location}`);
			const post = await request('/finanzen', { auth: false, form: { x: '1' } });
			expect(post.status === 401, `POST: Status ${post.status}`);
			const data = await request('/finanzen/__data.json', { auth: false });
			expect(data.status === 401, `__data.json: Status ${data.status}`);
			const xlsx = await request('/api/finanzen/export', { auth: false });
			expect(xlsx.status === 401, `Export: Status ${xlsx.status}`);
		}
	);
	await check('Zugriff', 'Anhang ohne Anmeldung: 401', async () => {
		const res = await request('/api/anhaenge/00000000-0000-4000-8000-000000000000', {
			auth: false
		});
		expect(res.status === 401, `Status ${res.status}`);
	});
	await check('Zugriff', 'Push-Anmeldung ohne Anmeldung: 401', async () => {
		for (const method of ['POST', 'DELETE']) {
			const res = await request('/api/push', { method, auth: false, headers: { origin: BASE } });
			expect(res.status === 401, `${method}: Status ${res.status}`);
		}
	});
	await check('Zugriff', 'Schule ohne Anmeldung: Umleitung auf /login, Schreiben 401', async () => {
		const res = await request('/schule', { auth: false });
		const location = res.headers.get('location') ?? '';
		expect(res.status === 303 && location.startsWith('/login'), `${res.status} → ${location}`);
		const post = await request('/schule/neu', { auth: false, form: { person: 'x' } });
		expect(post.status === 401, `POST: Status ${post.status}`);
		const change = await request('/schule/aenderung/neu', { auth: false, form: { person: 'x' } });
		expect(change.status === 401, `Änderung: Status ${change.status}`);
		const del = await request('/schule?/deleteChange', { auth: false, form: { id: 'x' } });
		expect(del.status === 401, `Löschen: Status ${del.status}`);
	});
	await check('Zugriff', 'Sparen ohne Anmeldung: Umleitung auf /login, Schreiben 401', async () => {
		const res = await request('/sparen', { auth: false });
		const location = res.headers.get('location') ?? '';
		expect(res.status === 303 && location.startsWith('/login'), `${res.status} → ${location}`);
		for (const path of ['/sparen?/deleteEntry', '/sparen/buchung', '/sparen/sparplan?/save']) {
			const post = await request(path, { auth: false, form: { x: '1' } });
			expect(post.status === 401, `${path}: Status ${post.status}`);
		}
	});
	await check('Zugriff', 'Form Action ohne Anmeldung: 401', async () => {
		const res = await request('/todos?/createList', { auth: false, form: { name: 'x' } });
		expect(res.status === 401, `Status ${res.status}`);
	});

	// --- Ersteinrichtung und Anmeldung ---
	await check('Anmeldung', 'Ersteinrichtung ist erreichbar', async () => {
		const res = await request('/einrichtung');
		expect(res.status === 200, `Status ${res.status}`);
	});
	await check(
		'Anmeldung',
		'Erste Person anlegen meldet an (Cookie httpOnly, sameSite=lax)',
		async () => {
			const res = await request('/einrichtung', {
				form: { name: 'Smoke', kuerzel: 'SM', farbe: '#0d9488', pin: '1234', pinRepeat: '1234' }
			});
			expect(res.status === 303, `Status ${res.status}`);
			expect(jar.has('session'), 'kein Sitzungs-Cookie');
			const cookie = res.headers.getSetCookie().find((c) => c.startsWith('session=')) ?? '';
			expect(/httponly/i.test(cookie) && /samesite=lax/i.test(cookie), `Cookie: ${cookie}`);
		}
	);
	await check('Anmeldung', 'Ersteinrichtung danach gesperrt', async () => {
		const res = await request('/einrichtung');
		expect(res.status === 303, `Status ${res.status}`);
	});

	// --- Finanzen: Freigabe mit PIN (Issue #114, E-3, T-207) ---
	await check('Finanzen', 'Eltern ohne Freigabe: Umleitung auf /finanzen/freigabe', async () => {
		const res = await request('/finanzen/plan');
		const location = res.headers.get('location') ?? '';
		expect(
			res.status === 303 && location === '/finanzen/freigabe?redirectTo=%2Ffinanzen%2Fplan',
			`${res.status} → ${location}`
		);
		const post = await request('/finanzen/konten/neu?/save', { form: { name: 'X', kind: 'giro' } });
		expect(post.status === 403, `POST ohne Freigabe: Status ${post.status}`);
		const xlsx = await request('/api/finanzen/export');
		expect(xlsx.status === 303, `Export ohne Freigabe: Status ${xlsx.status}`);
	});
	await check('Finanzen', 'Freigabe: falsche PIN abgelehnt, richtige gibt frei', async () => {
		const wrong = await request('/finanzen/freigabe?/unlock', {
			form: { pin: '9999', redirectTo: '/' }
		});
		expect(wrong.status === 400, `falsche PIN: Status ${wrong.status}`);
		const ok = await request('/finanzen/freigabe?/unlock', {
			form: { pin: '1234', redirectTo: 'https://evil.example/' }
		});
		const location = ok.headers.get('location') ?? '';
		expect(ok.status === 303 && location === '/finanzen', `${ok.status} → ${location}`);
		const page = await request('/finanzen/plan');
		expect(page.status === 200, `danach: Status ${page.status}`);
	});

	// --- Alle Seiten rendern ---
	for (const page of appPages()) {
		await check('Seiten', page, async () => {
			const res = await request(page);
			const location = res.headers.get('location') ?? '';
			if (res.status >= 300 && res.status < 400) {
				expect(!location.startsWith('/login'), `Umleitung auf ${location}`);
				return `→ ${location}`;
			}
			expect(res.status === 200, `Status ${res.status}`);
			const html = await res.text();
			expect(html.includes('</html>'), 'kein vollständiges HTML');
			expect(
				(res.headers.get('cache-control') ?? '').includes('no-store'),
				'cache-control ohne no-store'
			);
		});
	}

	// --- Statusseite (Issue #125): liest den Stand vom Pi neben der Datenbank ---
	await check('Ablauf', 'Statusseite zeigt den Stand von scripts/status.sh', async () => {
		writeFileSync(
			join(tmp, 'host-status.json'),
			JSON.stringify({
				checkedAt: Math.floor(Date.now() / 1000),
				items: [{ level: 'warn', label: 'Backup', text: 'Smoke <b>kein</b> Lauf' }]
			})
		);
		const res = await request('/einstellungen/status');
		expect(res.status === 200, `Status ${res.status}`);
		const html = await res.text();
		expect(html.includes('Smoke &lt;b>kein&lt;/b> Lauf'), 'Punkt vom Pi fehlt oder nicht maskiert');
		expect(html.includes('Datenbank'), 'Punkt der App fehlt');
	});

	await check('Ablauf', '„Über die App“ zeigt Version und Commit', async () => {
		const { version } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
		const html = await (await request('/einstellungen/ueber')).text();
		expect(html.includes(`Version ${version} (abc1234)`), 'Version fehlt');
	});

	// --- Änderung und Live-Abgleich ---
	await check(
		'Ablauf',
		'Todo-Liste anlegen meldet „todos“ live und erscheint auf der Seite',
		async () => {
			const name = `Smoke-Liste ${Date.now()}`;
			await waitForEvent(
				'/api/events?topic=todos',
				(e) => e.topic === 'todos',
				async () => {
					const res = await request('/todos?/createList', {
						form: { name },
						headers: { accept: 'application/json', 'x-sveltekit-action': 'true' }
					});
					expect(res.status === 200, `Action: Status ${res.status}`);
				}
			);
			const html = await (await request('/todos')).text();
			expect(html.includes(name), 'Liste fehlt auf /todos');
		}
	);

	// --- Anhänge (Issue #67) ---
	const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0]);
	const upload = (path, bytes, name = 'foto.jpg') => {
		const fd = new FormData();
		fd.append('file', new Blob([bytes]), name);
		return request(path, { multipart: fd });
	};
	let todoPath = '';
	let attachmentId = '';
	await check('Anhänge', 'Foto an ein Todo hängen und ausliefern', async () => {
		const lists = await (await request('/todos')).text();
		const listId = firstId(lists, 'todos/');
		expect(listId, 'keine Todo-Liste');
		const add = await request(`/todos/${listId}?/add`, { form: { title: 'Elternbrief' } });
		expect(add.status === 200, `Todo anlegen: Status ${add.status}`);
		const itemId = firstId(await (await request(`/todos/${listId}`)).text(), `${listId}/`);
		expect(itemId, 'Todo fehlt in der Liste');
		todoPath = `/todos/${listId}/${itemId}`;
		const res = await upload(`${todoPath}?/attachUpload`, JPEG);
		expect(res.status === 200, `Upload: Status ${res.status}`);
		attachmentId = firstId(await (await request(todoPath)).text(), '/api/anhaenge/') ?? '';
		expect(attachmentId, 'Vorschaubild fehlt auf der Seite');
		const img = await request(`/api/anhaenge/${attachmentId}`);
		expect(img.status === 200, `Bild: Status ${img.status}`);
		const headers = {
			'content-type': 'image/jpeg',
			'x-content-type-options': 'nosniff',
			'cache-control': 'private, no-store'
		};
		for (const [name, value] of Object.entries(headers)) {
			expect(img.headers.get(name) === value, `${name}: ${img.headers.get(name)}`);
		}
		const csp = img.headers.get('content-security-policy') ?? '';
		expect(csp.includes('sandbox'), `CSP: ${csp}`);
		const bytes = new Uint8Array(await img.arrayBuffer());
		expect(bytes.length === JPEG.length && bytes[0] === 0xff, 'Bild verändert');
	});
	await check('Anhänge', 'Todo gleich mit Foto anlegen (Formular ohne JavaScript)', async () => {
		const listId = todoPath.split('/')[2];
		const fd = new FormData();
		fd.append('title', 'Rezept vom Arzt');
		fd.append('file', new Blob([JPEG]), 'rezept.jpg');
		const res = await request(`/todos/${listId}?/add`, {
			multipart: fd,
			headers: { accept: 'application/json', 'x-sveltekit-action': 'true' }
		});
		expect(res.status === 200, `Anlegen: Status ${res.status}`);
		const itemId = firstId(await res.text(), '"');
		expect(itemId, 'ID des neuen Todos fehlt in der Antwort');
		const page = await (await request(`/todos/${listId}/${itemId}`)).text();
		expect(firstId(page, '/api/anhaenge/'), 'Foto hängt nicht am neuen Todo');
	});
	await check('Anhänge', 'Untergeschobene Datei (HTML als .jpg) wird abgelehnt', async () => {
		const html = new TextEncoder().encode('<html><script>alert(1)</script></html>');
		const res = await upload(`${todoPath}?/attachUpload`, html, 'harmlos.jpg');
		expect(res.status === 400, `Status ${res.status}`);
		expect((await res.text()).includes('Nur Fotos'), 'Fehlermeldung fehlt');
	});
	await check('Anhänge', 'Datei über 5 MB: Meldung statt Abbruch (BODY_SIZE_LIMIT)', async () => {
		const big = new Uint8Array(5 * 1024 * 1024 + 10);
		big.set(JPEG);
		const res = await upload(`${todoPath}?/attachUpload`, big, 'IMG_2041.jpg');
		expect(res.status === 400, `Status ${res.status}`);
		expect((await res.text()).includes('größer als 5 MB'), 'Fehlermeldung fehlt');
	});
	await check('Anhänge', 'Unbekannte oder ungültige ID: 404', async () => {
		for (const id of ['00000000-0000-4000-8000-000000000000', 'abc', '..%2F..%2Fetc%2Fpasswd']) {
			const res = await request(`/api/anhaenge/${id}`);
			expect(res.status === 404, `${id}: Status ${res.status}`);
		}
	});
	await check('Anhänge', 'Löschen blendet aus, „Rückgängig“ holt zurück', async () => {
		const del = await request(`${todoPath}?/attachDelete`, { form: { attachmentId } });
		expect(del.status === 200, `Löschen: Status ${del.status}`);
		expect((await request(`/api/anhaenge/${attachmentId}`)).status === 404, 'noch auslieferbar');
		const undo = await request(`${todoPath}?/attachRestore`, { form: { attachmentId } });
		expect(undo.status === 200, `Rückgängig: Status ${undo.status}`);
		expect((await request(`/api/anhaenge/${attachmentId}`)).status === 200, 'nicht zurück');
	});

	// --- Sicherheit ---
	await check('Sicherheit', 'Form Action von fremder Herkunft: 403 (CSRF)', async () => {
		const res = await request('/todos?/createList', {
			form: { name: 'böse' },
			origin: 'https://evil.example'
		});
		expect(res.status === 403, `Status ${res.status}`);
	});
	// --- Push (Issue #234): An- und Abmelden des Geräts, ohne etwas zu verschicken ---
	const subscription = (endpoint) => ({
		endpoint,
		keys: {
			// Öffentlicher Beispielschlüssel aus RFC 8291.
			p256dh:
				'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
			auth: 'BTBZMqHH6r4Tts7J_aSIgg'
		}
	});
	await check('Push', 'Fremde Adressen und ungültige Daten: 400', async () => {
		for (const json of [{}, subscription('https://192.168.0.3/'), subscription('http://x')]) {
			const res = await request('/api/push', { json });
			expect(res.status === 400, `Status ${res.status}`);
		}
	});
	await check('Push', 'Gerät an- und abmelden, Einstellungen speichern', async () => {
		const on = await request('/api/push', {
			json: subscription('https://fcm.googleapis.com/fcm/send/smoke')
		});
		expect(on.status === 204, `Anmelden: Status ${on.status}`);
		// Die Schalter zeigt erst der Browser; der Schlüssel zum Wiederanmelden steht in den Daten.
		const data = await (await request('/konto/__data.json')).text();
		expect(data.includes('pushKey') && data.includes('publicKey'), 'Schlüssel fehlt');
		expect(!/"d":|fcm\.googleapis/.test(data), 'privater Schlüssel oder Adresse im Browser');
		const off = await request('/api/push', { method: 'DELETE', headers: { origin: BASE } });
		expect(off.status === 204, `Abmelden: Status ${off.status}`);
		const test = await request('/konto?/testPush', { form: {} });
		expect((await test.text()).includes('nicht angemeldet'), 'Gerät noch angemeldet');
		const save = await request('/konto?/savePush', { form: { todoDue: 'on', remindAt: '18:15' } });
		const html = await save.text();
		expect(save.status === 200 && html.includes('value="18:15"'), `Speichern: ${save.status}`);
		expect(html.includes('name="statusWarnings"'), 'Admin: Betriebswarnungen fehlen');
		const bad = await request('/konto?/savePush', { form: { remindAt: 'x' } });
		expect(bad.status === 400, `ungültige Uhrzeit: Status ${bad.status}`);
	});
	let personId = '';
	let oldSession = '';
	await check('Anmeldung', 'Abmelden beendet die Sitzung auch auf dem Server', async () => {
		oldSession = jar.get('session') ?? '';
		const res = await request('/logout', { form: {} });
		expect(res.status === 303, `Status ${res.status}`);
		expect(!jar.has('session'), 'Cookie nicht gelöscht');
		const reused = await request('/todos', {
			auth: false,
			headers: { cookie: `session=${oldSession}` }
		});
		expect(reused.status === 303, `altes Token noch gültig (Status ${reused.status})`);
	});
	await check('Anmeldung', 'Falsche PIN wird abgelehnt', async () => {
		const html = await (await request('/login')).text();
		personId = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/.exec(html)?.[0] ?? '';
		expect(personId, 'keine Person auf der Login-Seite');
		const res = await request('/login', { form: { personId, pin: '9999' } });
		expect(res.status === 400, `Status ${res.status}`);
		expect(!jar.has('session'), 'trotzdem angemeldet');
	});
	await check('Anmeldung', 'Richtige PIN meldet an und leitet sicher weiter', async () => {
		const res = await request('/login?redirectTo=https://evil.example/', {
			form: { personId, pin: '1234' }
		});
		const location = res.headers.get('location') ?? '';
		expect(res.status === 303 && jar.has('session'), `Status ${res.status}`);
		expect(location.startsWith('/') && !location.startsWith('//'), `Weiterleitung auf ${location}`);
	});

	// --- Sicherheits-Header und Rechte (docs/sicherheit.md) ---
	await check('Sicherheit', 'Seiten senden CSP und Sicherheits-Header', async () => {
		const res = await request('/todos');
		const csp = res.headers.get('content-security-policy') ?? '';
		expect(csp.includes("frame-ancestors 'none'"), `CSP ohne frame-ancestors: ${csp}`);
		expect(/script-src 'self' 'nonce-/.test(csp), `script-src ohne Nonce: ${csp}`);
		expect(!/script-src[^;]*unsafe-inline/.test(csp), 'script-src erlaubt unsafe-inline');
		const expected = {
			'x-content-type-options': 'nosniff',
			'x-frame-options': 'DENY',
			'referrer-policy': 'same-origin'
		};
		for (const [name, value] of Object.entries(expected)) {
			expect(res.headers.get(name) === value, `${name}: ${res.headers.get(name)}`);
		}
	});
	// Wertung (TM-06, #98): ein vom Admin erledigtes Todo, das das Kind nicht wieder öffnen darf.
	let doneTodoPath = '';
	await check('Wertung', 'Admin hakt ein Todo ab', async () => {
		const listId = todoPath.split('/')[2];
		expect(listId, 'keine Todo-Liste');
		const add = await request(`/todos/${listId}?/add`, {
			form: { title: 'Altpapier' },
			headers: { accept: 'application/json', 'x-sveltekit-action': 'true' }
		});
		const itemId = firstId(await add.text(), '"');
		expect(itemId, 'ID des neuen Todos fehlt in der Antwort');
		doneTodoPath = `/todos/${listId}/${itemId}`;
		const res = await request(`${doneTodoPath}?/toggle`, { form: { id: itemId, done: '1' } });
		expect(res.status === 200, `Abhaken: Status ${res.status}`);
		expect((await (await request(doneTodoPath)).text()).includes('Erledigt'), 'nicht erledigt');
	});
	let childId = '';
	const childForm = {
		name: 'Kind',
		kuerzel: 'KI',
		farbe: '#2563eb',
		pin: '5678',
		pinRepeat: '5678'
	};
	await check(
		'Sicherheit',
		'Person anlegen ohne oder mit falscher eigener PIN → 400 (TM-03)',
		async () => {
			const missing = await request('/einstellungen/personen/neu', { form: childForm });
			expect(missing.status === 400, `ohne PIN: Status ${missing.status}`);
			const wrong = await request('/einstellungen/personen/neu', {
				form: { ...childForm, adminPin: '9999' }
			});
			expect(wrong.status === 400, `falsche PIN: Status ${wrong.status}`);
			const persons = (await (await request('/einstellungen/personen')).text()).match(
				/einstellungen\/personen\/[0-9a-f]{8}-/g
			);
			expect(persons?.length === 1, `Personen: ${persons?.length}`);
		}
	);
	await check(
		'Sicherheit',
		'Eigene PIN lässt sich nicht in der Personenverwaltung zurücksetzen',
		async () => {
			const own = await request(`/einstellungen/personen/${personId}?/resetPin`, {
				form: { pin: '4321', pinRepeat: '4321', adminPin: '1234' }
			});
			expect(own.status === 400, `Status ${own.status}`);
		}
	);
	await check('Sicherheit', 'Admin legt eine Person ohne Admin-Rechte an', async () => {
		const res = await request('/einstellungen/personen/neu', {
			form: { ...childForm, adminPin: '1234' }
		});
		expect(res.status === 303, `Status ${res.status}`);
		await request('/logout', { form: {} });
		const html = await (await request('/login')).text();
		const ids = html.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g) ?? [];
		childId = ids.find((id) => id !== personId) ?? '';
		expect(childId, 'neue Person fehlt auf der Login-Seite');
		const login = await request('/login', { form: { personId: childId, pin: '5678' } });
		expect(login.status === 303 && jar.has('session'), `Login: Status ${login.status}`);
	});
	await check('Wertung', 'Kind öffnet ein fremdes erledigtes Todo nicht wieder → 403', async () => {
		const itemId = doneTodoPath.split('/')[3];
		expect(itemId, 'kein erledigtes Todo');
		const res = await request(`${doneTodoPath}?/toggle`, { form: { id: itemId, done: '0' } });
		const html = await res.text();
		expect(res.status === 403, `Status ${res.status}`);
		expect(html.includes('Wieder öffnen können nur diese Person und Eltern'), 'Meldung fehlt');
		const page = await (await request(doneTodoPath)).text();
		expect(page.includes('wieder öffnen können nur'), 'Knopf nicht gesperrt');
	});
	await check('Sicherheit', 'Ohne Admin-Rechte: eigenes Konto erreichbar', async () => {
		const res = await request('/konto');
		expect(res.status === 200, `Status ${res.status}`);
		const html = await (await request('/')).text();
		expect(!menuLinks(html, 'einstellungen'), 'Menüpunkt Einstellungen sichtbar');
	});
	for (const [method, path] of [
		['GET', '/einstellungen'],
		['GET', '/einstellungen/personen'],
		['GET', '/einstellungen/personen/neu'],
		['POST', '/einstellungen/personen/neu'],
		['GET', '/einstellungen/geraete'],
		['POST', '/einstellungen/geraete?/setup'],
		['POST', '/einstellungen/geraete?/signOutAll'],
		['POST', `/einstellungen/personen/${personId}?/rights`],
		['POST', `/einstellungen/personen/${personId}?/resetPin`],
		['POST', `/einstellungen/personen/${personId}?/delete`],
		['GET', '/einstellungen/kalender'],
		['POST', '/einstellungen/kalender?/save'],
		['POST', '/einstellungen/kalender?/remove'],
		['GET', '/einstellungen/anhaenge'],
		['POST', '/einstellungen/anhaenge?/save'],
		['GET', '/einstellungen/status'],
		['GET', '/einstellungen/ueber']
	]) {
		await check('Sicherheit', `Ohne Admin-Rechte: ${method} ${path} → 403`, async () => {
			expect(childId, 'keine Person ohne Admin-Rechte');
			const res =
				method === 'POST'
					? await request(path, {
							form: {
								name: 'x',
								kuerzel: 'XX',
								farbe: '#000000',
								pin: '1111',
								pinRepeat: '1111',
								adminPin: '5678'
							}
						})
					: await request(path);
			expect(res.status === 403, `Status ${res.status}`);
		});
	}

	await check('Sicherheit', 'Ohne Admin-Rechte: Statusdaten bleiben verborgen', async () => {
		expect(childId, 'keine Person ohne Admin-Rechte');
		const body = await (await request('/einstellungen/status/__data.json')).text();
		expect(!body.includes('Datenbank') && !body.includes('Smoke'), 'Statusdaten im Abruf');
		expect(body.includes('nur für Admins'), 'keine Abweisung');
	});

	// --- Familiengerät: persönliche Anmeldung läuft kurz ab (Issue #94) ---
	/** Restlaufzeit des Sitzungs-Cookies aus einer Antwort (ms). */
	const sessionCookieLeft = (res) => {
		const cookie = res.headers.getSetCookie().find((c) => c.startsWith('session=')) ?? '';
		return Date.parse(/expires=([^;]+)/i.exec(cookie)?.[1] ?? '') - Date.now();
	};
	const HOUR = 60 * 60 * 1000;
	const NOTICE = 'Am Familiengerät persönlich angemeldet';
	await check('Familiengerät', 'Admin richtet diesen Browser als Familiengerät ein', async () => {
		await request('/logout', { form: {} });
		const login = await request('/login', { form: { personId, pin: '1234' } });
		expect(login.status === 303 && jar.has('session'), `Login: Status ${login.status}`);
		const noPin = await request('/einstellungen/geraete?/setup', { form: { name: 'Küche' } });
		expect(noPin.status === 400 && !jar.has('device'), `ohne PIN: Status ${noPin.status}`);
		const res = await request('/einstellungen/geraete?/setup', {
			form: { name: 'Küche', adminPin: '1234' }
		});
		expect(res.status === 303, `Status ${res.status}`);
		expect(jar.has('device') && !jar.has('session'), 'Cookies nach der Einrichtung falsch');
	});
	await check('Familiengerät', 'Normale Sitzung mit Geräte-Cookie wird kurz', async () => {
		// Wie eine Sitzung von vor dem Update, die am Gerät weiterläuft.
		const deviceCookie = jar.get('device');
		jar.delete('device');
		const login = await request('/login', { form: { personId, pin: '1234' } });
		expect(sessionCookieLeft(login) > 24 * HOUR, 'Login ohne Gerät ist nicht normal lang');
		jar.set('device', deviceCookie);
		const res = await request('/');
		const left = sessionCookieLeft(res);
		expect(left > 0 && left <= HOUR + 5000, `Cookie läuft ab in ${left} ms`);
		expect((await res.text()).includes(NOTICE), 'Hinweis in der Kopfzeile fehlt');
		await request('/logout', { form: {} });
		expect(jar.has('device') && !jar.has('session'), 'Cookies nach dem Abmelden falsch');
	});
	await check(
		'Familiengerät',
		'Persönliche Anmeldung am Gerät gilt höchstens 1 Stunde',
		async () => {
			const res = await request('/login', { form: { personId, pin: '1234' } });
			expect(res.status === 303 && jar.has('session'), `Status ${res.status}`);
			const left = sessionCookieLeft(res);
			expect(left > 0 && left <= HOUR + 5000, `Cookie läuft ab in ${left} ms`);
			const html = await (await request('/')).text();
			expect(html.includes(NOTICE), 'Hinweis in der Kopfzeile fehlt');
			const touch = await request('/api/sitzung', { method: 'POST', headers: { origin: BASE } });
			expect(touch.status === 204, `Touch: Status ${touch.status}`);
			const push = await request('/api/push', {
				json: subscription('https://fcm.googleapis.com/fcm/send/geraet')
			});
			expect(push.status === 403, `Push am Familiengerät: Status ${push.status}`);
		}
	);
	await check(
		'Familiengerät',
		'Persönlich am Gerät angemeldeter Elternteil: keine Finanzen (403, kein Menüpunkt)',
		async () => {
			// Die erste Person ist Admin und Eltern; die Sitzung ist an das Gerät gebunden.
			const res = await request('/finanzen');
			expect(res.status === 403, `Status ${res.status}`);
			const data = await request('/finanzen/__data.json');
			expect(data.status === 403, `__data.json: Status ${data.status}`);
			const html = await (await request('/')).text();
			expect(!menuLinks(html, 'finanzen'), 'Menüpunkt Finanzen sichtbar');
			expect(menuLinks(html, 'einstellungen'), 'Menüpunkt Einstellungen fehlt');
		}
	);
	await check('Familiengerät', 'Anhänge: ansehen und hochladen ohne „Wer bist du?“', async () => {
		await request('/logout', { form: {} });
		expect(jar.has('device') && !jar.has('session'), 'nicht im Kioskmodus');
		const img = await request(`/api/anhaenge/${attachmentId}`);
		expect(img.status === 200, `Bild: Status ${img.status}`);
		const res = await upload(`${todoPath}?/attachUpload`, JPEG);
		expect(res.status === 200, `Upload: Status ${res.status}`);
		// Zurück zur persönlichen Anmeldung am Gerät für die folgenden Prüfungen.
		const login = await request('/login', { form: { personId, pin: '1234' } });
		expect(login.status === 303 && jar.has('session'), `Login: Status ${login.status}`);
	});
	await check('Familiengerät', 'Abmelden führt zurück in den Kioskmodus', async () => {
		const res = await request('/logout', { form: {} });
		expect(res.headers.get('location') === '/', `Weiterleitung auf ${res.headers.get('location')}`);
		expect(jar.has('device') && !jar.has('session'), 'Gerät nicht mehr eingerichtet');
		const html = await (await request('/')).text();
		expect(html.includes('Persönlich anmelden'), 'kein Kioskmodus');
	});
	await check('Familiengerät', 'Abmelden ohne Sitzung entfernt das Gerät nicht', async () => {
		// „Abmelden“ aus dem Hinweis, nachdem die Sitzung schon abgelaufen ist.
		const res = await request('/logout', { form: {} });
		expect(res.headers.get('location') === '/', `Weiterleitung auf ${res.headers.get('location')}`);
		const html = await (await request('/')).text();
		expect(jar.has('device') && html.includes('Persönlich anmelden'), 'Gerät wurde abgemeldet');
	});
	// --- Gerät abmelden nur mit Admin-PIN (TM-11, #103) ---
	const deviceStays = async (what) => {
		const html = await (await request('/')).text();
		expect(jar.has('device') && html.includes('Persönlich anmelden'), `${what}: Gerät entfernt`);
	};
	await check('Familiengerät', 'Abmelden mit scope=device entfernt das Gerät nicht', async () => {
		// Früher löschte /logout mit scope=device das Gerät ohne jede Prüfung.
		const res = await request('/logout', { form: { scope: 'device' } });
		expect(res.headers.get('location') === '/', `Weiterleitung auf ${res.headers.get('location')}`);
		await deviceStays('scope=device');
	});
	await check('Familiengerät', 'Gerät abmelden zeigt nur Admins zur Auswahl', async () => {
		const res = await request('/geraet/abmelden');
		expect(res.status === 200, `Status ${res.status}`);
		const html = await res.text();
		expect(html.includes(personId) && !html.includes(childId), 'Auswahl falsch');
	});
	await check('Familiengerät', 'Gerät abmelden ohne gültige Admin-PIN wird abgelehnt', async () => {
		const missing = await request('/geraet/abmelden', { form: { personId } });
		expect(missing.status === 400, `ohne PIN: Status ${missing.status}`);
		const child = await request('/geraet/abmelden', { form: { personId: childId, pin: '5678' } });
		expect(child.status === 400, `Kind-PIN: Status ${child.status}`);
		const wrong = await request('/geraet/abmelden', { form: { personId, pin: '0000' } });
		expect(wrong.status === 400, `falsche PIN: Status ${wrong.status}`);
		expect((await wrong.text()).includes('Falsche PIN'), 'keine Meldung');
		await deviceStays('ohne gültige PIN');
	});
	await check('Familiengerät', 'Gerät abmelden mit Admin-PIN entfernt das Gerät', async () => {
		const res = await request('/geraet/abmelden', { form: { personId, pin: '1234' } });
		const location = res.headers.get('location');
		expect(res.status === 303 && location === '/login', `Status ${res.status} → ${location}`);
		expect(res.headers.get('clear-site-data') === '"storage"', 'Clear-Site-Data fehlt');
		expect(!jar.has('device'), 'Geräte-Cookie noch da');
		// Ohne Gerät: Abmelden-Seite leitet weiter, die Action lehnt ab.
		const page = await request('/geraet/abmelden');
		expect(page.status === 303, `Seite ohne Gerät: Status ${page.status}`);
		const post = await request('/geraet/abmelden', { form: { personId, pin: '1234' } });
		expect(post.status === 403, `Action ohne Gerät: Status ${post.status}`);
	});

	// --- Finanzen nur für Eltern (Issue #114, US-2) ---
	// Die zweite Person (ohne Admin-Rechte) ist Kind: neue Personen sind Kind.
	await check('Finanzen', 'Kind meldet sich an', async () => {
		const login = await request('/login', { form: { personId: childId, pin: '5678' } });
		expect(login.status === 303 && jar.has('session'), `Login: Status ${login.status}`);
	});
	await check('Push', 'Kind: Benachrichtigungen ohne Betriebswarnungen', async () => {
		const html = await (await request('/konto')).text();
		expect(html.includes('name="todoDue"'), 'Benachrichtigungen fehlen');
		expect(!html.includes('statusWarnings"'), 'Betriebswarnungen sichtbar');
	});
	await check('Finanzen', 'Kind: kein Menüpunkt Finanzen', async () => {
		const html = await (await request('/')).text();
		expect(!menuLinks(html, 'finanzen'), 'Menüpunkt Finanzen sichtbar');
	});
	await check('Finanzen', 'Kind: GET /finanzen → 403 „Nur für Eltern“ ohne Inhalt', async () => {
		const res = await request('/finanzen');
		const html = await res.text();
		expect(res.status === 403, `Status ${res.status}`);
		expect(html.includes('Nur für Eltern'), 'Hinweis „Nur für Eltern“ fehlt');
		expect(!html.includes('Noch keine Finanzen'), 'Inhalt der Finanzseite sichtbar');
	});
	for (const [method, path] of [
		['GET', '/finanzen/__data.json'],
		['GET', '/finanzen/plan'],
		['GET', '/finanzen/freigabe'],
		['GET', '/finanzen/plan/__data.json'],
		['GET', '/api/finanzen/export'],
		['POST', '/finanzen'],
		['POST', '/finanzen?/irgendwas'],
		['POST', '/finanzen/freigabe'],
		['POST', '/finanzen/plan?/deleteItem'],
		['POST', '/finanzen/plan?/extendItem'],
		['POST', '/finanzen/plan?/skipItem'],
		['POST', '/finanzen/plan?/reorderItem'],
		['GET', '/finanzen/plan/steuer'],
		['GET', '/finanzen/plan/steuer/__data.json'],
		['POST', '/finanzen/plan/steuer/auswahl'],
		['POST', '/finanzen/konten/neu?/save'],
		['POST', '/finanzen/konten/staende'],
		['GET', '/finanzen/konten/staende/__data.json'],
		['GET', '/finanzen/kredite'],
		['GET', '/finanzen/kredite/__data.json'],
		['POST', '/finanzen/kredite/neu?/save'],
		['GET', '/finanzen/foerdermodelle'],
		['GET', '/finanzen/foerdermodelle/__data.json'],
		['POST', '/finanzen/foerdermodelle?/template'],
		['GET', '/finanzen/rente'],
		['GET', '/finanzen/rente/__data.json'],
		['POST', '/finanzen/rente/einstellungen'],
		['POST', '/finanzen/rente/bedarf?/saveExtra'],
		['GET', '/finanzen/rente/abzuege/__data.json'],
		['GET', '/finanzen/rente/frueher/__data.json'],
		['POST', '/finanzen/rente/regelwerte?/reform'],
		['POST', '/finanzen/rente/regelwerte/2027'],
		['POST', '/finanzen/rente/einnahmen/neu?/save'],
		['POST', '/api/finanzen/aktiv']
	]) {
		await check('Finanzen', `Kind: ${method} ${path} → 403`, async () => {
			const res =
				method === 'POST' ? await request(path, { form: { x: '1' } }) : await request(path);
			expect(res.status === 403, `Status ${res.status}`);
		});
	}
	// --- Kindersparplan (Issue #157): Kinder lesen, ändern nur Eltern ---
	await check('Sparen', 'Kind: Menüpunkt und Seite /sparen, ohne Knöpfe zum Ändern', async () => {
		const home = await (await request('/')).text();
		expect(menuLinks(home, 'sparen'), 'Menüpunkt Sparen fehlt');
		const res = await request('/sparen');
		expect(res.status === 200, `Status ${res.status}`);
		const html = await res.text();
		expect(html.includes('Sparkonten legen die Eltern an.'), 'Leerer Zustand für Kinder fehlt');
	});
	for (const [method, path] of [
		['GET', '/sparen/buchung'],
		['GET', '/sparen/sparplan'],
		['POST', '/sparen/buchung?kind=[kind]'],
		['POST', '/sparen/sparplan?kind=[kind]&/save'],
		['POST', '/sparen/sparplan?kind=[kind]&/deleteAccount'],
		['POST', '/sparen?/deleteEntry'],
		['POST', '/sparen?/restoreEntry']
	]) {
		await check('Sparen', `Kind: ${method} ${path} → 403`, async () => {
			const target = path.replace('[kind]', childId);
			const res =
				method === 'POST'
					? await request(target, {
							form: { kind: 'deposit', date: '2026-01-01', amount: '5', fromMonth: '2026-01' }
						})
					: await request(target);
			expect(res.status === 403, `Status ${res.status}`);
		});
	}
	await check('Sparen', 'Kind: __data.json des Sparplans enthält nur die Abweisung', async () => {
		// SvelteKit meldet Fehler im `load` innerhalb von __data.json (Status 200).
		const body = await (await request(`/sparen/sparplan/__data.json?kind=${childId}`)).text();
		expect(body.includes('Nur für Eltern'), 'keine Abweisung');
		expect(!body.includes('hasAccount') && !body.includes('rules'), `Daten im Abruf: ${body}`);
	});
	await check('Finanzen', 'Kind kann sich nicht selbst zu Eltern machen → 403', async () => {
		const res = await request(`/einstellungen/personen/${childId}?/update`, {
			form: { name: 'Kind', kuerzel: 'KI', farbe: '#2563eb', rights: '1', role: 'parent' }
		});
		expect(res.status === 403, `Status ${res.status}`);
	});
	await check('Finanzen', 'Kind: __data.json → 403 als JSON „Nur für Eltern“', async () => {
		const res = await request('/finanzen/__data.json');
		const body = await res.json();
		expect(
			res.status === 403 && body.message === 'Nur für Eltern',
			`${res.status} ${JSON.stringify(body)}`
		);
		expect(res.headers.get('x-frame-options') === 'DENY', 'ohne Sicherheits-Header');
	});
	await check(
		'Oberfläche',
		'Seitenleiste: eingeklappt je Gerät (Cookie), sonst breit',
		async () => {
			const wide = await (await request('/')).text();
			expect(wide.includes('aria-label="Menü einklappen"'), 'ohne Cookie nicht ausgeklappt');
			jar.set('fp_seitenleiste', 'schmal');
			const narrow = await (await request('/')).text();
			jar.delete('fp_seitenleiste');
			expect(narrow.includes('aria-label="Menü ausklappen"'), 'mit Cookie nicht eingeklappt');
			expect(menuLinks(narrow, 'kalender'), 'Menüpunkt Kalender fehlt');
		}
	);
	// Sitzung des Kindes für später aufheben (nicht abmelden): Rollenwechsel muss sofort wirken.
	const childSession = jar.get('session') ?? '';
	jar.delete('session');
	await check('Finanzen', 'Eltern (erste Person, Admin) sehen Menüpunkt und Seite', async () => {
		const login = await request('/login', { form: { personId, pin: '1234' } });
		expect(login.status === 303 && jar.has('session'), `Login: Status ${login.status}`);
		const html = await (await request('/')).text();
		expect(menuLinks(html, 'finanzen'), 'Menüpunkt Finanzen fehlt');
		const locked = await request('/finanzen');
		expect(locked.status === 303, `ohne Freigabe: Status ${locked.status}`);
		await request('/finanzen/freigabe?/unlock', { form: { pin: '1234', redirectTo: '/finanzen' } });
		const res = await request('/finanzen');
		expect(res.status === 200, `Status ${res.status}`);
		expect((res.headers.get('cache-control') ?? '').includes('no-store'), 'ohne no-store');
	});
	await check('Wertung', 'Eltern öffnen ein fremdes erledigtes Todo wieder', async () => {
		const itemId = doneTodoPath.split('/')[3];
		expect(itemId, 'kein erledigtes Todo');
		const res = await request(`${doneTodoPath}?/toggle`, { form: { id: itemId, done: '0' } });
		expect(res.status === 200, `Status ${res.status}`);
		const page = await (await request(doneTodoPath)).text();
		expect(page.includes('Antippen zum Abhaken'), 'Todo noch erledigt');
	});
	await check(
		'Finanzen',
		'Live: Eltern bekommen „finance“, die Verbindung des Kindes nicht (T-205)',
		async () => {
			const child = await collectEvents('/api/events', `session=${childSession}`, 1500);
			await waitForEvent(
				'/api/events?topic=finance',
				(e) => e.topic === 'finance',
				async () => {
					const res = await request('/finanzen/konten/neu?/save', {
						form: {
							name: 'Hauptgiro',
							kind: 'giro',
							isMain: 'on',
							liquidity: 'on',
							cycleStartDay: '28',
							startBalance: '1.200,00',
							buffer: '1.000'
						}
					});
					expect(res.status === 303, `Konto anlegen: Status ${res.status}`);
				}
			);
			const events = await child.stop();
			expect(!events.some((e) => e.topic === 'finance'), 'Kind bekam ein Finanz-Ereignis');
			const only = await collectEvents('/api/events?topic=finance', `session=${childSession}`, 1);
			expect((await only.stop()).length === 0, 'Kind mit ?topic=finance bekam etwas');
		}
	);
	await check(
		'Finanzen',
		'Version und Posten anlegen, Plan zeigt sie in allen Ansichten',
		async () => {
			const version = await request('/finanzen/plan/versionen/neu', {
				form: { name: '2026', validFrom: '2026-01', copyFrom: '' }
			});
			const location = version.headers.get('location') ?? '';
			expect(version.status === 303, `Version: Status ${version.status}`);
			const versionId = /version=([0-9a-f-]{36})/.exec(location)?.[1];
			const konten = await (await request('/finanzen/konten')).text();
			const accountId = firstId(konten, '/finanzen/konten/');
			const kategorie = await (
				await request(`/finanzen/plan/posten/neu?version=${versionId}`)
			).text();
			const categoryId = /<option value="([0-9a-f-]{36})"[^>]*>Einnahmen</.exec(kategorie)?.[1];
			expect(versionId && accountId && categoryId, 'IDs fehlen');
			// Gültigkeit folgt der Version (#221); das Ende hängt vom heutigen Tag ab.
			const fromYear = /<input[^>]*name="validFrom[^"]*"[^>]*>/.exec(kategorie)?.[0] ?? '';
			expect(fromYear.includes('value="2026"'), '„Gültig ab“ ist nicht vorbelegt');
			const item = await request(`/finanzen/plan/posten/neu?version=${versionId}&/create`, {
				form: {
					kind: 'income',
					name: 'Gehalt Smoke',
					categoryId,
					amount: '3.420,00',
					basis: 'month',
					account: accountId,
					bookingDay: '28',
					provider: 'Arbeitgeber Smoke',
					contractNumber: 'PN-4711'
				}
			});
			expect(item.status === 303, `Posten: Status ${item.status}`);
			for (const ansicht of ['liste', 'tabelle', 'verlauf', 'geldfluss']) {
				const res = await request(`/finanzen/plan?version=${versionId}&ansicht=${ansicht}&auf`);
				const html = await res.text();
				expect(res.status === 200, `${ansicht}: Status ${res.status}`);
				expect(html.includes('3.420,00'), `${ansicht}: Betrag fehlt`);
				if (ansicht === 'liste' || ansicht === 'tabelle') {
					expect(html.includes('title="Einnahme"'), `${ansicht}: Art des Postens fehlt`);
				}
			}
			const flow = await (
				await request(`/finanzen/plan?version=${versionId}&ansicht=geldfluss&konto=${accountId}`)
			).text();
			expect(flow.includes('>Gehalt Smoke<'), 'Geldfluss eines Kontos: Posten fehlt');
			// Adressen von vor #184 führen zur Liste, die Version bleibt.
			const old = await request(`/finanzen/plan?version=${versionId}&ansicht=konten`);
			const target = old.headers.get('location');
			expect(
				old.status === 303 && target === `/finanzen/plan?version=${versionId}#konten`,
				`Alte Ansicht: ${old.status} ${target}`
			);
			const found = async (query) =>
				// Als Text im Markup: In den Daten der Seite steht der Posten immer.
				(await (await request(`/finanzen/plan?version=${versionId}&${query}`)).text()).includes(
					'>Gehalt Smoke<'
				);
			expect(await found(`konto=${accountId}`), 'Kontofilter: Posten fehlt');
			expect(await found('suche=smoke'), 'Suche: Posten fehlt');
			expect(!(await found('suche=gibtsnicht')), 'Suche filtert nicht');
			const plan = await (await request(`/finanzen/plan?version=${versionId}`)).text();
			const itemId = firstId(plan, '/finanzen/plan/posten/');
			Object.assign(ids, { version: versionId, planItem: itemId, account: accountId });
			for (const page of [
				`/finanzen/plan/posten/${itemId}`,
				`/finanzen/plan/posten/neu?nachfolger=${itemId}`,
				`/finanzen/plan/versionen/${versionId}`,
				`/finanzen/konten/${accountId}/bearbeiten`
			]) {
				const res = await request(page);
				expect(res.status === 200, `${page}: Status ${res.status}`);
			}
			const form = await (await request(`/finanzen/plan/posten/${itemId}`)).text();
			expect(form.includes('PN-4711'), 'Vertragsnummer fehlt im Formular');
			const unknown = await request(`/finanzen/plan/posten/neu?nachfolger=${crypto.randomUUID()}`);
			expect(unknown.status === 404, `Nachfolger ohne Vorgänger: Status ${unknown.status}`);
		}
	);
	await check(
		'Finanzen',
		'Einkommensteuer: Posten markieren, Übersicht und Schild in der Liste (#219)',
		async () => {
			const tax = `/finanzen/plan/steuer?version=${ids.version}&jahr=2026`;
			const empty = await (await request(tax)).text();
			expect(empty.includes('Keine Posten für die Einkommensteuer 2026'), 'Leere Übersicht fehlt');
			const save = await request(`/finanzen/plan/steuer/auswahl?version=${ids.version}&jahr=2026`, {
				form: { item: ids.planItem }
			});
			expect(save.status === 303, `Speichern: Status ${save.status}`);
			const html = await (await request(tax)).text();
			expect(html.includes('PN-4711'), 'Übersicht: Vertragsnummer fehlt');
			expect(/× 3\.420,00/.test(html), 'Übersicht: Rechenweg fehlt');
			const plan = await (await request(`/finanzen/plan?version=${ids.version}`)).text();
			expect(plan.includes('title="Relevant für die Einkommensteuer"'), 'Schild „Steuer“ fehlt');
			const unknown = await request(`/finanzen/plan/steuer?version=${crypto.randomUUID()}`);
			expect(unknown.status === 404, `Unbekannte Version: Status ${unknown.status}`);
		}
	);
	await check(
		'Finanzen',
		'Stände eintragen, Kontoseite, Monat und Sparplan (Stufe 2, US-9 bis US-11)',
		async () => {
			const konten = await (await request('/finanzen/konten')).text();
			const accountId = firstId(konten, '/finanzen/konten/');
			// Vormonat zum Eintragen; ohne Auswahl zeigt die Seite den laufenden Monat.
			const current = new Intl.DateTimeFormat('en-CA', {
				timeZone: 'Europe/Berlin',
				year: 'numeric',
				month: '2-digit'
			})
				.format(new Date())
				.slice(0, 7);
			const [y, m] = current.split('-').map(Number);
			const month = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
			const entry = await (await request('/finanzen/konten/staende')).text();
			expect(
				entry.includes(`name="month" value="${current}"`),
				'Stände eintragen: laufender Monat nicht vorgewählt'
			);
			const wrongForm = { month, account: accountId, balance: '1', contribution: '' };
			const wrong = await request('/finanzen/konten/staende', {
				form: { ...wrongForm, comment: '', loaded: '', date: `${current}-01` }
			});
			expect(wrong.status === 400, `Stichtag im falschen Monat: Status ${wrong.status}`);
			const save = await request('/finanzen/konten/staende', {
				form: {
					month,
					date: `${month}-15`,
					account: accountId,
					balance: '1.234,56',
					contribution: '',
					comment: 'Smoke',
					loaded: ''
				}
			});
			expect(save.status === 200, `Stände speichern: Status ${save.status}`);
			const page = await (await request(`/finanzen/konten/${accountId}`)).text();
			expect(page.includes('1.234,56'), 'Stand fehlt auf der Kontoseite');
			expect(
				page.includes(`Stand vom 15.${Number(month.slice(5))}.${month.slice(0, 4)}`),
				'Stichtag fehlt auf der Kontoseite'
			);
			const plan = await request(`/finanzen/konten/${accountId}/sparplan/neu?/save`, {
				form: { fromMonth: month, start: '1.000', rate: '100', rhythm: 'monthly', returnPct: '5' }
			});
			expect(plan.status === 303, `Sparplan: Status ${plan.status}`);
			for (const path of [
				`/finanzen/konten/${accountId}/sparplan`,
				`/finanzen/konten/${accountId}/sparplan/neu`,
				`/finanzen/konten/${accountId}/stand/${month}`,
				`/finanzen/konten/staende?monat=${month}`
			]) {
				const res = await request(path);
				expect(res.status === 200, `${path}: Status ${res.status}`);
				expect(
					(res.headers.get('cache-control') ?? '').includes('no-store'),
					`${path}: ohne no-store`
				);
			}
			const sections = await (await request(`/finanzen/konten/${accountId}/sparplan`)).text();
			const sectionId = firstId(sections, `/finanzen/konten/${accountId}/sparplan/`);
			Object.assign(ids, { month, section: sectionId });
			const edit = await request(`/finanzen/konten/${accountId}/sparplan/${sectionId}`);
			expect(edit.status === 200, `Abschnitt: Status ${edit.status}`);
			const future = await request(`/finanzen/konten/${accountId}/stand/2099-12`);
			expect(future.status === 404, `künftiger Monat: Status ${future.status}`);
		}
	);
	await check('Finanzen', 'Einmalzahlung im Depot: anlegen, löschen, Rückgängig', async () => {
		const created = await request('/finanzen/konten/neu?/save', {
			form: { name: 'Smoke-Depot', kind: 'depot' }
		});
		expect(created.status === 303, `Depot: Status ${created.status}`);
		const konten = await (await request('/finanzen/konten')).text();
		const id = [...konten.matchAll(/\/finanzen\/konten\/([0-9a-f-]{36})[^>]*>[\s\S]*?<\/a>/g)].find(
			(m) => m[0].includes('Smoke-Depot')
		)?.[1];
		expect(id, 'Depot fehlt in der Liste');
		const plan = `/finanzen/konten/${id}/sparplan`;
		const invalid = await request(`${plan}/einmalzahlung/neu?/save`, {
			form: { 'month-monat': '03', 'month-jahr': '', amount: '500' }
		});
		expect(invalid.status === 400, `ohne Jahr: Status ${invalid.status}`);
		// Monat und Jahr wie aus der Monatsauswahl, ohne JavaScript.
		const saved = await request(`${plan}/einmalzahlung/neu?/save`, {
			form: {
				'month-monat': '03',
				'month-jahr': '2031',
				every: '12',
				amount: '4.321,50',
				comment: 'Bonus'
			}
		});
		expect(saved.status === 303, `Anlegen: Status ${saved.status}`);
		const page = await (await request(plan)).text();
		expect(
			page.includes('jährlich ab 03/2031') && page.includes('4.321,50'),
			'Einmalzahlung fehlt'
		);
		const deposit = firstId(page, 'einmalzahlung/');
		const del = await request(`${plan}?/deleteDeposit`, { form: { id: deposit } });
		const delTo = del.headers.get('location') ?? '';
		const token = /[?&]geloescht=([0-9a-f-]{36})/.exec(delTo)?.[1];
		expect(del.status === 303 && token, `Einmalzahlung löschen: ${del.status} → ${delTo}`);
		const removed = await (await request(delTo)).text();
		expect(!removed.includes('4.321,50'), 'Einmalzahlung nach dem Löschen noch da');
		expect(removed.includes('Rückgängig'), 'Leiste „Rückgängig“ fehlt');
		const restored = await request(`${plan}?/restoreDeposit`, { form: { token } });
		expect((await restored.text()).includes('4.321,50'), 'Rückgängig bringt sie nicht zurück');
		Object.assign(ids, { depot: id, deposit });
	});
	await check(
		'Finanzen',
		'Kredit mit Sondertilgung, Bankstand und Abschnitt; Tilgungsplan und Verweis im Plan (Stufe 3)',
		async () => {
			const created = await request('/finanzen/kredite/neu?/save', {
				form: {
					name: 'Smoke-Darlehen',
					principal: '320.000',
					firstPaymentMonth: '2023-11',
					ratePct: '3,8',
					paymentMode: 'repayment',
					repaymentPct: '2',
					fixedUntil: '2038-10',
					specialLimitPct: '5',
					convention: 'monthly_30_360'
				}
			});
			const location = created.headers.get('location') ?? '';
			expect(created.status === 303, `Kredit: Status ${created.status}`);
			const loanId = /\/finanzen\/kredite\/([0-9a-f-]{36})$/.exec(location)?.[1];
			expect(loanId, `keine Kredit-ID in ${location}`);
			const base = `/finanzen/kredite/${loanId}`;
			const special = await request(`${base}/sondertilgungen/neu?/save`, {
				form: { kind: 'monthly', amount: '200', fromMonth: '2024-01' }
			});
			expect(special.status === 303, `Sondertilgung: Status ${special.status}`);
			const actual = await request(`${base}/bank/neu?/save`, {
				form: { date: '2025-12-31', residual: '300.591,27', comment: 'Smoke' }
			});
			expect(actual.status === 303, `Restschuld: Status ${actual.status}`);
			const period = await request(`${base}/abschnitte/neu?/save`, {
				form: { fromMonth: '2038-11', ratePct: '4,5', payment: '1.200' }
			});
			expect(period.status === 303, `Abschnitt: Status ${period.status}`);
			const detail = await (await request(base)).text();
			// Erste Rate (T-130) und Bankabgleich ±0,00 (Rechnung wie die Bank im Beispiel).
			expect(detail.includes('319.466,66'), 'erste Zeile des Tilgungsplans fehlt');
			expect(detail.includes('1.546,67'), 'Rate aus anfänglicher Tilgung fehlt');
			expect(detail.includes('stimmt genau'), 'Bankabgleich fehlt');
			const without = await (await request(`${base}?ohne`)).text();
			expect(/aria-current="page"[^>]*>\s*ohne\s*</.test(without), 'Umschalter „ohne“ nicht aktiv');
			const specials = await (await request(`${base}/sondertilgungen`)).text();
			const specialId = firstId(specials, `${base}/sondertilgungen/`);
			const actuals = await (await request(`${base}/bank`)).text();
			const actualId = firstId(actuals, `${base}/bank/`);
			const periods = await (await request(`${base}/abschnitte`)).text();
			const periodId = firstId(periods, `${base}/abschnitte/`);
			Object.assign(ids, { loan: loanId, special: specialId, actual: actualId, period: periodId });
			for (const path of [
				'/finanzen/kredite',
				'/finanzen',
				`${base}/bearbeiten`,
				`${base}/sondertilgungen/${specialId}`,
				`${base}/bank/${actualId}`,
				`${base}/abschnitte/${periodId}`
			]) {
				const res = await request(path);
				expect(res.status === 200, `${path}: Status ${res.status}`);
				if (path === '/finanzen/kredite') {
					const html = await res.text();
					for (const text of ['getilgt', 'Rate im Monat', 'Zinsbindung bis']) {
						expect(html.includes(text), `${path}: „${text}“ fehlt`);
					}
				}
				expect(
					(res.headers.get('cache-control') ?? '').includes('no-store'),
					`${path}: ohne no-store`
				);
			}
			// Kind (eigene Sitzung): Unterroute mit ID → 403 ohne Beträge (Review S4).
			const childData = await request(`${base}/bank/__data.json`, {
				auth: false,
				headers: { cookie: `session=${childSession}` }
			});
			const childBody = await childData.text();
			expect(childData.status === 403, `Kind auf …/bank/__data.json: Status ${childData.status}`);
			expect(!/300\.591|30059127/.test(childBody), 'Kind sieht Beträge');
			// Bearbeiten mit Konfliktprüfung (Review S3): aktueller Stand → 303, veralteter → 409.
			const editPath = `${base}/sondertilgungen/${specialId}`;
			const loadedOf = (html) => /name="loaded" value="(\d+)"/.exec(html)?.[1] ?? '';
			const loaded = loadedOf(await (await request(editPath)).text());
			expect(loaded, 'kein loaded im Formular');
			const specialForm = { kind: 'monthly', amount: '250', fromMonth: '2024-01' };
			const saved = await request(`${editPath}?/save`, { form: { ...specialForm, loaded } });
			expect(saved.status === 303, `Sondertilgung speichern: Status ${saved.status}`);
			const stale = await request(`${editPath}?/save`, { form: { ...specialForm, loaded } });
			expect(stale.status === 409, `veraltetes Formular: Status ${stale.status}`);
			const staleDelete = await request(`${editPath}?/delete`, { form: { loaded } });
			expect(staleDelete.status === 409, `veraltet löschen: Status ${staleDelete.status}`);
			// Löschen leitet zur Liste mit Rückgängig (US-21, Review F5), Rückgängig über HTTP.
			const fresh = loadedOf(await (await request(editPath)).text());
			const del = await request(`${editPath}?/delete`, { form: { loaded: fresh } });
			const delTo = del.headers.get('location') ?? '';
			const token = /[?&]geloescht=([0-9a-f-]{36})/.exec(delTo)?.[1];
			expect(del.status === 303 && token, `Sondertilgung löschen: ${del.status} → ${delTo}`);
			const missing = await request(editPath);
			expect(missing.status === 404, `gelöschte Sondertilgung: Status ${missing.status}`);
			const list = await (await request(delTo)).text();
			expect(
				list.includes('Sondertilgung gelöscht') && list.includes('Rückgängig'),
				'Liste ohne „gelöscht – Rückgängig“'
			);
			const undo = await request(`${base}/sondertilgungen?/restore`, { form: { token } });
			expect(undo.status === 200, `Rückgängig: Status ${undo.status}`);
			const back = await request(editPath);
			expect(back.status === 200, `wiederhergestellte Sondertilgung: Status ${back.status}`);
			const again = await request(`${base}/sondertilgungen?/restore`, { form: { token } });
			expect(again.status === 409, `Rückgängig zweimal: Status ${again.status}`);
			const unknown = await request('/finanzen/kredite/00000000-0000-4000-8000-000000000000');
			expect(unknown.status === 404, `unbekannter Kredit: Status ${unknown.status}`);
			// Posten-Formular bietet den Kredit an (E-20).
			const item = await (await request('/finanzen/plan/posten/neu')).text();
			expect(item.includes('Smoke-Darlehen'), 'Kredit fehlt im Posten-Formular');
		}
	);
	await check(
		'Finanzen',
		'Altersvorsorge: Vorlage übernehmen, Vertrag mit Kind, Beitragsjahr mit Rückgängig (Stufe 4)',
		async () => {
			const template = await request('/finanzen/foerdermodelle?/template', {
				form: { key: 'avd' }
			});
			const modelPath = template.headers.get('location') ?? '';
			const modelId = /\/finanzen\/foerdermodelle\/([0-9a-f-]{36})$/.exec(modelPath)?.[1];
			expect(template.status === 303 && modelId, `Vorlage: ${template.status} → ${modelPath}`);
			// Zweites Übernehmen legt nichts doppelt an (T-185).
			const again = await request('/finanzen/foerdermodelle?/template', { form: { key: 'avd' } });
			expect(again.headers.get('location') === modelPath, 'Vorlage doppelt angelegt');
			const model = await (await request(modelPath)).text();
			expect(model.includes('Fassung ab 2027') || model.includes('ab 2027'), 'Fassung fehlt');
			expect(model.includes('360,00'), 'Stufe der Grundzulage fehlt');
			const ruleId = firstId(model, `${modelPath}/fassung/`);
			Object.assign(ids, { model: modelId, rule: ruleId });
			for (const path of [
				'/finanzen/foerdermodelle',
				`${modelPath}/fassung/neu`,
				`${modelPath}/fassung/${ruleId}`
			]) {
				const res = await request(path);
				expect(res.status === 200, `${path}: Status ${res.status}`);
			}
			const created = await request('/finanzen/konten/neu?/save', {
				form: { name: 'Smoke-Vorsorge', kind: 'pension' }
			});
			expect(created.status === 303, `Konto: Status ${created.status}`);
			const accounts = await (await request('/finanzen/konten?sortieren')).text();
			// Zeile der sortierbaren Liste: data-sort-item trägt die Konto-ID.
			const accountId =
				/data-sort-item="([0-9a-f-]{36})"(?:(?!data-sort-item)[\s\S])*?Smoke-Vorsorge/.exec(
					accounts
				)?.[1];
			expect(accountId, 'Konto Smoke-Vorsorge fehlt in der Liste');
			ids.pension = accountId;
			const accountPath = `/finanzen/konten/${accountId}`;
			const base = `${accountPath}/vorsorge`;
			// Ohne Vertrag leitet die Seite zum Einrichten.
			const empty = await request(base);
			expect(
				empty.status === 303 && (empty.headers.get('location') ?? '').endsWith('/vorsorge/vertrag'),
				`ohne Vertrag: Status ${empty.status}`
			);
			const contract = await request(`${base}/vertrag?/save`, {
				form: {
					modelId,
					beneficiaryPersonId: personId,
					birthDate: '1988-04-12',
					fromYear: '2027',
					childPerson: childId,
					childBirthYear: '2014',
					childUntil: ''
				}
			});
			expect(contract.status === 303, `Vertrag: Status ${contract.status}`);
			const year = await request(`${base}/2027?/save`, {
				form: { own: '1.800', received: '840', receivedOn: '2028-04-15' }
			});
			expect(year.status === 303, `Beitragsjahr: Status ${year.status}`);
			const view = await (await request(base)).text();
			// 540 € Grundzulage + 300 € Kinderzulage = 840 €, erhalten 840 €.
			expect(view.includes('Beitragsjahr 2027'), 'Beitragsjahr fehlt');
			expect(view.includes('840,00'), 'erwartete Zulage fehlt');
			expect(view.includes('Kinderzulage'), 'Kinderzulage fehlt');
			for (const path of [base, `${base}/vertrag`, `${base}/2027`, accountPath, '/finanzen']) {
				const res = await request(path);
				expect(res.status === 200, `${path}: Status ${res.status}`);
				expect(
					(res.headers.get('cache-control') ?? '').includes('no-store'),
					`${path}: ohne no-store`
				);
			}
			const outside = await request(`${base}/1999`);
			expect(outside.status === 404, `Jahr vor Vertragsbeginn: Status ${outside.status}`);
			const del = await request(`${base}?/deleteYear`, { form: { year: '2027' } });
			// Weiterleitung mit Schlüssel, damit Neuladen nichts erneut sendet.
			const delTo = del.headers.get('location') ?? '';
			const token = /[?&]geloescht=([0-9a-f-]{36})/.exec(delTo)?.[1];
			expect(del.status === 303 && token, `Jahr löschen: ${del.status} → ${delTo}`);
			const delBody = await (await request(delTo)).text();
			expect(delBody.includes('Angaben 2027 gelöscht'), 'Hinweis „gelöscht“ fehlt');
			const undo = await request(`${base}?/restoreYear`, { form: { token } });
			expect(undo.status === 200, `Rückgängig: Status ${undo.status}`);
			expect((await (await request(base)).text()).includes('840,00'), 'Jahr nicht zurück');
			// Kind (eigene Sitzung): Vorsorge → 403 ohne Beträge.
			const childData = await request(`${base}/__data.json`, {
				auth: false,
				headers: { cookie: `session=${childSession}` }
			});
			const childBody = await childData.text();
			expect(childData.status === 403, `Kind auf Vorsorge: Status ${childData.status}`);
			expect(!/840|84000/.test(childBody), 'Kind sieht Beträge');
			// Fördermodell mit Vertrag lässt sich nicht löschen.
			const delModel = await request(`${modelPath}?/delete`, { form: {} });
			expect(delModel.status === 409, `Modell mit Vertrag löschen: Status ${delModel.status}`);
		}
	);
	await check('Finanzen', 'Export als Eltern: xlsx, attachment, no-store (T-204)', async () => {
		const res = await request('/api/finanzen/export');
		expect(res.status === 200, `Status ${res.status}`);
		expect(
			res.headers.get('content-type') ===
				'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
			`content-type ${res.headers.get('content-type')}`
		);
		expect(
			/^attachment; filename="Familienfinanzen-\d{4}-\d{2}-\d{2}\.xlsx"$/.test(
				res.headers.get('content-disposition') ?? ''
			),
			`content-disposition ${res.headers.get('content-disposition')}`
		);
		expect((res.headers.get('cache-control') ?? '').includes('no-store'), 'ohne no-store');
		const foreign = await request('/api/finanzen/export', {
			headers: { 'sec-fetch-site': 'cross-site' }
		});
		expect(foreign.status === 403, `von fremder Seite: Status ${foreign.status}`);
		const touch = await request('/api/finanzen/aktiv', {
			method: 'POST',
			headers: { origin: BASE }
		});
		expect(touch.status === 204, `Nutzung melden: Status ${touch.status}`);
		const body = Buffer.from(await res.arrayBuffer());
		expect(body.subarray(0, 2).toString() === 'PK', 'keine ZIP-Datei');
		const log = await (await request('/finanzen/protokoll')).text();
		expect(log.includes('Finanzen als Excel exportiert'), 'Export fehlt im Protokoll');
	});
	// --- Schule (Issue #66): Plan, Fach, Stunde und Note als Elternteil ---
	let schoolPlanPath = '';
	await check('Schule', 'Plan für das Kind anlegen meldet „school“ live', async () => {
		await waitForEvent(
			'/api/events?topic=school',
			(e) => e.topic === 'school',
			async () => {
				const res = await request('/schule/neu', {
					form: { person: childId, validFrom: '2026-09-14', copyFrom: '' }
				});
				schoolPlanPath = res.headers.get('location') ?? '';
				expect(
					res.status === 303 && /^\/schule\/plan\/[0-9a-f-]{36}$/.test(schoolPlanPath),
					`${res.status} → ${schoolPlanPath}`
				);
			}
		);
		const html = await (await request(`/schule?kind=${childId}`)).text();
		expect(html.includes('Kind') && html.includes('KW'), 'Wochenansicht des Kindes fehlt');
	});
	await check('Schule', 'Fach anlegen und in die 1. Stunde am Montag setzen', async () => {
		const add = await request(`${schoolPlanPath}/faecher?/add`, { form: { name: 'Mathe' } });
		expect(add.status === 200, `Fach: Status ${add.status}`);
		const list = await (await request(`${schoolPlanPath}/faecher`)).text();
		const subjectId = firstId(list, 'faecher/');
		expect(subjectId, 'Fach fehlt in der Liste');
		const lesson = await request(`${schoolPlanPath}?/lesson`, {
			form: { weekday: '1', period: '1', subject: subjectId }
		});
		expect(lesson.status === 200, `Stunde: Status ${lesson.status}`);
		const plan = await (await request(`${schoolPlanPath}?tag=1`)).text();
		expect(new RegExp(`value="${subjectId}"[^>]*selected`).test(plan), 'Stunde nicht gespeichert');
		const foreign = await request(`${schoolPlanPath}?/lesson`, {
			form: { weekday: '1', period: '1', subject: '00000000-0000-4000-8000-000000000000' }
		});
		expect(foreign.status === 400, `fremdes Fach: Status ${foreign.status}`);
	});
	await check(
		'Schule',
		'Änderung anlegen, löschen und mit „Rückgängig“ wiederherstellen',
		async () => {
			// Mo 11.01.2027: erster Schultag nach den Weihnachtsferien, 1. Stunde Mathe.
			const day = `/schule?kind=${childId}&tag=2027-01-11`;
			const res = await request('/schule/aenderung/neu', {
				form: { person: childId, date: '2027-01-11', kind: 'cancel', periods: '1', note: 'Krank' }
			});
			const location = res.headers.get('location') ?? '';
			expect(res.status === 303 && location === day, `${res.status} → ${location}`);
			const html = await (await request(day)).text();
			const changeId = firstId(html, 'schule/aenderung/');
			expect(changeId && html.includes('fällt aus'), 'Änderung fehlt in der Woche');
			const del = await request(`${day}&/deleteChange`, { form: { id: changeId } });
			const deleted = await del.text();
			expect(del.status === 200 && deleted.includes('Rückgängig'), `Löschen: Status ${del.status}`);
			expect(!deleted.includes('fällt aus'), 'Stunde nach dem Löschen noch ausgefallen');
			const restore = await request(`${day}&/restoreChange`, {
				form: { person: childId, date: '2027-01-11', kind: 'cancel', periods: '1', note: 'Krank' }
			});
			expect(restore.status === 200, `Rückgängig: Status ${restore.status}`);
			expect((await (await request(day)).text()).includes('fällt aus'), 'nicht wiederhergestellt');
		}
	);
	await check('Schule', 'Startseite zeigt die Karte „Schule“ mit dem Kind', async () => {
		const html = await (await request('/')).text();
		expect(html.includes(`schule?kind=${childId}&amp;tag=`), 'Karte oder Link zum Kind fehlt');
	});
	await check('Schule', 'Note eintragen erscheint in der Übersicht beim Fach', async () => {
		const form = await (await request(`/schule/noten?kind=${childId}`)).text();
		expect(
			/type="radio"[^>]*name="subject"[^>]*value="Mathe"/.test(form),
			'Fach „Mathe“ aus dem Plan fehlt als Auswahl'
		);
		const res = await request(`/schule/noten?/add&kind=${childId}`, {
			form: { person: childId, date: '2026-12-17', subject: 'mathe', grade: '2 -', note: '' }
		});
		expect(res.status === 200, `Status ${res.status}`);
		const html = await (await request(`/schule/noten?kind=${childId}`)).text();
		const group = html.split('aria-label="Noten in Mathe"')[1]?.split('</details>')[0] ?? '';
		expect(group.includes('2-'), 'Note fehlt beim Fach oder Fach nicht angeglichen');
	});
	// --- Kindersparplan (Issue #157) als Elternteil ---
	const berlinToday = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin' }).format(
		new Date()
	);
	const savingsPath = `/sparen?kind=${childId}`;
	await check('Sparen', 'Sparkonto anlegen: Kind wählbar, ohne Kind abgelehnt', async () => {
		const page = await request('/sparen/sparplan');
		const html = await page.text();
		expect(page.status === 200, `Status ${page.status}`);
		expect(html.includes('name="person"') && html.includes(childId), 'Auswahl des Kindes fehlt');
		const res = await request('/sparen/sparplan?/save', {
			form: {
				fromMonth: berlinToday.slice(0, 7),
				rate: '5,00',
				interest: '3',
				interval: 'quarterly'
			}
		});
		expect(res.status === 400, `Ohne Kind: Status ${res.status}`);
	});
	await check('Sparen', 'Sparkonto mit Sparplan anlegen meldet „savings“ live', async () => {
		await waitForEvent(
			'/api/events?topic=savings',
			(e) => e.topic === 'savings',
			async () => {
				const res = await request(`/sparen/sparplan?/save`, {
					form: {
						person: childId,
						fromMonth: berlinToday.slice(0, 7),
						rate: '5,00',
						interest: '3',
						interval: 'quarterly'
					}
				});
				const location = res.headers.get('location') ?? '';
				expect(res.status === 303 && location === savingsPath, `${res.status} → ${location}`);
			}
		);
		const html = await (await request(savingsPath)).text();
		expect(html.includes('Sparkonto von Kind'), 'Konto fehlt');
		expect(html.includes('Wie entstehen Zinsen?'), 'Erklärung der Zinsen fehlt');
		const plan = await (await request(`/sparen/sparplan?kind=${childId}`)).text();
		expect(plan.includes('gilt jetzt'), 'Version fehlt');
	});
	let savingsEntry = '';
	await check('Sparen', 'Einzahlung buchen, zu große Entnahme abgelehnt', async () => {
		const res = await request(`/sparen/buchung?kind=${childId}`, {
			form: { kind: 'deposit', date: berlinToday, amount: '20,00', note: 'Smoke-Geschenk' }
		});
		expect(res.status === 303, `Einzahlung: Status ${res.status}`);
		const html = await (await request(savingsPath)).text();
		expect(html.includes('Smoke-Geschenk'), 'Buchung fehlt im Kontoauszug');
		savingsEntry = /name="id" value="([0-9a-f-]{36})"/.exec(html)?.[1] ?? '';
		expect(savingsEntry, 'Löschknopf der Buchung fehlt');
		const tooMuch = await request(`/sparen/buchung?kind=${childId}`, {
			form: { kind: 'withdrawal', date: berlinToday, amount: '1.000,00', note: 'Zu viel' }
		});
		expect(tooMuch.status === 400, `Entnahme: Status ${tooMuch.status}`);
	});
	await check('Sparen', 'Buchung löschen und mit „Rückgängig“ wiederherstellen', async () => {
		const del = await request(`${savingsPath}&/deleteEntry`, {
			form: { person: childId, id: savingsEntry }
		});
		expect(del.status === 200, `Löschen: Status ${del.status}`);
		expect(!(await (await request(savingsPath)).text()).includes('Smoke-Geschenk'), 'noch da');
		const restore = await request(`${savingsPath}&/restoreEntry`, {
			form: {
				person: childId,
				kind: 'deposit',
				date: berlinToday,
				amount: '20,00',
				note: 'Smoke-Geschenk'
			}
		});
		expect(restore.status === 200, `Rückgängig: Status ${restore.status}`);
		expect((await (await request(savingsPath)).text()).includes('Smoke-Geschenk'), 'nicht zurück');
	});
	// Zweites Kind mit Plan: bleibt Kind, damit das Familiengerät unten wirklich speichern kann.
	let benId = '';
	let benPlanPath = '';
	await check('Schule', 'Zweites Kind mit eigenem Plan', async () => {
		const person = await request('/einstellungen/personen/neu', {
			form: {
				name: 'Ben',
				kuerzel: 'BE',
				farbe: '#16a34a',
				pin: '4321',
				pinRepeat: '4321',
				adminPin: '1234'
			}
		});
		expect(person.status === 303, `Person: Status ${person.status}`);
		const form = await (await request('/schule/neu')).text();
		benId = /value="([0-9a-f-]{36})"[^>]*>Ben</.exec(form)?.[1] ?? '';
		expect(benId, 'Ben fehlt in der Auswahl');
		const res = await request('/schule/neu', {
			form: { person: benId, validFrom: '2026-09-14', copyFrom: '' }
		});
		benPlanPath = res.headers.get('location') ?? '';
		expect(res.status === 303 && benPlanPath.startsWith('/schule/plan/'), `Plan: ${res.status}`);
	});
	// --- Rente (Issue #153) ---
	await check('Rente', 'Ohne Einstellungen: Einrichten, Bedarf leitet dorthin um', async () => {
		const html = await (await request('/finanzen/rente')).text();
		expect(html.includes('Reicht das Geld in der Rente?'), 'Leerer Zustand fehlt');
		const need = await request('/finanzen/rente/bedarf');
		expect(need.headers.get('location') === '/finanzen/rente/einstellungen', `${need.status}`);
	});
	await check('Rente', 'Einstellungen speichern, gesetzliche Rente eintragen', async () => {
		const setup = await request('/finanzen/rente/einstellungen', {
			form: {
				loaded: '',
				consume: 'yes',
				consumeUntilAge: '95',
				pensionConsume: 'no',
				pensionUntilAge: '95',
				reserve: '',
				housing: 'owned',
				inflation: '2',
				pensionGrowth: '2',
				returnBefore: '5',
				returnAfter: '3',
				[`birthDate-${personId}`]: '1984-08-14',
				[`retireYears-${personId}`]: '67',
				[`retireMonths-${personId}`]: '0',
				[`insurance-${personId}`]: 'statutory'
			}
		});
		expect(setup.status === 303, `Einstellungen: Status ${setup.status}`);
		const income = await request('/finanzen/rente/einnahmen/neu?/save', {
			form: {
				kind: 'statutory',
				personId,
				reached: '690,00',
				amount: '1.480,00',
				statedOn: '2026-05-12'
			}
		});
		expect(income.status === 303, `Einnahme: Status ${income.status}`);
		const list = await (await request('/finanzen/rente/einnahmen')).text();
		ids.retirementIncome = firstId(list, 'rente/einnahmen/');
		expect(ids.retirementIncome, 'Einnahme fehlt in der Liste');
		const result = await (await request('/finanzen/rente')).text();
		expect(result.includes('09/2051'), 'Rentenbeginn fehlt im Ergebnis');
		expect(result.includes('Gesetzliche Rente'), 'Rente fehlt im Ergebnis');
		expect(result.includes('Wie sicher ist das?'), 'Szenarien fehlen im Ergebnis');
	});
	await check('Rente', 'Ausprobieren ändert die Rechnung, aber nichts Gespeichertes', async () => {
		const tried = await (await request('/finanzen/rente?alter=66&sparen=200')).text();
		expect(tried.includes('09/2050'), 'Ausprobiertes Rentenalter fehlt');
		expect(tried.includes('200 € mehr sparen'), 'Ausprobierte Sparrate fehlt');
		expect(tried.includes('Euer Vermögen'), 'Vermögensverlauf fehlt');
		const wrong = await request('/finanzen/rente?alter=12&sparen=x');
		expect(wrong.status === 200, `Ungültige Auswahl: Status ${wrong.status}`);
		const planned = await (await request('/finanzen/rente')).text();
		expect(planned.includes('09/2051'), 'Rentenbeginn hat sich geändert');
		expect(!planned.includes('Ausprobiert'), 'Ausprobiertes ist hängen geblieben');
	});
	await check('Rente', 'Abzüge und Regelwerte: ändern, löschen und Rückgängig', async () => {
		const deductions = await (await request('/finanzen/rente/abzuege')).text();
		expect(deductions.includes('halber Beitrag, 8,75 %'), 'Krankenversicherung fehlt');
		expect(deductions.includes('Regeln von'), 'Hinweis auf die Regelwerte fehlt');
		const path = '/finanzen/rente/regelwerte';
		const page = await (await request(`${path}/2027`)).text();
		const form = Object.fromEntries(
			[...page.matchAll(/<input[^>]*>/g)]
				.map(([tag]) => [/ name="([^"]+)"/.exec(tag)?.[1], / value="([^"]*)"/.exec(tag)?.[1] ?? ''])
				.filter(([name]) => name)
		);
		const save = await request(`${path}/2027`, { form: { ...form, care: '3,7', note: '' } });
		expect(save.status === 303, `Speichern: Status ${save.status}`);
		const changed = await (await request(`${path}?jahr=2027`)).text();
		expect(changed.includes('3,7 %'), 'Geänderter Wert fehlt');
		const del = await (await request(`${path}?/delete`, { form: { year: '2027' } })).text();
		const token = /name="token" value="([0-9a-f-]{36})"/.exec(del)?.[1];
		expect(token, 'Rückgängig fehlt');
		const restore = await request(`${path}?/restore`, { form: { token } });
		expect(restore.status === 200, `Rückgängig: Status ${restore.status}`);
		expect((await request(`${path}/2099`)).status === 404, 'Beliebiges Jahr geht');
	});
	await check('Rente', 'Früher in Rente: Vergleich und früher aufhören', async () => {
		const html = await (
			await request('/finanzen/rente/frueher?aufhoeren=65&rente=67&wer=niemand')
		).text();
		expect(html.includes('Abschlag 14,4 %'), 'Abschlag mit 63 fehlt');
		expect(html.includes('euer Plan'), 'Plan ist nicht markiert');
		expect(html.includes('Bedarf, 24 Monate'), 'Zeit bis zur Rente fehlt');
		expect(html.includes('Aus dem Vermögen nötig'), 'Summe fehlt');
	});
	await check('Rente', 'Bedarf: Posten anlegen, löschen und mit „Rückgängig“ zurück', async () => {
		const path = '/finanzen/rente/bedarf';
		const add = await request(`${path}?/saveExtra`, {
			form: { name: 'Smoke-Reisen', amount: '200,00' }
		});
		expect(add.status === 200, `Anlegen: Status ${add.status}`);
		const html = await (await request(path)).text();
		const id = /name="id" value="([0-9a-f-]{36})"/.exec(html)?.[1];
		expect(html.includes('Smoke-Reisen') && id, 'Posten fehlt');
		const del = await (await request(`${path}?/deleteExtra`, { form: { id } })).text();
		const token = /name="token" value="([0-9a-f-]{36})"/.exec(del)?.[1];
		expect(token, 'Rückgängig fehlt');
		const restore = await request(`${path}?/restoreExtra`, { form: { token } });
		expect(restore.status === 200, `Rückgängig: Status ${restore.status}`);
		expect((await (await request(path)).text()).includes('Smoke-Reisen'), 'nicht zurück');
	});
	// --- Detailseiten (Issue #69): Testdaten über Form Actions, dann jede Seite mit Parametern ---
	await check('Detailseiten', 'Einkaufsliste mit Artikel und Stammartikel anlegen', async () => {
		const list = await request('/einkauf?/create', { form: { name: 'Smoke-Markt' } });
		const location = list.headers.get('location') ?? '';
		ids.shoppingList = /^\/einkauf\/([0-9a-f-]{36})$/.exec(location)?.[1];
		expect(list.status === 303 && ids.shoppingList, `Liste: ${list.status} → ${location}`);
		const add = await request(`/einkauf/${ids.shoppingList}?/add`, {
			form: { name: 'Milch', quantity: '2 l' }
		});
		expect(add.status === 200, `Artikel: Status ${add.status}`);
		const html = await (await request(`/einkauf/${ids.shoppingList}`)).text();
		ids.shoppingItem = firstId(html, 'eintrag/');
		expect(ids.shoppingItem, 'Eintrag fehlt in der Liste');
		const article = await request('/einkauf/stammartikel?/create', {
			form: { name: 'Kaffee', defaultQuantity: '1', intervalDays: '7', listId: '' }
		});
		expect(article.status === 200, `Stammartikel: Status ${article.status}`);
		ids.article = firstId(await (await request('/einkauf/stammartikel')).text(), 'artikel/');
		expect(ids.article, 'Stammartikel fehlt in der Liste');
	});
	await check('Detailseiten', 'Rezept anlegen', async () => {
		const res = await request('/essen/rezepte/neu', {
			form: { title: 'Smoke-Suppe', ingredients: '1 Karotte', instructions: 'Kochen', tags: '' }
		});
		const location = res.headers.get('location') ?? '';
		ids.recipe = /^\/essen\/rezepte\/([0-9a-f-]{36})\?/.exec(location)?.[1];
		expect(res.status === 303 && ids.recipe, `${res.status} → ${location}`);
	});
	await check('Detailseiten', 'Wochenaufgabe anlegen', async () => {
		const res = await request('/aufgaben/neu', {
			form: { name: 'Smoke-Müll', frequency: 'week:1', mode: 'fixed', fixedPerson: personId }
		});
		expect(res.status === 303, `Status ${res.status}`);
		ids.chore = firstId(await (await request('/')).text(), 'aufgaben/');
		expect(ids.chore, 'Aufgabe fehlt auf der Startseite');
	});
	// Schuldaten bei Ben: Er bleibt Kind, so gelten seine Seiten auch am Familiengerät unten.
	await check('Detailseiten', 'Fach, Betreuungszeit, Note und Änderung für Ben', async () => {
		const subject = await request(`${benPlanPath}/faecher?/add`, { form: { name: 'Sport' } });
		expect(subject.status === 200, `Fach: Status ${subject.status}`);
		ids.subject = firstId(await (await request(`${benPlanPath}/faecher`)).text(), 'faecher/');
		expect(ids.subject, 'Fach fehlt in der Liste');
		const block = await request(`${benPlanPath}/betreuung?/add`, {
			form: { weekday: '1', start: '13:00', end: '15:00', title: 'Hort', kind: 'care' }
		});
		expect(block.status === 200, `Betreuung: Status ${block.status}`);
		ids.block = firstId(await (await request(`${benPlanPath}/betreuung`)).text(), 'betreuung/');
		expect(ids.block, 'Betreuungszeit fehlt in der Liste');
		const grade = await request(`/schule/noten?/add&kind=${benId}`, {
			form: { person: benId, date: '2026-12-10', subject: 'Sport', grade: '2' }
		});
		expect(grade.status === 200, `Note: Status ${grade.status}`);
		ids.grade = firstId(await (await request(`/schule/noten?kind=${benId}`)).text(), 'noten/');
		expect(ids.grade, 'Note fehlt in der Liste');
		const change = await request('/schule/aenderung/neu', {
			form: { person: benId, date: '2027-01-11', kind: 'info', bring: 'Turnbeutel' }
		});
		expect(change.status === 303, `Änderung: Status ${change.status}`);
		const day = await (await request(`/schule?kind=${benId}&tag=2027-01-11`)).text();
		ids.change = firstId(day, 'schule/aenderung/');
		expect(ids.change, 'Änderung fehlt in der Tagesansicht');
	});
	// Für jede Route mit Parametern eine URL aus den Testdaten. Fehlt eine neue Route hier,
	// schlägt ihre Prüfung fehl – so bleibt keine Detailseite ungeprüft.
	const todoList = todoPath.split('/')[2];
	const loan = `/finanzen/kredite/${ids.loan}`;
	const account = `/finanzen/konten/${ids.account}`;
	const pension = `/finanzen/konten/${ids.pension}`;
	const model = `/finanzen/foerdermodelle/${ids.model}`;
	/** @type {Record<string, string | { path: string; redirect: string }>} */
	const detailUrls = {
		'/aufgaben/[id]': `/aufgaben/${ids.chore}`,
		'/aufgaben/[id]/bearbeiten': `/aufgaben/${ids.chore}/bearbeiten`,
		'/einkauf/[id]': `/einkauf/${ids.shoppingList}`,
		'/einkauf/[id]/eintrag/[itemId]': `/einkauf/${ids.shoppingList}/eintrag/${ids.shoppingItem}`,
		'/einkauf/artikel/[articleId]': `/einkauf/artikel/${ids.article}`,
		'/einstellungen/personen/[id]': `/einstellungen/personen/${childId}`,
		'/essen/rezepte/[id]': `/essen/rezepte/${ids.recipe}`,
		'/essen/rezepte/[id]/bearbeiten': `/essen/rezepte/${ids.recipe}/bearbeiten`,
		'/essen/tag/[date]': '/essen/tag/2027-01-11',
		'/finanzen/foerdermodelle/[id]': model,
		'/finanzen/foerdermodelle/[id]/fassung/[rid]': `${model}/fassung/${ids.rule}`,
		'/finanzen/foerdermodelle/[id]/fassung/neu': `${model}/fassung/neu`,
		'/finanzen/konten/[id]': account,
		'/finanzen/konten/[id]/bearbeiten': `${account}/bearbeiten`,
		'/finanzen/konten/[id]/sparplan': `${account}/sparplan`,
		'/finanzen/konten/[id]/sparplan/[abschnitt]': `${account}/sparplan/${ids.section}`,
		'/finanzen/konten/[id]/sparplan/neu': `${account}/sparplan/neu`,
		'/finanzen/konten/[id]/sparplan/einmalzahlung/neu': `/finanzen/konten/${ids.depot}/sparplan/einmalzahlung/neu`,
		'/finanzen/konten/[id]/sparplan/einmalzahlung/[zid]': `/finanzen/konten/${ids.depot}/sparplan/einmalzahlung/${ids.deposit}`,
		'/finanzen/konten/[id]/stand/[monat]': `${account}/stand/${ids.month}`,
		'/finanzen/konten/[id]/vorsorge': `${pension}/vorsorge`,
		'/finanzen/konten/[id]/vorsorge/[jahr]': `${pension}/vorsorge/2027`,
		'/finanzen/konten/[id]/vorsorge/vertrag': `${pension}/vorsorge/vertrag`,
		'/finanzen/kredite/[id]': loan,
		'/finanzen/kredite/[id]/abschnitte': `${loan}/abschnitte`,
		'/finanzen/kredite/[id]/abschnitte/[pid]': `${loan}/abschnitte/${ids.period}`,
		'/finanzen/kredite/[id]/abschnitte/neu': `${loan}/abschnitte/neu`,
		'/finanzen/kredite/[id]/bank': `${loan}/bank`,
		'/finanzen/kredite/[id]/bank/[aid]': `${loan}/bank/${ids.actual}`,
		'/finanzen/kredite/[id]/bank/neu': `${loan}/bank/neu`,
		'/finanzen/kredite/[id]/bearbeiten': `${loan}/bearbeiten`,
		'/finanzen/kredite/[id]/sondertilgungen': `${loan}/sondertilgungen`,
		'/finanzen/kredite/[id]/sondertilgungen/[sid]': `${loan}/sondertilgungen/${ids.special}`,
		'/finanzen/kredite/[id]/sondertilgungen/neu': `${loan}/sondertilgungen/neu`,
		'/finanzen/plan/posten/[id]': `/finanzen/plan/posten/${ids.planItem}`,
		'/finanzen/rente/einnahmen/[id]': `/finanzen/rente/einnahmen/${ids.retirementIncome}`,
		'/finanzen/rente/regelwerte/[jahr]': '/finanzen/rente/regelwerte/2027',
		'/finanzen/plan/versionen/[id]': `/finanzen/plan/versionen/${ids.version}`,
		// Ohne Google-Kalender (Smoke-Test) leitet die Seite auf den Kalender um.
		'/kalender/termin/[id]/bearbeiten': {
			path: '/kalender/termin/smoke/bearbeiten',
			redirect: '/kalender'
		},
		'/schule/aenderung/[id]': `/schule/aenderung/${ids.change}`,
		'/schule/noten/[id]': `/schule/noten/${ids.grade}`,
		'/schule/plan/[planId]': benPlanPath,
		'/schule/plan/[planId]/betreuung': `${benPlanPath}/betreuung`,
		'/schule/plan/[planId]/betreuung/[blockId]': `${benPlanPath}/betreuung/${ids.block}`,
		'/schule/plan/[planId]/faecher': `${benPlanPath}/faecher`,
		'/schule/plan/[planId]/faecher/[subjectId]': `${benPlanPath}/faecher/${ids.subject}`,
		'/schule/plan/[planId]/zeitraster': `${benPlanPath}/zeitraster`,
		'/todos/[id]': `/todos/${todoList}`,
		'/todos/[id]/[itemId]': todoPath
	};
	/** Prüft eine Detailseite: 200 mit vollständigem HTML (bzw. die erwartete Umleitung). */
	const checkDetailPage = async (target) => {
		const { path, redirect, status } = typeof target === 'string' ? { path: target } : target;
		expect(!/undefined|null/.test(path), `Testdaten fehlen: ${path}`);
		const res = await request(path);
		const location = res.headers.get('location') ?? '';
		if (status) {
			expect(res.status === status, `Status ${res.status}`);
			return `${status}`;
		}
		if (redirect) {
			expect(res.status === 303 && location === redirect, `${res.status} → ${location}`);
			return `→ ${location}`;
		}
		expect(res.status === 200, `${path}: Status ${res.status}${location ? ` → ${location}` : ''}`);
		expect((await res.text()).includes('</html>'), 'kein vollständiges HTML');
		expect((res.headers.get('cache-control') ?? '').includes('no-store'), 'ohne no-store');
	};
	for (const route of appPages({ params: true })) {
		await check('Detailseiten', route, async () => {
			const target = detailUrls[route];
			expect(target, 'keine Testdaten – URL in detailUrls (smoke-test.mjs) ergänzen');
			return checkDetailPage(target);
		});
	}
	// --- Demo-Modus (Issue #222): erfundene Familie, getrennt von den echten Daten ---
	const DEMO_STRIP = 'erfundene Daten';
	const DEMO_NAMES = /Supermarkt|Haushalt|Osterurlaub|Pizza vom Blech/;
	/** Wie `request`, aber ohne die Cookies des Browsers zu ändern. */
	const withCookie = (path, cookie, options = {}) =>
		request(path, { ...options, auth: false, headers: { cookie } });
	const realSession = jar.get('session');
	const startDemo = async () => {
		const res = await request('/demo?/start', { form: {} });
		const location = res.headers.get('location');
		expect(res.status === 303 && location === '/', `Status ${res.status} → ${location}`);
		expect(jar.has('demo'), 'kein Demo-Cookie');
		return res;
	};
	await check('Demo', 'Kind und ohne Anmeldung: kein Knopf, Start abgewiesen', async () => {
		const cookie = `session=${childSession}`;
		const home = await (await withCookie('/', cookie)).text();
		expect(!home.includes('/demo?/start'), 'Knopf „Demo-Modus“ sichtbar');
		const child = await withCookie('/demo?/start', cookie, { form: {} });
		expect(child.status === 403, `Kind: Status ${child.status}`);
		expect(!child.headers.getSetCookie().some((c) => c.startsWith('demo=')), 'Demo-Cookie');
		const nobody = await request('/demo?/start', { auth: false, form: {} });
		expect(nobody.status === 401, `ohne Anmeldung: Status ${nobody.status}`);
	});
	await check('Demo', 'Eltern starten sie und behalten ihre Sitzung', async () => {
		const home = await (await request('/')).text();
		expect(home.includes('/demo?/start'), 'Knopf „Demo-Modus“ fehlt');
		const res = await startDemo();
		expect(res.headers.get('clear-site-data') === '"storage"', 'Speicher wird nicht gelöscht');
		const cookie = res.headers.getSetCookie().find((c) => c.startsWith('demo=')) ?? '';
		expect(/httponly/i.test(cookie) && /samesite=lax/i.test(cookie), `Cookie: ${cookie}`);
		expect(jar.get('session') === realSession, 'echte Sitzung geändert');
		const html = await (await request('/')).text();
		expect(html.includes(DEMO_STRIP), 'Streifen „Demo“ fehlt');
		expect(html.includes('Anna') && !html.includes('Smoke'), 'falsche Familie');
		expect(!html.includes('action="/logout"'), '„Abmelden“ sichtbar');
		expect(!html.includes('/demo?/start'), 'Knopf „Demo-Modus“ sichtbar');
	});
	const demoBlocked = /^\/einstellungen\/(status|kalender|geraete)/;
	for (const path of appPages()) {
		await check('Demo', `Seite ${path} ohne echte Daten`, async () => {
			const res = await request(path);
			const html = await res.text();
			expect(!html.includes('Smoke'), 'echter Name bzw. echte Daten auf der Seite');
			expect(res.headers.get('x-familienplaner-demo') === '1' || res.status === 303, 'Kennzeichen');
			if (demoBlocked.test(path)) {
				expect(res.status === 403, `Status ${res.status}`);
				expect(html.includes('In der Demo nicht verfügbar'), 'Hinweis fehlt');
				const data = await request(`${path}/__data.json`);
				expect(data.status === 403, `__data.json: Status ${data.status}`);
				return;
			}
			const location = res.headers.get('location') ?? '';
			expect(
				res.status === 200 || ([303, 308].includes(res.status) && !/login|demo/.test(location)),
				`${res.status} → ${location}`
			);
			if (res.status === 200) expect(html.includes(DEMO_STRIP), 'Streifen „Demo“ fehlt');
		});
	}
	await check('Demo', 'Änderungen bleiben auf ihrer Seite, auch live', async () => {
		const demoCookie = cookieHeader();
		const realCookie = `session=${realSession}`;
		const demoEvents = await collectEvents('/api/events', demoCookie, 300);
		const realEvents = await collectEvents('/api/events', realCookie, 300);
		const inDemo = await request('/todos?/createList', { form: { name: 'Nur in der Demo' } });
		expect(inDemo.status < 400, `Demo: Status ${inDemo.status}`);
		const [inDemoEvents, inRealEvents] = [await demoEvents.stop(), await realEvents.stop()];
		expect(
			inDemoEvents.some((e) => e.topic === 'todos'),
			'Demo bekam kein Ereignis'
		);
		expect(inRealEvents.length === 0, 'Ereignis der Demo in der echten App');
		const inReal = await withCookie('/todos?/createList', realCookie, {
			form: { name: 'Nur in echt' }
		});
		expect(inReal.status < 400, `echt: Status ${inReal.status}`);
		const demoTodos = await (await request('/todos')).text();
		const realTodos = await (await withCookie('/todos', realCookie)).text();
		expect(demoTodos.includes('Nur in der Demo') && !demoTodos.includes('Nur in echt'), 'Demo');
		expect(realTodos.includes('Nur in echt') && !realTodos.includes('Nur in der Demo'), 'echt');
		expect(!DEMO_NAMES.test(realTodos), 'Beispieldaten in der echten App');
	});
	await check('Demo', 'Echte Anhänge sind nicht abrufbar', async () => {
		const res = await request(`/api/anhaenge/${attachmentId}`);
		expect(res.status === 404, `Status ${res.status}`);
	});
	await check('Demo', 'Termin anlegen erscheint im Kalender', async () => {
		const date = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
		const res = await request('/kalender/neu', {
			form: { title: 'Smoke-Termin', allDay: 'on', date, startDate: date, endDate: date }
		});
		expect(res.status === 303, `Status ${res.status}`);
		const html = await (await request(res.headers.get('location'))).text();
		expect(html.includes('Smoke-Termin'), 'Termin fehlt');
	});
	await check('Demo', 'Anmelden, Abmelden, Gerät, PIN und Status sind gesperrt', async () => {
		for (const path of ['/login', '/logout', '/geraet/abmelden', '/einstellungen/geraete?/setup']) {
			const res = await request(path, { form: { x: '1' } });
			expect(res.status === 403, `${path}: Status ${res.status}`);
		}
		const login = await request('/login');
		expect(login.headers.get('location') === '/', `Login: ${login.status}`);
		const pin = await request('/konto?/changePin', {
			form: { oldPin: '1234', pin: '4321', pinRepeat: '4321' }
		});
		expect(pin.status === 403, `PIN: Status ${pin.status}`);
		const push = await request('/api/push', {
			json: subscription('https://fcm.googleapis.com/fcm/send/demo')
		});
		expect(push.status === 403, `Push: Status ${push.status}`);
		const settings = await request('/konto?/savePush', { form: { remindAt: '07:00' } });
		expect(settings.status === 403, `Push-Einstellungen: Status ${settings.status}`);
		expect(jar.get('session') === realSession, 'echte Sitzung geändert');
	});
	await check('Demo', '„Neu aufsetzen“ verwirft Änderungen und bleibt in der Demo', async () => {
		const res = await request('/demo?/reset', { form: {} });
		expect(res.status === 303, `Status ${res.status}`);
		const html = await (await request('/todos')).text();
		expect(html.includes(DEMO_STRIP) && !html.includes('Nur in der Demo'), 'Änderung noch da');
	});
	await check('Demo', '„Beenden“ führt zurück; echte Finanzen verlangen die PIN', async () => {
		const res = await request('/demo?/end', { form: {} });
		expect(res.status === 303 && !jar.has('demo'), `Status ${res.status}`);
		const html = await (await request('/todos')).text();
		expect(html.includes('Nur in echt') && !html.includes(DEMO_STRIP), 'nicht zurück');
		const finance = await request('/finanzen');
		const location = finance.headers.get('location') ?? '';
		expect(location.startsWith('/finanzen/freigabe'), `${finance.status} → ${location}`);
	});
	await check(
		'Demo',
		'Beendete Demo zeigt nie echte Daten, erst „Zur App“ führt zurück',
		async () => {
			for (const token of ['ungueltig', '']) {
				const cookie = `session=${realSession}; demo=${token}`;
				for (const path of ['/', '/todos', '/finanzen', '/login', '/todos/__data.json']) {
					const res = await withCookie(path, cookie);
					const body = await res.text();
					expect(!body.includes('Smoke') && !body.includes('Nur in echt'), `${path}: echte Daten`);
					const target = res.headers.get('location') ?? body;
					expect(target.includes('/demo'), `${path}: Status ${res.status}`);
				}
				const page = await withCookie('/demo', cookie);
				const html = await page.text();
				expect(page.status === 200 && html.includes('Die Demo ist beendet'), 'Hinweisseite fehlt');
				expect(!html.includes('Smoke'), 'echte Daten auf der Hinweisseite');
				const api = await withCookie(`/api/anhaenge/${attachmentId}`, cookie);
				expect(api.status === 401, `Anhang: Status ${api.status}`);
				const write = await withCookie('/todos?/createList', cookie, { form: { name: 'Falsch' } });
				expect(write.status === 401, `Schreiben: Status ${write.status}`);
				const back = await withCookie('/demo?/end', cookie, { form: {} });
				expect(back.status === 303 && back.headers.get('location') === '/', `${back.status}`);
				expect(
					back.headers.getSetCookie().some((c) => /^demo=;/.test(c)),
					'Demo-Cookie bleibt'
				);
			}
			const todos = await (await request('/todos')).text();
			expect(!todos.includes('Falsch'), 'Liste in der echten App angelegt');
		}
	);
	await check(
		'Finanzen',
		'Admin macht das Kind zu Eltern → /finanzen in dessen laufender Sitzung 200',
		async () => {
			// Über „Daten speichern“ ändern sich die Rechte nicht, auch wenn die Felder mitkommen.
			const sneaky = await request(`/einstellungen/personen/${childId}?/update`, {
				form: { name: 'Kind', kuerzel: 'KI', farbe: '#2563eb', rights: '1', role: 'parent' }
			});
			expect(sneaky.status === 200, `Daten: Status ${sneaky.status}`);
			const stillChild = await request('/finanzen', {
				auth: false,
				headers: { cookie: `session=${childSession}` }
			});
			expect(stillChild.status === 403, `Rechte über update geändert: ${stillChild.status}`);
			const noPin = await request(`/einstellungen/personen/${childId}?/rights`, {
				form: { rights: '1', role: 'parent' }
			});
			expect(noPin.status === 400, `Rechte ohne PIN: Status ${noPin.status}`);
			const res = await request(`/einstellungen/personen/${childId}?/rights`, {
				form: { rights: '1', role: 'parent', adminPin: '1234' }
			});
			expect(res.status === 200, `Speichern: Status ${res.status}`);
			// Statt 403 jetzt die Freigabe mit der eigenen PIN (E-3).
			const page = await request('/finanzen', {
				auth: false,
				headers: { cookie: `session=${childSession}` }
			});
			const location = page.headers.get('location') ?? '';
			expect(
				page.status === 303 && location.startsWith('/finanzen/freigabe'),
				`${page.status} → ${location}`
			);
		}
	);
	await check('Finanzen', 'Familiengerät: kein Menüpunkt, GET /finanzen → 403', async () => {
		const setup = await request('/einstellungen/geraete?/setup', {
			form: { name: 'Küche', adminPin: '1234' }
		});
		expect(setup.status === 303, `Einrichten: Status ${setup.status}`);
		expect(jar.has('device') && !jar.has('session'), 'kein Geräte-Cookie bzw. Sitzung noch da');
		const home = await (await request('/')).text();
		expect(!menuLinks(home, 'finanzen'), 'Menüpunkt Finanzen am Gerät sichtbar');
		const res = await request('/finanzen');
		expect(res.status === 403, `Status ${res.status}`);
		const data = await request('/finanzen/__data.json');
		expect(data.status === 403, `__data.json: Status ${data.status}`);
		const xlsx = await request('/api/finanzen/export');
		expect(xlsx.status === 403, `Export: Status ${xlsx.status}`);
	});
	await check('Demo', 'Familiengerät: kein Knopf, Start auch als Elternteil 403', async () => {
		const home = await (await request('/')).text();
		expect(!home.includes('/demo?/start'), 'Knopf „Demo-Modus“ am Gerät sichtbar');
		const cookies = [cookieHeader(), `${cookieHeader()}; actor=${personId}`];
		for (const cookie of cookies) {
			const res = await withCookie('/demo?/start', cookie, { form: {} });
			expect(res.status === 403, `Status ${res.status}`);
		}
	});
	// Sparen am Familiengerät (Entscheidung im Issue #157): alle Konten lesen, nichts ändern.
	await check('Sparen', 'Familiengerät: Konto lesen, ohne Knöpfe zum Ändern', async () => {
		expect(jar.has('device') && !jar.has('session'), 'nicht im Kioskmodus');
		const res = await request(`/sparen?kind=${childId}`);
		expect(res.status === 200, `Status ${res.status}`);
		const html = await res.text();
		expect(html.includes('Smoke-Geschenk'), 'Kontoauszug fehlt');
		expect(!html.includes('sparen/buchung') && !html.includes('deleteEntry'), 'Knöpfe sichtbar');
	});
	for (const path of [
		`/sparen/buchung?kind=[kind]`,
		`/sparen/sparplan?kind=[kind]&/save`,
		'/sparen?/deleteEntry'
	]) {
		await check('Sparen', `Familiengerät: POST ${path} → 403`, async () => {
			const res = await request(path.replace('[kind]', childId), {
				form: { kind: 'deposit', date: '2026-01-01', amount: '5', person: childId, id: 'x' }
			});
			expect(res.status === 403, `Status ${res.status}`);
		});
	}
	// Schule am Familiengerät (Entscheidung 25.12.2026): alles erlaubt, auch Pläne und Noten.
	await check('Schule', 'Familiengerät: Startseite zeigt die Karte „Schule“', async () => {
		const html = await (await request('/')).text();
		expect(html.includes(`schule?kind=${benId}&amp;tag=`), 'Karte fehlt am Gerät');
	});
	await check('Schule', 'Familiengerät: Stundenplan mit Tab „Noten“ und „Bearbeiten“', async () => {
		expect(jar.has('device') && !jar.has('session'), 'nicht im Kioskmodus');
		const res = await request(`/schule?kind=${benId}`);
		expect(res.status === 200, `Status ${res.status}`);
		const html = await res.text();
		expect(html.includes('schule/noten') && html.includes('schule/plaene'), 'Links fehlen');
	});
	for (const path of [
		'/schule/plaene',
		'/schule/noten',
		'/schule/neu',
		'[plan]',
		'[plan]/faecher'
	]) {
		await check('Schule', `Familiengerät: GET ${path} → 200`, async () => {
			expect(benPlanPath, 'kein Plan angelegt');
			const res = await request(path.replace('[plan]', benPlanPath));
			expect(res.status === 200, `Status ${res.status}`);
		});
	}
	await check('Schule', 'Familiengerät: Fach anlegen ohne „Wer bist du?“', async () => {
		const res = await request(`${benPlanPath}/faecher?/add`, { form: { name: 'Kunst' } });
		expect(res.status === 200, `Status ${res.status}`);
		const list = await (await request(`${benPlanPath}/faecher`)).text();
		expect(list.includes('Kunst'), 'Fach fehlt in der Liste');
	});
	await check('Schule', 'Familiengerät: Note eintragen erscheint in der Liste', async () => {
		const res = await request(`/schule/noten?/add&kind=${benId}`, {
			form: { person: benId, date: '2026-12-17', subject: 'Kunst', grade: '1' }
		});
		expect(res.status === 200, `Status ${res.status}`);
		const list = await (await request(`/schule/noten?kind=${benId}`)).text();
		expect(list.includes('Noten in Kunst'), 'Note fehlt beim Fach');
	});
	await check('Schule', 'Familiengerät: Änderung eintragen ohne „Wer bist du?“', async () => {
		const res = await request('/schule/aenderung/neu', {
			form: { person: benId, date: '2027-01-12', kind: 'info', bring: 'Schere' }
		});
		const location = res.headers.get('location') ?? '';
		expect(res.status === 303 && location.includes(benId), `${res.status} → ${location}`);
	});
	// Kiosk-Regel über die Route-ID, nicht den kodierten Pfad (TM-05, Issue #97).
	for (const [label, path, expected] of [
		['Todo abhaken', '/todos/[list]/[item]?/toggle', 409],
		['kodierter Pfad', '/to%64os/[list]/[item]?/toggle', 409],
		['kodierte Action', '/todos/[list]/[item]?/%74oggle', 409],
		// Schrägstrich am Ende: SvelteKit leitet vor dem Hook um, die Action läuft nicht.
		['Schrägstrich am Ende', '/todos/[list]/[item]/?/toggle', 308]
	]) {
		await check('Familiengerät', `ohne „Wer bist du?“: ${label} → ${expected}`, async () => {
			expect(jar.has('device') && !jar.has('session'), 'nicht im Kioskmodus');
			const [, , list, item] = todoPath.split('/');
			const target = path.replace('[list]', list).replace('[item]', item);
			const res = await request(target, { form: { id: item, done: 'true' } });
			expect(res.status === expected, `Status ${res.status}`);
		});
	}
	// --- Familiengerät: Detailseiten, Änderungen ohne und mit Auswahl (Issue #69) ---
	// Am Gerät ist `locals.person` ein Platzhalter ohne Person: Jede Seite muss trotzdem rendern.
	const detailRoutes = appPages({ params: true });
	for (const route of detailRoutes.filter((r) => !r.startsWith('/finanzen'))) {
		await check('Familiengerät', `Detailseite ${route}`, async () => {
			expect(jar.has('device') && !jar.has('session'), 'nicht im Kioskmodus');
			const target = detailUrls[route];
			expect(target, 'keine Testdaten – URL in detailUrls (smoke-test.mjs) ergänzen');
			// Einstellungen leiten am Gerät auf die Startseite um.
			if (route.startsWith('/einstellungen'))
				return checkDetailPage({ path: target, redirect: '/' });
			return checkDetailPage(target);
		});
	}
	await check('Familiengerät', 'Detailseiten der Finanzen → 403', async () => {
		const finance = detailRoutes.filter((r) => r.startsWith('/finanzen'));
		for (const route of finance) {
			expect(detailUrls[route], `${route}: keine Testdaten`);
			await checkDetailPage({ path: detailUrls[route], status: 403 });
		}
		return `${finance.length} Seiten`;
	});
	let kioskTodo = '';
	const shoppingPath = `/einkauf/${ids.shoppingList}`;
	// Kommentar zu #69 (Fehler aus #55): Platzhalter-ID des Geräts darf nirgends als Person landen.
	for (const [label, path, form] of [
		['Einkauf: Artikel hinzufügen', `${shoppingPath}?/add`, { name: 'Brot' }],
		['Einkauf: Artikel abhaken', `${shoppingPath}?/check`, { id: '[item]', checked: '1' }],
		['Einkauf: Haken zurücknehmen', `${shoppingPath}?/check`, { id: '[item]', checked: '0' }],
		['Einkauf: Vorschlag übernehmen', `${shoppingPath}?/suggest`, { articleId: '[article]' }],
		['Einkauf: Eintrag ändern', `${shoppingPath}?/update`, { id: '[item]', name: 'Hafermilch' }],
		['Einkauf: Eintrag löschen', `${shoppingPath}?/delete`, { id: '[item]' }],
		['Todo anlegen', '/todos/[list]?/add', { title: 'Gerät-Todo' }],
		['Essensplan: Text eintragen', '/essen/tag/2027-01-12?/setText', { text: 'Nudeln' }],
		['Essensplan: würfeln', '/essen?/random', { date: '2027-01-13' }]
	]) {
		await check('Familiengerät', `ohne „Wer bist du?“ erlaubt: ${label}`, async () => {
			expect(jar.has('device') && !jar.has('session'), 'nicht im Kioskmodus');
			const fill = (v) =>
				v
					.replace('[item]', ids.shoppingItem)
					.replace('[article]', ids.article)
					.replace('[list]', todoPath.split('/')[2]);
			const res = await request(fill(path), {
				form: Object.fromEntries(Object.entries(form).map(([k, v]) => [k, fill(v)])),
				headers: { accept: 'application/json', 'x-sveltekit-action': 'true' }
			});
			const body = await res.text();
			expect(res.status === 200, `Status ${res.status}`);
			// Actions antworten bei fetch immer mit 200; Fehler stehen im JSON.
			expect(/^\{"type":"(success|redirect)"/.test(body), body.slice(0, 200));
			if (label === 'Todo anlegen') kioskTodo = firstId(body, '"') ?? '';
		});
	}
	await check('Familiengerät', 'Gespeicherte Änderungen ohne Person sind sichtbar', async () => {
		const list = await (await request(shoppingPath)).text();
		expect(list.includes('Brot') && list.includes('Kaffee'), 'Artikel fehlen auf der Liste');
		const deleted = await request(`${shoppingPath}/eintrag/${ids.shoppingItem}`);
		expect(deleted.status === 404, `gelöschter Eintrag: Status ${deleted.status}`);
		const meals = await (await request('/essen/tag/2027-01-12')).text();
		expect(meals.includes('Nudeln'), 'Essensplan ohne Eintrag');
	});
	await check('Familiengerät', 'Todo-Übersicht zeigt alle Todos statt „Meine Todos“', async () => {
		const html = await (await request('/todos')).text();
		// Nur die Überschrift prüfen: Der Hilfetext auf der Seite nennt beide Bereiche.
		expect(
			/id="todos-heading"[^>]*>\s*(<!--.*?-->)*\s*Alle Todos/.test(html),
			'falsche Überschrift'
		);
		expect(html.includes('Gerät-Todo'), 'Todo ohne Zuständige fehlt');
	});
	await check('Familiengerät', 'ohne „Wer bist du?“: Einkauf abschließen → 409', async () => {
		const res = await request(`${shoppingPath}?/finish`, { form: { amount: '' } });
		expect(res.status === 409, `Status ${res.status}`);
	});
	await check(
		'Familiengerät',
		'Offline-Einkaufsabgleich ohne „Wer bist du?“ wird übernommen',
		async () => {
			const itemId = crypto.randomUUID();
			const at = Date.now();
			const res = await request('/api/einkauf/sync', {
				json: {
					version: 2,
					ops: [
						{
							id: crypto.randomUUID(),
							type: 'add',
							listId: ids.shoppingList,
							itemId,
							at,
							name: 'Butter',
							quantity: null
						},
						{
							id: crypto.randomUUID(),
							type: 'check',
							listId: ids.shoppingList,
							itemId,
							at: at + 1,
							checked: true
						}
					]
				}
			});
			expect(res.status === 200, `Status ${res.status}`);
			const { results } = await res.json();
			expect(
				results.length === 2 && results.every((r) => r.status === 'ok'),
				JSON.stringify(results)
			);
			expect((await (await request(shoppingPath)).text()).includes('Butter'), 'Butter fehlt');
		}
	);
	await check(
		'Familiengerät',
		'mit „Wer bist du?“: Todo abhaken wird der Person zugeordnet',
		async () => {
			expect(kioskTodo, 'kein Todo am Gerät angelegt');
			const path = `/todos/${todoPath.split('/')[2]}/${kioskTodo}`;
			jar.set('fp_actor', benId);
			const res = await request(`${path}?/toggle`, { form: { id: kioskTodo, done: '1' } });
			expect(res.status === 200, `Status ${res.status}`);
			expect(!jar.has('fp_actor'), 'Auswahl nach der Änderung nicht gelöscht');
			const html = await (await request(path)).text();
			expect(html.includes('Erledigt') && html.includes('von Ben'), 'nicht Ben zugeordnet');
			// Die Auswahl gilt nur für eine Änderung: die nächste braucht sie wieder.
			const again = await request(`${path}?/toggle`, { form: { id: kioskTodo, done: '0' } });
			expect(again.status === 409, `ohne neue Auswahl: Status ${again.status}`);
		}
	);
	for (const [method, path, redirect] of [
		['GET', '/einstellungen', '/'],
		['GET', '/einstellungen/personen', '/'],
		['GET', '/einstellungen/geraete', '/'],
		['GET', '/konto', '/'],
		['POST', '/einstellungen/personen/neu'],
		['POST', '/einstellungen/geraete?/signOutAll'],
		['POST', `/einstellungen/personen/${benId}?/delete`],
		['POST', '/konto?/setTheme']
	]) {
		const expected = method === 'GET' ? `Umleitung auf ${redirect}` : '403';
		await check('Familiengerät', `${method} ${path} → ${expected}`, async () => {
			expect(jar.has('device') && !jar.has('session'), 'nicht im Kioskmodus');
			if (method === 'GET') {
				const res = await request(path);
				const location = res.headers.get('location');
				expect(res.status === 303 && location === redirect, `${res.status} → ${location}`);
				return;
			}
			// Auch mit Auswahl einer Person (hier dem Admin) nicht.
			for (const actor of [null, personId]) {
				if (actor) jar.set('fp_actor', actor);
				const res = await request(path, { form: { theme: 'dark', name: 'x', adminPin: '1234' } });
				jar.delete('fp_actor');
				expect(res.status === 403, `${actor ? 'mit' : 'ohne'} Auswahl: Status ${res.status}`);
			}
		});
	}
	await check(
		'Finanzen',
		'Familiengerät mit „Wer bist du?“ = Elternteil: POST → 403 (nicht 409)',
		async () => {
			jar.set('fp_actor', personId);
			const res = await request('/finanzen', { form: { x: '1' } });
			jar.delete('fp_actor');
			expect(res.status === 403, `Status ${res.status}`);
		}
	);

	// --- PWA ---
	for (const file of [
		'/manifest.webmanifest',
		'/offline.html',
		'/service-worker.js',
		'/icons/badge-96.png'
	]) {
		await check('PWA', file, async () => {
			const res = await request(file, { auth: false });
			expect(res.status === 200, `Status ${res.status}`);
		});
	}
} finally {
	server.kill();
	rmSync(tmp, { recursive: true, force: true });
	const failed = results.filter((r) => !r.ok);
	if (failed.length) {
		exitCode = 1;
		console.log('\nServer-Ausgabe:\n' + serverLog.slice(-4000));
	}
	mkdirSync(join(ROOT, 'test-results'), { recursive: true });
	writeFileSync(RESULT_FILE, JSON.stringify({ results }, null, 2));
	console.log(`\n${results.length - failed.length}/${results.length} Prüfungen bestanden`);
}
process.exit(exitCode);

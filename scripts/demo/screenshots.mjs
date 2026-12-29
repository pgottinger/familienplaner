#!/usr/bin/env node
/**
 * Screenshots für die Website (Issue #164) mit der erfundenen Demo-Familie.
 *
 *   npm run build && npm run website:screenshots
 *
 * Ablauf: Demo-Datenbank anlegen (`fixture.mjs`), den Produktions-Build mit fester Uhr und
 * Google-Attrappe starten (`clock.mjs`), Anna anmelden und die Finanzen freigeben, dann im
 * headless Chrome (DevTools-Protokoll, ohne zusätzliche Abhängigkeit) jede Seite in Handy-,
 * Tablet- oder Desktopgröße aufnehmen. Die Bilder landen als JPEG in `website/img/`.
 *
 * Umgebungsvariablen: `DEMO_NOW` (Demo-Zeitpunkt, Standard Dienstag 16.03.2027, 7:40 Uhr),
 * `DEMO_PORT` (Server, Standard 3464), `DEMO_CDP_PORT` (Chrome, Standard 9531),
 * `CHROME` (Pfad zu Chrome/Chromium), `ONLY` (nur Bilder, deren Name das enthält).
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const ROOT = new URL('../..', import.meta.url).pathname;
const OUT = resolve(ROOT, 'website/img');
const DEMO_NOW = process.env.DEMO_NOW ?? '2027-03-16T06:40:00Z';
const PORT = Number(process.env.DEMO_PORT ?? 3464);
const CDP_PORT = Number(process.env.DEMO_CDP_PORT ?? 9531);
const ORIGIN = `http://localhost:${PORT}`;
const ONLY = process.env.ONLY ?? '';
const CHROME =
	process.env.CHROME ??
	[
		'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
		'/usr/bin/google-chrome',
		'/usr/bin/chromium',
		'/usr/bin/chromium-browser'
	].find((p) => existsSync(p));

if (!existsSync(resolve(ROOT, 'build/index.js'))) {
	console.error('Kein Produktions-Build gefunden – bitte zuerst `npm run build`.');
	process.exit(2);
}
if (!CHROME) {
	console.error('Chrome nicht gefunden – Pfad bitte in CHROME angeben.');
	process.exit(2);
}

const PHONE = { width: 390, height: 844, scale: 2, mobile: true };
const LANDSCAPE = { width: 844, height: 390, scale: 2, mobile: true };
const TABLET = { width: 1180, height: 820, scale: 1.5, mobile: true };
/** Großer Bildschirm, gleiche Bildgröße wie DESKTOP: für hohe Diagramme, von denen mehr ins Bild soll. */
const LARGE = { width: 1840, height: 1150, scale: 2160 / 1840, mobile: false };
const DESKTOP = { width: 1440, height: 900, scale: 1.5, mobile: false };

/**
 * Die Bilder der Website. `as`: 'anna' (Standard) oder 'kiosk' (Familiengerät);
 * `dark`: Dunkelmodus; `scrollTo`: CSS-Selektor, der vor der Aufnahme nach oben gescrollt wird;
 * `scrollText`: zur ersten Überschrift mit diesem Text scrollen.
 */
function shots(info) {
	return [
		{ name: 'start', path: '/', size: PHONE },
		{ name: 'start-desktop', path: '/', size: DESKTOP },
		{ name: 'kalender-plan', path: '/kalender', size: DESKTOP },
		{ name: 'kalender-monat', path: '/kalender?ansicht=monat', size: PHONE },
		{ name: 'kalender-liste', path: '/kalender?ansicht=liste', size: PHONE },
		{ name: 'termin-neu', path: '/kalender/neu', size: PHONE },
		{ name: 'todos', path: `/todos/${info.todoList}`, size: PHONE },
		{ name: 'einkauf', path: `/einkauf/${info.shoppingList}`, size: PHONE },
		{ name: 'einkauf-statistik', path: '/statistik/einkauf', size: PHONE },
		{ name: 'essen', path: '/essen', size: PHONE },
		{ name: 'essen-woche', path: '/essen', size: DESKTOP },
		{ name: 'rezept', path: `/essen/rezepte/${info.recipe}`, size: PHONE },
		{ name: 'aufgaben', path: '/aufgaben', size: PHONE },
		{ name: 'schule', path: '/schule', size: PHONE },
		{ name: 'sparen', path: `/sparen?kind=${info.persons.Tom}`, size: PHONE },
		{ name: 'finanzen', path: '/finanzen', size: DESKTOP },
		{ name: 'finanzen-konten', path: '/finanzen/konten', size: DESKTOP },
		{ name: 'finanzen-sparplan', path: `/finanzen/konten/${info.accounts.etf}`, size: DESKTOP },
		{
			name: 'finanzen-entnahme',
			path: `/finanzen/konten/${info.accounts.etf}`,
			size: DESKTOP,
			scrollText: 'Entnahmeplan'
		},
		{ name: 'finanzen-kredit', path: `/finanzen/kredite/${info.loan}`, size: DESKTOP },
		{
			name: 'finanzen-vorsorge',
			path: `/finanzen/konten/${info.pension.avd}/vorsorge`,
			size: DESKTOP
		},
		{ name: 'finanzen-plan', path: '/finanzen/plan', size: DESKTOP },
		{
			name: 'finanzen-geldfluss',
			path: '/finanzen/plan?ansicht=geldfluss',
			size: LARGE,
			scrollText: 'Geldfluss im Monat'
		},
		{
			name: 'finanzen-geldfluss-konto',
			path: `/finanzen/plan?ansicht=geldfluss&konto=${info.accounts.fixed}`,
			size: LARGE,
			scrollText: 'Geldfluss Fixkosten'
		},
		{ name: 'finanzen-rente', path: '/finanzen/rente', size: DESKTOP },
		{ name: 'finanzen-frueher', path: '/finanzen/rente/frueher', size: DESKTOP },
		{ name: 'statistik', path: '/statistik', size: PHONE },
		{ name: 'dunkel', path: '/kalender?ansicht=monat', size: PHONE, dark: true },
		{ name: 'querformat', path: '/kalender', size: LANDSCAPE },
		{ name: 'familiengeraet', path: '/', size: TABLET, as: 'kiosk' }
	];
}

// --- Hilfen ---------------------------------------------------------------------------

function run(args, env) {
	return new Promise((done, fail) => {
		const child = spawn(process.execPath, args, {
			cwd: ROOT,
			env: { ...process.env, ...env },
			stdio: 'inherit'
		});
		child.on('exit', (code) =>
			code === 0 ? done() : fail(new Error(`${args.join(' ')}: ${code}`))
		);
	});
}

async function waitFor(url, what) {
	for (let i = 0; i < 100; i++) {
		try {
			const res = await fetch(url);
			if (res.ok) return res;
		} catch {
			// noch nicht bereit
		}
		await sleep(200);
	}
	throw new Error(`${what} antwortet nicht (${url}).`);
}

/** Formular per HTTP absenden; gibt die gesetzten Cookies zurück. */
async function post(path, fields, cookie = '') {
	const res = await fetch(`${ORIGIN}${path}`, {
		method: 'POST',
		redirect: 'manual',
		headers: {
			origin: ORIGIN,
			cookie,
			'content-type': 'application/x-www-form-urlencoded'
		},
		body: new URLSearchParams(fields)
	});
	if (res.status >= 400) throw new Error(`POST ${path}: HTTP ${res.status}`);
	return res.headers.getSetCookie();
}

/** Minimaler Client für das DevTools-Protokoll über den eingebauten WebSocket. */
async function connect(wsUrl) {
	const ws = new WebSocket(wsUrl);
	await new Promise((done, fail) => {
		ws.onopen = done;
		ws.onerror = fail;
	});
	let id = 0;
	const pending = new Map();
	const listeners = new Map();
	ws.onmessage = (msg) => {
		const data = JSON.parse(msg.data);
		if (data.id && pending.has(data.id)) {
			const { done, fail } = pending.get(data.id);
			pending.delete(data.id);
			if (data.error) fail(new Error(`${data.error.message}`));
			else done(data.result);
		} else if (data.method) {
			for (const fn of listeners.get(data.method) ?? []) fn(data.params);
		}
	};
	return {
		send(method, params = {}) {
			return new Promise((done, fail) => {
				pending.set(++id, { done, fail });
				ws.send(JSON.stringify({ id, method, params }));
			});
		},
		once(method) {
			return new Promise((done) => {
				const fn = (params) => {
					listeners.set(
						method,
						(listeners.get(method) ?? []).filter((f) => f !== fn)
					);
					done(params);
				};
				listeners.set(method, [...(listeners.get(method) ?? []), fn]);
			});
		},
		close: () => ws.close()
	};
}

// --- Ablauf ---------------------------------------------------------------------------

const work = mkdtempSync(join(tmpdir(), 'familienplaner-demo-'));
const dbFile = join(work, 'demo.db');
const clock = ['--import', './scripts/demo/clock.mjs'];
let server;
let chrome;
try {
	await run([...clock, 'scripts/demo/fixture.mjs', dbFile], { DEMO_NOW });
	const info = JSON.parse(readFileSync(`${dbFile}.json`, 'utf8'));

	server = spawn(process.execPath, [...clock, 'build'], {
		cwd: ROOT,
		env: {
			...process.env,
			NODE_ENV: 'production',
			PORT: String(PORT),
			ORIGIN,
			DATABASE_URL: dbFile,
			MIGRATIONS_DIR: 'drizzle',
			DEMO_NOW,
			DEMO_FAKE_GOOGLE: '1'
		},
		stdio: ['ignore', 'ignore', 'inherit']
	});
	await waitFor(`${ORIGIN}/healthz`, 'Server');

	const cookieValue = (cookies, name) =>
		cookies
			.find((c) => c.startsWith(`${name}=`))
			?.split(';')[0]
			.slice(name.length + 1);
	const session = cookieValue(
		await post('/login', { personId: info.persons.Anna, pin: '1234' }),
		'session'
	);
	if (!session) throw new Error('Anmeldung fehlgeschlagen.');
	await post(
		'/finanzen/freigabe?/unlock',
		{ pin: '1234', redirectTo: '/finanzen' },
		`session=${session}`
	);
	// Kalender einmal abgleichen lassen (Google-Attrappe), bevor fotografiert wird.
	await fetch(`${ORIGIN}/kalender`, { headers: { cookie: `session=${session}` } });
	await sleep(1500);

	chrome = spawn(
		CHROME,
		[
			'--headless=new',
			`--remote-debugging-port=${CDP_PORT}`,
			`--user-data-dir=${join(work, 'chrome')}`,
			'--no-first-run',
			'--no-default-browser-check',
			'--hide-scrollbars',
			'--lang=de-DE',
			'about:blank'
		],
		{ stdio: 'ignore' }
	);
	const version = await (
		await waitFor(`http://127.0.0.1:${CDP_PORT}/json/version`, 'Chrome')
	).json();
	if (!/Headless/i.test(version['User-Agent'] ?? version.Browser ?? '')) {
		throw new Error(`Port ${CDP_PORT} gehört nicht zum eigenen headless Chrome.`);
	}
	const targets = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json();
	const page = await connect(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
	await page.send('Page.enable');
	await page.send('Network.enable');
	await page.send('Emulation.setTimezoneOverride', { timezoneId: 'Europe/Berlin' });
	await page.send('Emulation.setLocaleOverride', { locale: 'de-DE' });
	// Dieselbe Demo-Uhr im Browser wie auf dem Server.
	// SvelteKit merkt sich Scrollpositionen je Zeitstempel; mit der gestellten Uhr wiederholen sich
	// diese, und eine Seite übernähme die Position einer früheren. Deshalb vorher leeren.
	await page.send('Page.addScriptToEvaluateOnNewDocument', {
		source: `(() => {
			try { sessionStorage.clear(); } catch { /* about:blank hat keinen Speicher */ }
			const RealDate = Date;
			const offset = ${Date.parse(DEMO_NOW)} - RealDate.now();
			class DemoDate extends RealDate {
				constructor(...a) { if (a.length === 0) super(RealDate.now() + offset); else super(...a); }
				static now() { return RealDate.now() + offset; }
			}
			globalThis.Date = DemoDate;
		})();`
	});

	mkdirSync(OUT, { recursive: true });
	for (const shot of shots(info)) {
		if (ONLY && !shot.name.includes(ONLY)) continue;
		const { width, height, scale, mobile } = shot.size;
		await page.send('Emulation.setDeviceMetricsOverride', {
			width,
			height,
			deviceScaleFactor: scale,
			mobile,
			screenOrientation: {
				type: width > height ? 'landscapePrimary' : 'portraitPrimary',
				angle: width > height ? 90 : 0
			}
		});
		await page.send('Emulation.setTouchEmulationEnabled', { enabled: mobile });
		await page.send('Emulation.setEmulatedMedia', {
			features: [{ name: 'prefers-color-scheme', value: shot.dark ? 'dark' : 'light' }]
		});
		await page.send('Network.clearBrowserCookies');
		await page.send('Network.setCookie', {
			name: shot.as === 'kiosk' ? 'device' : 'session',
			value: shot.as === 'kiosk' ? info.deviceToken : session,
			url: ORIGIN,
			httpOnly: true
		});
		const loaded = page.once('Page.loadEventFired');
		await page.send('Page.navigate', { url: `${ORIGIN}${shot.path}` });
		await loaded;
		await sleep(1200);
		if (shot.scrollText) {
			// Zur ersten Überschrift mit diesem Text scrollen (etwas Luft darüber lassen).
			await page.send('Runtime.evaluate', {
				expression: `(() => {
					const h = [...document.querySelectorAll('h1,h2,h3')].find((e) => e.textContent.includes(${JSON.stringify(shot.scrollText)}));
					if (h) scrollTo(0, h.getBoundingClientRect().top + scrollY - 90);
				})()`
			});
			await sleep(400);
		}
		if (shot.scrollTo) {
			await page.send('Runtime.evaluate', {
				expression: `document.querySelector(${JSON.stringify(shot.scrollTo)})?.scrollIntoView()`
			});
			await sleep(300);
		}
		const { data } = await page.send('Page.captureScreenshot', { format: 'jpeg', quality: 82 });
		writeFileSync(join(OUT, `${shot.name}.jpg`), Buffer.from(data, 'base64'));
		console.log(`[demo] ${shot.name}.jpg`);
	}
	page.close();
} finally {
	chrome?.kill();
	server?.kill();
	await sleep(300);
	rmSync(work, { recursive: true, force: true });
}

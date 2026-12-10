// Service Worker des Familienplaners.
//
// Strategie:
// - Build-Dateien (`immutable`, mit Hash im Namen) und Dateien aus `static/` werden beim
//   Installieren vorab gecacht und danach direkt aus dem Cache geliefert (cache-first).
// - Seitenaufrufe gehen zuerst ans Netz. Ohne Netz:
//   - Einkaufslisten (`/einkauf/<id>`), die auf diesem Gerät schon online offen waren,
//     kommen aus dem Seiten-Cache (letzter Stand; die Seite legt darüber den neueren
//     Stand aus IndexedDB und die noch nicht übertragenen Änderungen).
//   - `/einkauf` leitet auf die zuletzt benutzte Liste um, falls sie offline verfügbar ist.
//   - Alles andere zeigt die Offline-Seite (mit Links zu den offline verfügbaren Listen).
//   Gecacht werden NUR Einkaufslisten – andere Bereiche bleiben offline „Keine Verbindung“.
// - Daten-Requests der Einkaufslisten (`__data.json`) ebenso network-first mit Fallback.
// - Background Sync (`einkauf-sync`) überträgt die Offline-Warteschlange.
// - Formulare/POST, API und fremde Origins laufen unverändert vorbei.
import { self } from '$app/service-worker';
import { assets, immutable } from '$app/manifest';
import { version } from '$app/env';
import { metaGet, PAGES_CACHE } from '../lib/shopping/offline-db.ts';
import { flushOutbox, SYNC_TAG } from '../lib/shopping/sync-core.ts';

const CACHE = `familienplaner-${version}`;
/** Seiten-Cache gehört zu diesem Build (die HTML verweist auf dessen Skripte). */
const PAGES_VERSION_KEY = '/__version__';

// Die Pfade aus $app/manifest sind relativ zum Basis-Pfad (z. B. `_app/immutable/…`).
// Der Service Worker liegt selbst im Basis-Pfad, daher lösen wir relativ zu ihm auf.
const toPathname = (path: string) => new URL(path, self.location.href).pathname;

const OFFLINE_URL = toPathname('offline.html');
const LIST_PAGE = /^\/einkauf\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LIST_DATA = /^(\/einkauf\/[0-9a-f-]{36})\/__data\.json$/i;
/** Bei schlechtem Empfang nicht ewig warten, wenn ein gecachter Stand da ist. */
const SLOW_NETWORK_MS = 4000;

// Was aus static/ vorab gecacht wird (keine Dateien für Suchmaschinen o. Ä.).
const staticFiles = assets.map((a) => a.path).filter((path) => path !== 'robots.txt');
const precache = [...immutable.map((f) => f.path), ...staticFiles].map(toPathname);
const precacheSet = new Set(precache);

self.addEventListener('install', (event) => {
	event.waitUntil(
		(async () => {
			const cache = await caches.open(CACHE);
			await cache.addAll(precache);
			await self.skipWaiting();
		})()
	);
});

self.addEventListener('activate', (event) => {
	event.waitUntil(
		(async () => {
			for (const key of await caches.keys()) {
				if (key !== CACHE && key !== PAGES_CACHE) await caches.delete(key);
			}
			// Gecachte Seiten eines älteren Builds verweisen auf nicht mehr vorhandene Skripte.
			if (await caches.has(PAGES_CACHE)) {
				const stamp = await (await caches.open(PAGES_CACHE)).match(PAGES_VERSION_KEY);
				if (!stamp || (await stamp.text()) !== version) await caches.delete(PAGES_CACHE);
			}
			await self.clients.claim();
		})()
	);
});

/** Netz zuerst; bei Fehler `null`. Mit `fallbackAfter` wird nach so vielen ms aufgegeben. */
async function fromNetwork(request: Request, fallbackAfter?: number): Promise<Response | null> {
	const network = fetch(request).catch(() => null);
	if (fallbackAfter === undefined) return network;
	const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), fallbackAfter));
	return Promise.race([network, timeout]);
}

/** Speichert erfolgreiche Antworten (nur Einkaufslisten) im Seiten-Cache. */
async function remember(key: string, response: Response, expectedPath: string) {
	if (!response.ok || response.type !== 'basic') return;
	// Weiterleitung (z. B. auf /login) nicht unter der Listenadresse speichern.
	if (new URL(response.url).pathname !== expectedPath) return;
	const cache = await caches.open(PAGES_CACHE);
	await cache.put(key, response);
	await cache.put(PAGES_VERSION_KEY, new Response(version));
}

function offlinePage(): Promise<Response> {
	return caches.match(OFFLINE_URL).then(
		(r) =>
			r ??
			new Response('Keine Verbindung', {
				status: 503,
				headers: { 'content-type': 'text/plain; charset=utf-8' }
			})
	);
}

async function handleNavigation(request: Request, url: URL): Promise<Response> {
	const isList = LIST_PAGE.test(url.pathname) && url.search === '';
	const cached = isList ? await caches.match(url.pathname, { cacheName: PAGES_CACHE }) : undefined;

	const networkPromise = fetch(request);
	if (isList) {
		// Antwort im Hintergrund speichern, auch wenn wir schon den Cache geliefert haben.
		networkPromise.then((r) => remember(url.pathname, r.clone(), url.pathname)).catch(() => {});
	}
	const network = await Promise.race([
		networkPromise.catch(() => null),
		cached
			? new Promise<null>((resolve) => setTimeout(() => resolve(null), SLOW_NETWORK_MS))
			: new Promise<never>(() => {})
	]);
	if (network) return network;
	if (cached) return cached;

	// `/einkauf` ohne Netz: zuletzt benutzte Liste, falls offline verfügbar.
	if (url.pathname === '/einkauf') {
		try {
			const last = await metaGet<string>('lastListId');
			if (last && (await caches.match(`/einkauf/${last}`, { cacheName: PAGES_CACHE }))) {
				return Response.redirect(`/einkauf/${last}`, 302);
			}
		} catch {
			// IndexedDB nicht verfügbar
		}
	}
	return offlinePage();
}

/**
 * Daten einer Einkaufsliste (`__data.json`). Ohne Netz:
 * - Neuladen der gerade offenen Liste (z. B. Live-Abgleich): „nichts geändert“
 *   melden, damit SvelteKit den aktuellen Stand behält statt eine Fehlerseite zu zeigen.
 * - Wechsel zu einer anderen Liste: zuletzt gespeicherte Daten, sonst Fehler.
 */
async function handleListData(event: FetchEvent, pagePath: string): Promise<Response> {
	const { request } = event;
	const key = `${pagePath}/__data.json`;
	const cached = await caches.match(key, { cacheName: PAGES_CACHE });
	const network = await fromNetwork(request, cached ? SLOW_NETWORK_MS : undefined);
	if (network) {
		if (network.ok) void remember(key, network.clone(), new URL(request.url).pathname);
		return network;
	}
	const client = event.clientId ? await self.clients.get(event.clientId) : undefined;
	if (client && new URL(client.url).pathname === pagePath) {
		// Leere Knotenliste = alle Knoten „skip“ → SvelteKit behält die vorhandenen Daten.
		return new Response(JSON.stringify({ type: 'data', nodes: [] }), {
			headers: { 'content-type': 'application/json' }
		});
	}
	return cached ?? Response.error();
}

self.addEventListener('fetch', (event) => {
	const { request } = event;
	if (request.method !== 'GET') return;

	const url = new URL(request.url);
	if (url.origin !== self.location.origin) return;

	if (request.mode === 'navigate') {
		event.respondWith(handleNavigation(request, url));
		return;
	}

	const data = LIST_DATA.exec(url.pathname);
	if (data) {
		event.respondWith(handleListData(event, data[1]));
		return;
	}

	// Vorab gecachte Build- und statische Dateien: cache-first.
	if (precacheSet.has(url.pathname)) {
		event.respondWith(
			(async () => {
				const cached = await caches.match(url.pathname);
				return cached ?? fetch(request);
			})()
		);
	}

	// Alles andere: nicht abfangen, Browser lädt normal übers Netz.
});

// Seite bittet darum, die gerade (online) geöffnete Liste für offline zu speichern –
// z. B. beim allerersten Besuch, bevor dieser Service Worker die Seite kontrollierte.
self.addEventListener('message', (event) => {
	const data = event.data as { type?: string; path?: string } | null;
	if (data?.type === 'cache-list-page' && data.path && LIST_PAGE.test(data.path)) {
		const path = data.path;
		event.waitUntil(
			fetch(path, { credentials: 'same-origin' })
				.then((r) => remember(path, r, path))
				.catch(() => {})
		);
	}
});

// Background Sync: Warteschlange übertragen, sobald der Browser wieder Netz meldet.
interface SyncEvent extends ExtendableEvent {
	readonly tag: string;
}

self.addEventListener('sync', ((event: SyncEvent) => {
	if (event.tag !== SYNC_TAG) return;
	event.waitUntil(
		(async () => {
			const outcome = await flushOutbox();
			if (outcome.sent > 0) {
				for (const client of await self.clients.matchAll({ type: 'window' })) {
					client.postMessage({ type: 'einkauf-synced', listIds: outcome.listIds });
				}
			}
			// Ohne Netz: Fehler werfen, damit der Browser später erneut versucht.
			if (outcome.status === 'offline') throw new Error('offline');
		})()
	);
}) as EventListener);

// Service Worker des Familienplaners.
//
// Strategie:
// - Build-Dateien (`immutable`, mit Hash im Namen) und Dateien aus `static/` werden beim
//   Installieren vorab gecacht und danach direkt aus dem Cache geliefert (cache-first).
// - Seitenaufrufe gehen zuerst ans Netz. Ohne Netz:
//   - Offline-Seiten kommen aus dem Seiten-Cache (letzter Stand): die Startseite `/`,
//     die Listenübersicht `/einkauf` und die Einkaufslisten `/einkauf/<id>` (die Liste
//     legt darüber den neueren Stand aus IndexedDB und die nicht übertragenen Änderungen).
//     Die Startseite lässt beim Öffnen alle Einkaufslisten vorab speichern (Issue #32).
//   - `/einkauf` ohne gespeicherten Stand leitet auf die zuletzt benutzte Liste um.
//   - Alles andere zeigt die Offline-Seite („offline nicht verfügbar“, Zur Startseite).
// - Daten-Requests (`__data.json`) der Offline-Seiten ebenso network-first mit Fallback;
//   für alle anderen Seiten ohne Netz 503, die Fehlerseite zeigt dann „offline nicht
//   verfügbar“.
// - Background Sync (`einkauf-sync`) überträgt die Offline-Warteschlange.
// - Push-Nachrichten (Issue #234) anzeigen und beim Antippen die Seite öffnen.
// - Formulare/POST, API und fremde Origins laufen unverändert vorbei.
import { self } from '$app/service-worker';
import { assets, immutable } from '$app/manifest';
import { version } from '$app/env';
import { metaGet, PAGES_CACHE } from '../lib/shopping/offline-db.ts';
import { flushOutbox, SYNC_TAG } from '../lib/shopping/sync-core.ts';
import { decodeMessage } from '../lib/push/message.ts';
// Entscheidungen (welche Anfrage wie, was in den Cache darf) liegen getestet in sw-rules.ts.
import {
	dataKey,
	isCacheableResponse,
	isCompleteData,
	isObsoleteCache,
	isStalePagesCache,
	pagesToCache,
	precachePaths,
	routeRequest,
	shouldRetrySync
} from '../lib/shopping/sw-rules.ts';

const CACHE = `familienplaner-${version}`;
/** Seiten-Cache gehört zu diesem Build (die HTML verweist auf dessen Skripte). */
const PAGES_VERSION_KEY = '/__version__';

// Die Pfade aus $app/manifest sind relativ zum Basis-Pfad (z. B. `_app/immutable/…`).
// Der Service Worker liegt selbst im Basis-Pfad, daher lösen wir relativ zu ihm auf.
const toPathname = (path: string) => new URL(path, self.location.href).pathname;

const OFFLINE_URL = toPathname('offline.html');
/** Bei schlechtem Empfang nicht ewig warten, wenn ein gecachter Stand da ist. */
const SLOW_NETWORK_MS = 4000;

const precache = precachePaths(
	immutable.map((f) => f.path),
	assets.map((a) => a.path),
	toPathname
);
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
				if (isObsoleteCache(key, CACHE, PAGES_CACHE)) await caches.delete(key);
			}
			// Gecachte Seiten eines älteren Builds verweisen auf nicht mehr vorhandene Skripte.
			if (await caches.has(PAGES_CACHE)) {
				const stamp = await (await caches.open(PAGES_CACHE)).match(PAGES_VERSION_KEY);
				if (isStalePagesCache(stamp ? await stamp.text() : null, version)) {
					await caches.delete(PAGES_CACHE);
				}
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

/** Speichert erfolgreiche Antworten (nur Offline-Seiten) im Seiten-Cache. */
async function remember(key: string, response: Response, expectedPath: string) {
	// Nur erfolgreiche eigene Antworten, keine Weiterleitung (z. B. auf /login).
	if (!isCacheableResponse(response, expectedPath)) return;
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

async function handleNavigation(request: Request, url: URL, isList: boolean): Promise<Response> {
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
 * Daten einer Offline-Seite (`__data.json`). Ohne Netz:
 * - zuletzt gespeicherter (vollständiger) Stand, falls vorhanden;
 * - sonst beim Neuladen der gerade offenen Seite (z. B. Live-Abgleich) „nichts
 *   geändert“, damit SvelteKit den aktuellen Stand behält statt eine Fehlerseite zu
 *   zeigen; bei einem Seitenwechsel 503.
 * Der gespeicherte Stand hat Vorrang, weil `client.url` nach Seitenwechseln innerhalb
 * der App (pushState) nicht verlässlich die angezeigte Seite nennt – „nichts geändert“
 * für eine noch nicht geladene Seite ließe sie ohne Daten abstürzen. Einkaufslisten
 * legen ohnehin den neueren Stand aus IndexedDB darüber.
 */
async function handleOfflineData(event: FetchEvent, pagePath: string): Promise<Response> {
	const { request } = event;
	const key = dataKey(pagePath);
	const cached = await caches.match(key, { cacheName: PAGES_CACHE });
	const network = await fromNetwork(request, cached ? SLOW_NETWORK_MS : undefined);
	if (network) {
		const url = new URL(request.url);
		if (network.ok && isCompleteData(url)) void remember(key, network.clone(), url.pathname);
		return network;
	}
	if (cached) return cached;
	const client = event.clientId ? await self.clients.get(event.clientId) : undefined;
	if (client && new URL(client.url).pathname === pagePath) {
		// Leere Knotenliste = alle Knoten „skip“ → SvelteKit behält die vorhandenen Daten.
		return new Response(JSON.stringify({ type: 'data', nodes: [] }), {
			headers: { 'content-type': 'application/json' }
		});
	}
	return offlineData();
}

/** Daten einer Seite, die es offline nicht gibt: 503 → Fehlerseite „offline nicht verfügbar“. */
function offlineData(): Response {
	return new Response('Offline nicht verfügbar', {
		status: 503,
		headers: { 'content-type': 'text/plain; charset=utf-8' }
	});
}

/** Daten aller anderen Seiten: unverändert übers Netz, ohne Netz 503 statt Netzwerkfehler. */
async function handleOtherData(request: Request): Promise<Response> {
	return (await fromNetwork(request)) ?? offlineData();
}

self.addEventListener('fetch', (event) => {
	const { request } = event;
	const route = routeRequest(request, self.location.origin, precacheSet);
	switch (route.kind) {
		case 'navigate':
			event.respondWith(handleNavigation(request, new URL(request.url), route.offline));
			return;
		case 'offline-data':
			event.respondWith(handleOfflineData(event, route.page));
			return;
		case 'other-data':
			event.respondWith(handleOtherData(request));
			return;
		case 'precache': {
			// Vorab gecachte Build- und statische Dateien: cache-first.
			const { pathname } = new URL(request.url);
			event.respondWith(
				(async () => {
					const cached = await caches.match(pathname);
					return cached ?? fetch(request);
				})()
			);
			return;
		}
		case 'ignore':
			// POST, API, fremde Origins, alles andere: nicht abfangen, Browser lädt normal.
			return;
	}
});

/** Seite und Daten einer Offline-Seite übers Netz holen und speichern. */
async function cachePage(path: string): Promise<void> {
	const key = dataKey(path);
	await Promise.all([
		fetch(path, { credentials: 'same-origin' }).then((r) => remember(path, r, path)),
		fetch(key, { credentials: 'same-origin' }).then((r) => remember(key, r, key))
	]).catch(() => {});
}

// Seiten bitten darum, Offline-Seiten zu speichern:
// - `cache-list-page`: die gerade (online) geöffnete Liste – z. B. beim allerersten
//   Besuch, bevor dieser Service Worker die Seite kontrollierte;
// - `cache-pages`: mehrere auf einmal (die Startseite: sich selbst und alle Listen).
self.addEventListener('message', (event) => {
	const allowed = pagesToCache(event.data);
	if (allowed.length > 0) event.waitUntil(Promise.all(allowed.map(cachePage)));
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
			// Ohne Netz oder bei vorübergehendem Serverfehler: Fehler werfen, damit der
			// Browser später erneut versucht.
			if (shouldRetrySync(outcome.status)) {
				throw new Error(outcome.status);
			}
		})()
	);
}) as EventListener);

// Push: jede Nachricht sichtbar anzeigen – Safari entzieht sonst die Erlaubnis.
self.addEventListener('push', (event) => {
	const message = decodeMessage(event.data?.text(), self.location.origin);
	event.waitUntil(
		self.registration.showNotification(message.title, {
			body: message.body,
			lang: 'de',
			icon: toPathname('icons/icon-192.png'),
			// Android zeigt davon nur die Form (Statusleiste); Vorlage: icons/badge.svg.
			badge: toPathname('icons/badge-96.png'),
			data: { path: message.path },
			...(message.tag ? { tag: message.tag } : {})
		})
	);
});

// Antippen: ein Fenster, das die Seite schon zeigt, nach vorn holen, sonst öffnen. Andere Fenster
// bleiben, wie sie sind – dort könnte ein halb ausgefülltes Formular stehen.
self.addEventListener('notificationclick', (event) => {
	event.notification.close();
	const path = (event.notification.data as { path?: string } | null)?.path ?? '/';
	event.waitUntil(
		(async () => {
			const windows = await self.clients.matchAll({ type: 'window' });
			const open = windows.find((client) => {
				const { pathname, search } = new URL(client.url);
				return pathname + search === path;
			});
			await (open ? open.focus() : self.clients.openWindow(path));
		})()
	);
});

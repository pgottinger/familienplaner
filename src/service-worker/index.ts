// Service Worker des Familienplaners.
//
// Strategie:
// - Build-Dateien (`immutable`, mit Hash im Namen) und Dateien aus `static/` werden beim
//   Installieren vorab gecacht und danach direkt aus dem Cache geliefert (cache-first).
// - Seitenaufrufe (Navigationen) gehen immer zuerst ans Netz; nur wenn das Netz fehlt,
//   erscheint die Offline-Seite. Seiten selbst werden NICHT gecacht, weil sie persönliche
//   Daten der angemeldeten Person enthalten.
// - Alles andere (Formulare/POST, Daten-Requests `__data.json`, API, fremde Origins) läuft
//   unverändert am Service Worker vorbei.
import { self } from '$app/service-worker';
import { assets, immutable } from '$app/manifest';
import { version } from '$app/env';

const CACHE = `familienplaner-${version}`;

// Die Pfade aus $app/manifest sind relativ zum Basis-Pfad (z. B. `_app/immutable/…`).
// Der Service Worker liegt selbst im Basis-Pfad, daher lösen wir relativ zu ihm auf.
const toPathname = (path: string) => new URL(path, self.location.href).pathname;

const OFFLINE_URL = toPathname('offline.html');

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
				if (key !== CACHE) await caches.delete(key);
			}
			await self.clients.claim();
		})()
	);
});

self.addEventListener('fetch', (event) => {
	const { request } = event;
	if (request.method !== 'GET') return;

	const url = new URL(request.url);
	if (url.origin !== self.location.origin) return;

	// Seitenaufruf: network-first, bei fehlendem Netz die Offline-Seite.
	if (request.mode === 'navigate') {
		event.respondWith(
			(async () => {
				try {
					return await fetch(request);
				} catch {
					const offline = await caches.match(OFFLINE_URL);
					return (
						offline ??
						new Response('Keine Verbindung', {
							status: 503,
							headers: { 'content-type': 'text/plain; charset=utf-8' }
						})
					);
				}
			})()
		);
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

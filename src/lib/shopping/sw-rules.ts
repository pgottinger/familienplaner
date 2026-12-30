/**
 * Reine Entscheidungen des Service Workers (`src/service-worker/index.ts`): welche
 * Anfragen er wie behandelt, was in den Seiten-Cache darf und wann Background Sync
 * erneut versucht. Ohne Browser-APIs, damit sie mit Vitest testbar sind (Issue #71).
 */

import { DEMO_HEADER } from '../demo.ts';

const LIST_PAGE = /^\/einkauf\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Seiten, deren letzter Stand offline verfügbar ist. */
export const isOfflinePage = (path: string) =>
	path === '/' || path === '/einkauf' || LIST_PAGE.test(path);

/** `__data.json` einer Seite → Pfad der Seite (`/__data.json` gehört zu `/`). */
export function dataPagePath(pathname: string): string | null {
	if (!pathname.endsWith('/__data.json')) return null;
	return pathname.slice(0, -'/__data.json'.length) || '/';
}

/**
 * Enthält die Antwort die Daten aller Knoten (Layout und Seite)? SvelteKit lässt
 * bereits geladene Knoten weg (`x-sveltekit-invalidated` mit `0`); so ein Teilstand
 * taugt offline nicht für einen späteren Seitenwechsel (dann fehlt das Layout).
 */
export function isCompleteData(url: URL): boolean {
	const invalidated = url.searchParams.get('x-sveltekit-invalidated');
	return invalidated === null || /^1*$/.test(invalidated);
}

/** Cache-Schlüssel der Daten einer Seite. */
export const dataKey = (page: string) => (page === '/' ? '/__data.json' : `${page}/__data.json`);

/**
 * Was beim Installieren vorab gecacht wird: Build-Dateien und Dateien aus `static/`
 * (keine Dateien für Suchmaschinen o. Ä.), als Pfadnamen.
 */
export function precachePaths(
	immutablePaths: readonly string[],
	assetPaths: readonly string[],
	toPathname: (path: string) => string
): string[] {
	const staticFiles = assetPaths.filter((path) => path !== 'robots.txt');
	return [...immutablePaths, ...staticFiles].map(toPathname);
}

/** Caches, die beim Aktivieren gelöscht werden (ältere Builds). */
export const isObsoleteCache = (key: string, current: string, pagesCache: string) =>
	key !== current && key !== pagesCache;

/**
 * Gehört der Seiten-Cache zu einem anderen Build? Gecachte Seiten eines älteren
 * Builds verweisen auf nicht mehr vorhandene Skripte. `stamp`: gespeicherte Version
 * (`null`, wenn keine gespeichert ist).
 */
export const isStalePagesCache = (stamp: string | null, version: string) =>
	stamp === null || stamp !== version;

/**
 * Darf eine Antwort im Seiten-Cache gespeichert werden? Nur erfolgreiche eigene
 * Antworten, keine Weiterleitung (z. B. auf /login) unter der Listenadresse und nichts aus
 * dem Demo-Modus – sonst erschiene es später als eigener Stand (Issue #222).
 */
export function isCacheableResponse(
	response: Pick<Response, 'ok' | 'type' | 'url' | 'headers'>,
	expectedPath: string
): boolean {
	if (!response.ok || response.type !== 'basic') return false;
	if (response.headers.has(DEMO_HEADER)) return false;
	return new URL(response.url).pathname === expectedPath;
}

/**
 * Wie der Service Worker eine Anfrage behandelt:
 * - `ignore`: nicht abfangen (POST, API, fremde Origins, alles Unbekannte)
 * - `navigate`: Seitenaufruf, network-first; `offline` = letzter Stand im Seiten-Cache
 * - `offline-data`: `__data.json` einer Offline-Seite, network-first mit Fallback
 * - `other-data`: `__data.json` anderer Seiten, ohne Netz 503
 * - `precache`: vorab gecachte Build- oder statische Datei, cache-first
 */
export type FetchRoute =
	| { kind: 'ignore' }
	| { kind: 'navigate'; offline: boolean }
	| { kind: 'offline-data'; page: string }
	| { kind: 'other-data' }
	| { kind: 'precache' };

export function routeRequest(
	request: Pick<Request, 'method' | 'mode' | 'url'>,
	origin: string,
	precache: ReadonlySet<string>
): FetchRoute {
	if (request.method !== 'GET') return { kind: 'ignore' };
	const url = new URL(request.url);
	if (url.origin !== origin) return { kind: 'ignore' };
	if (request.mode === 'navigate') {
		return { kind: 'navigate', offline: isOfflinePage(url.pathname) && url.search === '' };
	}
	const page = dataPagePath(url.pathname);
	if (page !== null) {
		return isOfflinePage(page) ? { kind: 'offline-data', page } : { kind: 'other-data' };
	}
	if (precache.has(url.pathname)) return { kind: 'precache' };
	return { kind: 'ignore' };
}

/** Höchstens so viele Seiten speichert eine Nachricht auf einmal. */
export const MAX_CACHE_PAGES = 50;

/**
 * Seiten, die eine Nachricht an den Service Worker speichern lassen will:
 * - `cache-list-page`: die gerade (online) geöffnete Liste;
 * - `cache-pages`: mehrere auf einmal (die Startseite: sich selbst und alle Listen).
 * Nur Offline-Seiten, höchstens `MAX_CACHE_PAGES`.
 */
export function pagesToCache(message: unknown): string[] {
	const data = message as { type?: string; path?: string; paths?: unknown[] } | null;
	const paths =
		data?.type === 'cache-list-page' && data.path
			? [data.path]
			: data?.type === 'cache-pages' && Array.isArray(data.paths)
				? data.paths
				: [];
	return paths
		.filter((p): p is string => typeof p === 'string' && isOfflinePage(p))
		.slice(0, MAX_CACHE_PAGES);
}

/**
 * Soll der Browser den Background Sync später wiederholen? Ohne Netz oder bei
 * vorübergehendem Serverfehler ja (der Service Worker wirft dann einen Fehler).
 */
export const shouldRetrySync = (status: string) => status === 'offline' || status === 'retry';

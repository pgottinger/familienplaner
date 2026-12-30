import { describe, expect, it } from 'vitest';
import {
	dataKey,
	dataPagePath,
	isCacheableResponse,
	isCompleteData,
	isObsoleteCache,
	isOfflinePage,
	isStalePagesCache,
	MAX_CACHE_PAGES,
	pagesToCache,
	precachePaths,
	routeRequest,
	shouldRetrySync
} from './sw-rules.ts';

const ORIGIN = 'https://pi.example.ts.net';
const LIST = '/einkauf/0f8fad5b-d9cb-469f-a165-70867728950e';

describe('Offline-Seiten', () => {
	it('Startseite, Listenübersicht und Einkaufslisten sind offline verfügbar', () => {
		expect(isOfflinePage('/')).toBe(true);
		expect(isOfflinePage('/einkauf')).toBe(true);
		expect(isOfflinePage(LIST)).toBe(true);
		expect(isOfflinePage(LIST.toUpperCase().replace('/EINKAUF', '/einkauf'))).toBe(true);
	});

	it('andere Seiten und keine gültige Listen-ID sind es nicht', () => {
		for (const path of [
			'/kalender',
			'/einkauf/',
			'/einkauf/neu',
			'/einkauf/123',
			`${LIST}/bearbeiten`,
			`/x${LIST}`,
			''
		]) {
			expect(isOfflinePage(path), path).toBe(false);
		}
	});
});

describe('Daten-Requests (__data.json)', () => {
	it('ordnet die Daten ihrer Seite zu, /__data.json gehört zur Startseite', () => {
		expect(dataPagePath('/__data.json')).toBe('/');
		expect(dataPagePath('/einkauf/__data.json')).toBe('/einkauf');
		expect(dataPagePath(`${LIST}/__data.json`)).toBe(LIST);
	});

	it('andere Pfade sind keine Daten-Requests', () => {
		expect(dataPagePath('/einkauf')).toBeNull();
		expect(dataPagePath('/einkauf__data.json')).toBeNull();
		expect(dataPagePath('/__data.json/x')).toBeNull();
	});

	it('Cache-Schlüssel ist die Umkehrung von dataPagePath', () => {
		for (const page of ['/', '/einkauf', LIST]) expect(dataPagePath(dataKey(page))).toBe(page);
		expect(dataKey('/')).toBe('/__data.json');
		expect(dataKey('/einkauf')).toBe('/einkauf/__data.json');
	});

	it('nur vollständige Daten (alle Knoten neu geladen) taugen für den Seiten-Cache', () => {
		const url = (query: string) => new URL(`${ORIGIN}/einkauf/__data.json${query}`);
		expect(isCompleteData(url(''))).toBe(true);
		expect(isCompleteData(url('?x-sveltekit-invalidated=11'))).toBe(true);
		expect(isCompleteData(url('?x-sveltekit-invalidated='))).toBe(true);
		expect(isCompleteData(url('?x-sveltekit-invalidated=01'))).toBe(false);
		expect(isCompleteData(url('?x-sveltekit-invalidated=10'))).toBe(false);
	});
});

describe('routeRequest: wie der Service Worker eine Anfrage behandelt', () => {
	const precache = new Set(['/_app/immutable/entry/start.abc.js', '/offline.html']);
	const route = (path: string, init: { method?: string; mode?: RequestMode } = {}) =>
		routeRequest(
			{ method: init.method ?? 'GET', mode: init.mode ?? 'cors', url: `${ORIGIN}${path}` },
			ORIGIN,
			precache
		);

	it('Formulare (POST) und fremde Origins laufen unverändert vorbei', () => {
		expect(route('/einkauf', { method: 'POST', mode: 'navigate' })).toEqual({ kind: 'ignore' });
		expect(route('/api/einkauf/sync', { method: 'POST' })).toEqual({ kind: 'ignore' });
		expect(
			routeRequest(
				{ method: 'GET', mode: 'navigate', url: 'https://example.org/' },
				ORIGIN,
				precache
			)
		).toEqual({ kind: 'ignore' });
	});

	it('Seitenaufrufe: nur Offline-Seiten ohne Query kommen offline aus dem Seiten-Cache', () => {
		const nav = (path: string) => route(path, { mode: 'navigate' });
		expect(nav('/')).toEqual({ kind: 'navigate', offline: true });
		expect(nav(LIST)).toEqual({ kind: 'navigate', offline: true });
		expect(nav('/einkauf?liste=1')).toEqual({ kind: 'navigate', offline: false });
		expect(nav('/kalender')).toEqual({ kind: 'navigate', offline: false });
	});

	it('Daten von Offline-Seiten mit Fallback, Daten anderer Seiten ohne', () => {
		expect(route('/__data.json')).toEqual({ kind: 'offline-data', page: '/' });
		expect(route(`${LIST}/__data.json?x-sveltekit-invalidated=01`)).toEqual({
			kind: 'offline-data',
			page: LIST
		});
		expect(route('/kalender/__data.json')).toEqual({ kind: 'other-data' });
	});

	it('vorab gecachte Dateien cache-first, alles andere (API, Anhänge) nicht abfangen', () => {
		expect(route('/_app/immutable/entry/start.abc.js')).toEqual({ kind: 'precache' });
		expect(route('/offline.html')).toEqual({ kind: 'precache' });
		expect(route('/api/live')).toEqual({ kind: 'ignore' });
		expect(route('/_app/version.json')).toEqual({ kind: 'ignore' });
	});
});

describe('Seiten-Cache', () => {
	it('speichert nur erfolgreiche eigene Antworten unter der erwarteten Adresse', () => {
		const res = (init: Partial<Pick<Response, 'ok' | 'type' | 'url' | 'headers'>>) => ({
			ok: true,
			type: 'basic' as ResponseType,
			url: `${ORIGIN}${LIST}`,
			headers: new Headers(),
			...init
		});
		expect(isCacheableResponse(res({}), LIST)).toBe(true);
		expect(isCacheableResponse(res({ ok: false }), LIST)).toBe(false);
		expect(isCacheableResponse(res({ type: 'opaque' }), LIST)).toBe(false);
		// Weiterleitung auf die Anmeldung nicht unter der Listenadresse speichern.
		expect(isCacheableResponse(res({ url: `${ORIGIN}/login` }), LIST)).toBe(false);
		// Seiten der Demo nie speichern (Issue #222).
		const demo = new Headers({ 'x-familienplaner-demo': '1' });
		expect(isCacheableResponse(res({ headers: demo }), LIST)).toBe(false);
	});

	it('verwirft den Seiten-Cache ohne oder mit fremder Build-Version', () => {
		expect(isStalePagesCache(null, 'v2')).toBe(true);
		expect(isStalePagesCache('v1', 'v2')).toBe(true);
		expect(isStalePagesCache('', 'v2')).toBe(true);
		expect(isStalePagesCache('v2', 'v2')).toBe(false);
	});

	it('löscht beim Aktivieren alte Build-Caches, behält aktuellen und Seiten-Cache', () => {
		const pages = 'familienplaner-einkauf-seiten';
		expect(isObsoleteCache('familienplaner-v1', 'familienplaner-v2', pages)).toBe(true);
		expect(isObsoleteCache('familienplaner-v2', 'familienplaner-v2', pages)).toBe(false);
		expect(isObsoleteCache(pages, 'familienplaner-v2', pages)).toBe(false);
	});

	it('vorab gecacht werden Build- und statische Dateien ohne robots.txt', () => {
		const toPathname = (path: string) => new URL(path, `${ORIGIN}/service-worker.js`).pathname;
		expect(
			precachePaths(['_app/immutable/a.js'], ['offline.html', 'robots.txt', 'icon.svg'], toPathname)
		).toEqual(['/_app/immutable/a.js', '/offline.html', '/icon.svg']);
	});
});

describe('pagesToCache: Nachrichten der Seiten an den Service Worker', () => {
	it('cache-list-page speichert die geöffnete Liste', () => {
		expect(pagesToCache({ type: 'cache-list-page', path: LIST })).toEqual([LIST]);
	});

	it('cache-pages speichert nur Offline-Seiten', () => {
		expect(
			pagesToCache({ type: 'cache-pages', paths: ['/', '/einkauf', LIST, '/kalender', 42, null] })
		).toEqual(['/', '/einkauf', LIST]);
	});

	it('begrenzt die Anzahl auf einmal', () => {
		const paths = Array.from({ length: MAX_CACHE_PAGES + 10 }, () => LIST);
		expect(pagesToCache({ type: 'cache-pages', paths })).toHaveLength(MAX_CACHE_PAGES);
	});

	it('ignoriert fremde, kaputte oder unpassende Nachrichten', () => {
		for (const message of [
			null,
			undefined,
			'cache-pages',
			{ type: 'cache-pages', paths: LIST },
			{ type: 'cache-list-page' },
			{ type: 'cache-list-page', path: '/kalender' },
			{ type: 'andere', paths: [LIST] }
		]) {
			expect(pagesToCache(message), JSON.stringify(message)).toEqual([]);
		}
	});
});

describe('Background Sync', () => {
	it('wiederholt ohne Netz und bei vorübergehenden Serverfehlern, sonst nicht', () => {
		expect(shouldRetrySync('offline')).toBe(true);
		expect(shouldRetrySync('retry')).toBe(true);
		for (const status of ['done', 'auth', 'error']) expect(shouldRetrySync(status)).toBe(false);
	});
});

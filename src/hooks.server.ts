import type { Handle, ServerInit } from '@sveltejs/kit/hooks';
import { building, dev } from '$app/env';
import { db } from '#lib/server/db/index.ts';
import { startCalendarScheduler } from '#lib/server/calendar/index.ts';
import {
	SESSION_COOKIE,
	deleteSessionCookie,
	setSessionCookie,
	validateSessionToken
} from '#lib/server/auth/index.ts';
import { themeColorMeta } from '#lib/theme.ts';

// Läuft einmal beim Start des Servers (auch im Dev-Server), nicht in Tests.
export const init: ServerInit = () => {
	// Beim Build/Prerender keine Timer und keine Anfragen an Google.
	if (!building) startCalendarScheduler();
};

export const handle: Handle = async ({ event, resolve }) => {
	event.locals.person = null;
	event.locals.sessionId = null;

	const token = event.cookies.get(SESSION_COOKIE);
	if (token) {
		const result = validateSessionToken(db, token);
		if (result.sessionId) {
			event.locals.person = result.person;
			event.locals.sessionId = result.sessionId;
			if (result.renewed) setSessionCookie(event.cookies, token, result.expiresAt, !dev);
		} else {
			deleteSessionCookie(event.cookies, !dev);
		}
	}

	// Zentrale Zugriffsprüfung: Alles unter (app) und /api braucht eine Anmeldung –
	// auch Form Actions und Endpunkte, die das Layout-`load` nicht durchlaufen.
	const routeId = event.route.id ?? '';
	// Seitenaufrufe (GET) leitet das `load` in (app)/+layout.server.ts auf /login um.
	if (!event.locals.person) {
		const isApi = routeId.startsWith('/api/');
		const isAppWrite = routeId.startsWith('/(app)') && event.request.method !== 'GET';
		if (isApi || isAppWrite) return new Response('Nicht angemeldet', { status: 401 });
	}

	// Darstellung der angemeldeten Person; ohne Anmeldung (Login-Seite) wie das Gerät.
	const theme = event.locals.person?.theme ?? 'system';
	return resolve(event, {
		transformPageChunk: ({ html }) =>
			html.replace('%fp.theme%', theme).replace('%fp.themecolor%', themeColorMeta(theme))
	});
};

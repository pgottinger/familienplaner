import type { Handle, ServerInit } from '@sveltejs/kit/hooks';
import { building, dev } from '$app/env';
import { db } from '#lib/server/db/index.ts';
import { startCalendarScheduler } from '#lib/server/calendar/index.ts';
import {
	ACTOR_COOKIE,
	DEVICE_COOKIE,
	SESSION_COOKIE,
	actorPerson,
	deleteActorCookie,
	deleteDeviceCookie,
	deleteSessionCookie,
	devicePlaceholder,
	setDeviceCookie,
	setSessionCookie,
	validateDeviceToken,
	isSessionActivity,
	validateSessionToken
} from '#lib/server/auth/index.ts';
import { themeColorMeta } from '#lib/theme.ts';
import { needsActor } from '#lib/kiosk.ts';

/**
 * Sicherheits-Header für jede Antwort der App (docs/sicherheit.md). Die Content Security
 * Policy setzt SvelteKit selbst (`csp` in vite.config.ts). Statische Dateien aus `static/`
 * und `_app/` liefert der Node-Adapter ohne diesen Hook aus.
 */
const SECURITY_HEADERS: Record<string, string> = {
	'x-content-type-options': 'nosniff',
	'referrer-policy': 'same-origin',
	'x-frame-options': 'DENY',
	'cross-origin-opener-policy': 'same-origin',
	'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
	// Die App ist nur per HTTPS erreichbar (tailscale serve, Caddy); über http ignorieren
	// Browser den Header.
	'strict-transport-security': 'max-age=31536000'
};

function setSecurityHeaders(headers: Headers): void {
	for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
		if (!headers.has(name)) headers.set(name, value);
	}
}

// Läuft einmal beim Start des Servers (auch im Dev-Server), nicht in Tests.
export const init: ServerInit = () => {
	// Beim Build/Prerender keine Timer und keine Anfragen an Google.
	if (!building) startCalendarScheduler();
};

export const handle: Handle = async ({ event, resolve }) => {
	event.locals.person = null;
	event.locals.sessionId = null;
	event.locals.deviceSessionEndsAt = null;
	event.locals.device = null;
	event.locals.actor = false;

	// Zentrale Zugriffsprüfung: Alles unter (app) und /api braucht eine Anmeldung –
	// auch Form Actions und Endpunkte, die das Layout-`load` nicht durchlaufen.
	const routeId = event.route.id ?? '';
	const isWrite = event.request.method !== 'GET' && event.request.method !== 'HEAD';

	// Geräte-Cookie (Familiengerät, #12) zuerst prüfen: Eine persönliche Sitzung am Gerät
	// ist an das Gerät gebunden und kurz (Issue #94).
	const deviceToken = event.cookies.get(DEVICE_COOKIE);
	const deviceResult = deviceToken ? validateDeviceToken(db, deviceToken) : null;
	if (deviceToken && !deviceResult) deleteDeviceCookie(event.cookies, !dev);
	if (deviceToken && deviceResult?.touched) setDeviceCookie(event.cookies, deviceToken, !dev);

	const token = event.cookies.get(SESSION_COOKIE);
	if (token) {
		const result = validateSessionToken(db, token, new Date(), {
			activity: isSessionActivity({
				method: event.request.method,
				isDataRequest: event.isDataRequest,
				routeId: event.route.id
			}),
			deviceId: deviceResult?.device.id ?? null
		});
		if (result.sessionId) {
			event.locals.person = result.person;
			event.locals.sessionId = result.sessionId;
			event.locals.deviceSessionEndsAt = result.deviceSessionEndsAt;
			if (result.renewed) setSessionCookie(event.cookies, token, result.expiresAt, !dev);
		} else {
			deleteSessionCookie(event.cookies, !dev);
		}
	}

	// Kioskmodus nur ohne Personen-Sitzung – wer sich am Gerät persönlich anmeldet, sieht
	// die normale App. Ist diese Sitzung abgelaufen, gilt hier wieder das Geräte-Cookie.
	if (deviceResult && !event.locals.person) {
		event.locals.device = deviceResult.device;

		// Einstellungen und „Mein Konto“ sind am Gerät gesperrt (Seiten leitet ihr Layout um).
		if (
			(routeId.startsWith('/(app)/einstellungen') || routeId.startsWith('/(app)/konto')) &&
			isWrite
		) {
			return new Response('Am Familiengerät nicht möglich', { status: 403 });
		}

		// Wer gerade etwas tut („Wer bist du?“): gilt nur für genau diese eine Änderung.
		// Danach ist die Auswahl gelöscht – am Gerät bleibt nie eine Person „stehen“,
		// und Seiten zeigen nichts als „meins“.
		// (Seitenabrufe lassen das Cookie liegen, damit eine gleichzeitige Live-
		// Aktualisierung die Auswahl nicht vor der Änderung wegnimmt.)
		const actorId = isWrite ? event.cookies.get(ACTOR_COOKIE) : undefined;
		if (actorId) deleteActorCookie(event.cookies, !dev);
		const actor = actorId ? actorPerson(db, actorId) : null;
		if (actor) {
			event.locals.person = actor;
			event.locals.actor = true;
		} else {
			event.locals.person = devicePlaceholder(deviceResult.device);
			// Ohne Auswahl nur Änderungen, bei denen die Person nicht zählt (Issue #65,
			// Liste in #lib/kiosk.ts); sie speichern ohne Person (`actingPersonId`).
			// Der Einkaufs-Abgleich (Offline-Warteschlange) ebenso.
			const actorRequired =
				(routeId.startsWith('/(app)') && needsActor(event.url)) ||
				(routeId.startsWith('/api/') && routeId !== '/api/einkauf/sync');
			if (isWrite && actorRequired) {
				return new Response('Bitte zuerst auswählen, wer du bist.', { status: 409 });
			}
		}
	}
	// Seitenaufrufe (GET) leitet das `load` in (app)/+layout.server.ts auf /login um.
	if (!event.locals.person) {
		const isApi = routeId.startsWith('/api/');
		const isAppWrite = routeId.startsWith('/(app)') && isWrite;
		if (isApi || isAppWrite) return new Response('Nicht angemeldet', { status: 401 });
	}

	// Darstellung der angemeldeten Person; ohne Anmeldung (Login-Seite) und am
	// Familiengerät wie das Gerät.
	const theme = event.locals.device?.theme ?? event.locals.person?.theme ?? 'system';
	const response = await resolve(event, {
		transformPageChunk: ({ html }) =>
			html.replace('%fp.theme%', theme).replace('%fp.themecolor%', themeColorMeta(theme))
	});
	setSecurityHeaders(response.headers);
	// Seiten mit persönlichen Daten nicht in den HTTP-Cache des Browsers (wie SvelteKit
	// es für `__data.json` schon tut). Deshalb muss das Abmelden den Cache nicht leeren.
	if (
		event.locals.person &&
		response.headers.get('content-type')?.startsWith('text/html') &&
		!response.headers.has('cache-control')
	) {
		response.headers.set('cache-control', 'private, no-store');
	}
	return response;
};

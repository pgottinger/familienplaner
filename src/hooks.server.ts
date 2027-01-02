import { json, redirect, type RequestEvent } from '@sveltejs/kit';
import type { Handle, ServerInit } from '@sveltejs/kit/hooks';
import { building, dev } from '$app/env';
import { db, realDb } from '#lib/server/db/index.ts';
import { runInContext, type AppContext } from '#lib/server/db/context.ts';
import { demo, DEMO_COOKIE, startDemoExpiry, type DemoVisit } from '#lib/server/demo/index.ts';
import { DEMO_BLOCKED_MESSAGE, DEMO_HEADER, demoRoute } from '#lib/demo.ts';
import { startCalendarScheduler } from '#lib/server/calendar/index.ts';
import { startAttachmentCleanup } from '#lib/server/attachments/service.ts';
import { startPushReminders } from '#lib/server/push/index.ts';
import {
	ACTOR_COOKIE,
	DEVICE_COOKIE,
	SESSION_COOKIE,
	actorPerson,
	deleteActorCookie,
	deleteDeviceCookie,
	deleteSessionCookie,
	PARENT_ONLY_MESSAGE,
	devicePlaceholder,
	isFinanceRoute,
	parentAccess,
	setDeviceCookie,
	setSessionCookie,
	validateDeviceToken,
	isSessionActivity,
	validateSessionToken
} from '#lib/server/auth/index.ts';
import { themeColorMeta } from '#lib/theme.ts';
import { formActionName, routeNeedsActor } from '#lib/kiosk.ts';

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

const NO_STORE = { ...SECURITY_HEADERS, 'cache-control': 'no-store' };

type HandleInput = Parameters<Handle>[0];

function resetLocals(locals: App.Locals): void {
	locals.person = null;
	locals.sessionId = null;
	locals.deviceSessionEndsAt = null;
	locals.device = null;
	locals.actor = false;
	locals.demo = false;
}

/** Setzt die Darstellung in `app.html` ein. */
function themeChunk(theme: CurrentPerson['theme']) {
	return ({ html }: { html: string }) =>
		html.replace('%fp.theme%', theme).replace('%fp.themecolor%', themeColorMeta(theme));
}

function setSecurityHeaders(headers: Headers): void {
	for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
		if (!headers.has(name)) headers.set(name, value);
	}
}

/** Frühe Antwort des Hooks (ohne dass Code der Route läuft), mit Sicherheits-Headern. */
function plainResponse(status: number, text: string): Response {
	return new Response(text, {
		status,
		headers: {
			...SECURITY_HEADERS,
			'content-type': 'text/plain; charset=utf-8',
			'cache-control': 'no-store'
		}
	});
}

/**
 * Abweisung mit Text. Datenabrufe (`__data.json`) bekommen JSON, damit die Navigation im
 * Browser die Fehlerseite mit diesem Text zeigt.
 */
function denied(event: RequestEvent, status: 401 | 403, message: string): Response {
	if (event.isDataRequest) {
		return json({ message }, { status, headers: NO_STORE });
	}
	return plainResponse(status, message);
}

/** Abweisung im Finanzbereich: 401 ohne Anmeldung, sonst 403 „Nur für Eltern“. */
function financeDenied(event: RequestEvent, status: 401 | 403): Response {
	return denied(event, status, status === 401 ? 'Nicht angemeldet' : PARENT_ONLY_MESSAGE);
}

// Läuft einmal beim Start des Servers (auch im Dev-Server), nicht in Tests.
export const init: ServerInit = () => {
	// Beim Build/Prerender keine Timer und keine Anfragen an Google.
	if (!building) {
		startCalendarScheduler();
		startAttachmentCleanup();
		startDemoExpiry();
		startPushReminders();
	}
};

const REAL_CONTEXT: AppContext = { db: realDb };

/** Fragt ein offener Tab von selbst ab – zählt nicht als Nutzung der Demo. */
const BACKGROUND_ROUTES = ['/healthz', '/api/events'];

/**
 * Echte Daten oder Demo (Issue #222)? Mit Demo-Cookie arbeitet die ganze Anfrage mit der
 * Demo-Datenbank. Gibt es die Demo nicht mehr, bleibt es dabei: Der Browser sieht „Die Demo
 * ist beendet“ und wechselt erst mit dem Knopf dort zurück – nie von selbst zu echten Daten.
 */
export const handle: Handle = async (input) => {
	const { event } = input;
	resetLocals(event.locals);
	const token = event.cookies.get(DEMO_COOKIE);
	if (token === undefined) return runInContext(REAL_CONTEXT, () => handleReal(input));

	const visit = demo.visit(token, !BACKGROUND_ROUTES.includes(event.route.id ?? ''));
	const response = visit
		? await runInContext(visit.context, () => handleDemo(input, visit))
		: await handleEndedDemo(input);
	// Der Service Worker speichert Antworten mit diesem Kennzeichen nicht.
	response.headers.set(DEMO_HEADER, '1');
	return response;
};

/** Anfrage in der laufenden Demo: Sitzung aus dem Demo-Cookie, die echte bleibt unbeachtet. */
async function handleDemo(input: HandleInput, visit: DemoVisit): Promise<Response> {
	const { event } = input;
	event.locals.demo = true;
	event.locals.person = visit.person;
	event.locals.sessionId = visit.sessionId;

	const isWrite = event.request.method !== 'GET' && event.request.method !== 'HEAD';
	const access = demoRoute(event.route.id);
	if (access === 'real-only') {
		if (!isWrite) redirect(303, '/');
		return denied(event, 403, DEMO_BLOCKED_MESSAGE);
	}
	// Seitenaufrufe weist das `load` ab (`requireRealData`), damit die Fehlerseite erscheint.
	const blocked = access === 'blocked';
	if (blocked && (isWrite || event.isDataRequest)) return denied(event, 403, DEMO_BLOCKED_MESSAGE);
	const response = await respond(input);
	return blocked && response.status !== 403 ? denied(event, 403, DEMO_BLOCKED_MESSAGE) : response;
}

/**
 * Demo-Cookie ohne laufende Demo. Ohne `runInContext` gibt es hier keine Datenbank: Selbst
 * eine übersehene Route könnte keine echten Daten liefern.
 */
async function handleEndedDemo(input: HandleInput): Promise<Response> {
	const { event } = input;
	const routeId = event.route.id ?? '';
	if (routeId === '/demo') {
		const response = await input.resolve(event, { transformPageChunk: themeChunk('system') });
		setSecurityHeaders(response.headers);
		return response;
	}
	// Verbindungsprüfung: Der Server ist erreichbar.
	if (routeId === '/healthz') return json({ status: 'ok' }, { headers: NO_STORE });
	const isRead = event.request.method === 'GET' || event.request.method === 'HEAD';
	if (routeId.startsWith('/api/') || !isRead) return plainResponse(401, 'Die Demo ist beendet.');
	redirect(303, '/demo');
}

async function handleReal(input: HandleInput): Promise<Response> {
	const { event } = input;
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

		// Finanzen sind am Gerät immer gesperrt. Änderungen schon vor der Auswahl
		// „Wer bist du?“ abweisen: auch ein gewählter Elternteil bekommt 403, nicht 409
		// (Issue #114). Seitenaufrufe sperrt die Regel weiter unten.
		if (isFinanceRoute(routeId) && isWrite) return financeDenied(event, 403);

		// Einstellungen und „Mein Konto“ sind am Gerät gesperrt (Seiten leitet ihr Layout um).
		if (
			(routeId.startsWith('/(app)/einstellungen') || routeId.startsWith('/(app)/konto')) &&
			isWrite
		) {
			return plainResponse(403, 'Am Familiengerät nicht möglich');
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
			// Der Einkaufs-Abgleich (Offline-Warteschlange) ebenso. Entscheidung über die
			// Route-ID, nicht den kodierten Pfad (`/to%64os/…`, TM-05, Issue #97).
			const actorRequired =
				routeNeedsActor(event.route.id, formActionName(event.url)) ||
				(routeId.startsWith('/api/') && routeId !== '/api/einkauf/sync');
			if (isWrite && actorRequired) {
				return plainResponse(409, 'Bitte zuerst auswählen, wer du bist.');
			}
		}
	}
	return respond(input);
}

/** Zugriffsregeln und Antwort – gleich für echte Anfragen und die Demo. */
async function respond({ event, resolve }: HandleInput): Promise<Response> {
	const routeId = event.route.id ?? '';
	const isWrite = event.request.method !== 'GET' && event.request.method !== 'HEAD';

	// Zentrale Zugriffsprüfung: Alles unter (app) und /api braucht eine Anmeldung –
	// auch Form Actions und Endpunkte, die das Layout-`load` nicht durchlaufen.
	// Seitenaufrufe (GET) leitet das `load` in (app)/+layout.server.ts auf /login um.
	if (!event.locals.person) {
		const isApi = routeId.startsWith('/api/');
		const isAppWrite = routeId.startsWith('/(app)') && isWrite;
		if (isApi || isAppWrite) return plainResponse(401, 'Nicht angemeldet');
	}

	// Finanzen nur für Eltern (Issue #114, US-2). Alles außer einem Seitenaufruf (GET einer
	// Seite unter (app), kein `__data.json`) weist der Hook hier ab, bevor Code der Route
	// läuft: ohne Anmeldung 401, Kinder und Familiengerät 403. Endpunkte gibt es nur unter
	// /api/finanzen (`+server.ts` unter (app)/finanzen verbietet finance-guard.spec.ts).
	// Seitenaufrufe rendert SvelteKit: Das Layout leitet ohne Anmeldung auf /login um,
	// `requireParent` in Layout und jedem `load` zeigt Kindern die Fehlerseite „Nur für
	// Eltern“. Kommt trotzdem etwas anderes zurück, ersetzt der Hook die Antwort.
	const financeAccess = isFinanceRoute(routeId) ? parentAccess(event.locals) : 'ok';
	if (financeAccess !== 'ok') {
		const pageView = !isWrite && !event.isDataRequest && routeId.startsWith('/(app)/');
		if (!pageView) return financeDenied(event, financeAccess === 'unauthenticated' ? 401 : 403);
	}

	// Darstellung der angemeldeten Person; ohne Anmeldung (Login-Seite) und am
	// Familiengerät wie das Gerät.
	const theme = event.locals.device?.theme ?? event.locals.person?.theme ?? 'system';
	const response = await resolve(event, { transformPageChunk: themeChunk(theme) });
	const isRedirect = response.status >= 300 && response.status < 400;
	if (
		(financeAccess === 'forbidden' && response.status !== 403) ||
		(financeAccess === 'unauthenticated' && !isRedirect)
	) {
		return financeDenied(event, financeAccess === 'forbidden' ? 403 : 401);
	}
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
}

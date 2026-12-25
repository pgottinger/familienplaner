import { createHash, randomBytes } from 'node:crypto';
import { and, eq, lt, ne } from 'drizzle-orm';
import type { Cookies } from '@sveltejs/kit';
import { person, session } from '../db/schema.ts';
import type { Db } from './db-type.ts';
import { toTheme } from '../../theme.ts';
import {
	DEVICE_SESSION_MAX_MS,
	DEVICE_SESSION_TOUCH_MS,
	deviceSessionEnd
} from '../../device-session.ts';
import { toRole } from '../../roles.ts';

export const SESSION_COOKIE = 'session';
const DAY_MS = 24 * 60 * 60 * 1000;
export const SESSION_DURATION_MS = 30 * DAY_MS;
/** Bleiben weniger als 15 Tage, wird die Sitzung wieder auf 30 Tage verlängert. */
export const SESSION_RENEW_THRESHOLD_MS = 15 * DAY_MS;

export function generateSessionToken(): string {
	return randomBytes(24).toString('base64url');
}

export function hashSessionToken(token: string): string {
	return createHash('sha256').update(token).digest('hex');
}

export function toCurrentPerson(p: typeof person.$inferSelect): CurrentPerson {
	return {
		id: p.id,
		name: p.name,
		kuerzel: p.kuerzel,
		farbe: p.farbe,
		isAdmin: p.isAdmin,
		role: toRole(p.role),
		theme: toTheme(p.theme)
	};
}

/**
 * Legt eine Sitzung an und gibt das (nur im Cookie gespeicherte) Token zurück. Räumt
 * abgelaufene Sitzungen auf.
 *
 * Mit `deviceId` (Anmeldung an einem Familiengerät, Issue #94) ist die Sitzung kurz:
 * 15 Minuten ohne Aktivität, höchstens 1 Stunde. `expiresAt` ist dann die Höchstdauer
 * (Ablauf des Cookies); das gleitende Ende prüft der Server.
 */
export function createSession(
	db: Db,
	personId: string,
	now = new Date(),
	options: { deviceId?: string } = {}
): { token: string; id: string; expiresAt: Date } {
	deleteExpiredSessions(db, now);
	const token = generateSessionToken();
	const id = hashSessionToken(token);
	if (options.deviceId) {
		const maxExpiresAt = new Date(now.getTime() + DEVICE_SESSION_MAX_MS);
		const expiresAt = new Date(deviceSessionEnd(now.getTime(), maxExpiresAt.getTime()));
		db.insert(session)
			.values({ id, personId, expiresAt, deviceId: options.deviceId, maxExpiresAt })
			.run();
		return { token, id, expiresAt: maxExpiresAt };
	}
	const expiresAt = new Date(now.getTime() + SESSION_DURATION_MS);
	db.insert(session).values({ id, personId, expiresAt }).run();
	return { token, id, expiresAt };
}

export type SessionValidation =
	| {
			sessionId: string;
			person: CurrentPerson;
			/** Ablauf des Cookies (am Familiengerät die Höchstdauer). */
			expiresAt: Date;
			/** Cookie neu setzen. */
			renewed: boolean;
			/** Persönliche Anmeldung am Familiengerät: spätestes Ende, sonst null. */
			deviceSessionEndsAt: Date | null;
	  }
	| { sessionId: null; person: null };

/**
 * Zählt eine Anfrage als Nutzung einer Sitzung am Familiengerät (Issue #94)? Nur
 * Änderungen (auch der ausdrückliche „Touch“ `POST /api/sitzung` bei Bedienung) und
 * echte Seitenaufrufe unter `(app)`. Datenabrufe (`__data.json`, z. B. nach einem Live-Ereignis) und
 * andere GET-Anfragen (Live-Abgleich `/api/events`, Verbindungsprüfung `/healthz`) zählen nicht – sonst hielte das
 * Neuladen durch Änderungen anderer eine vergessene Anmeldung am Leben.
 */
export function isSessionActivity(request: {
	method: string;
	isDataRequest: boolean;
	routeId: string | null;
}): boolean {
	if (request.method !== 'GET' && request.method !== 'HEAD') return true;
	// Nur Seiten der App, nicht /healthz (Verbindungsprüfung alle 15 s) oder /api/*.
	return !request.isDataRequest && (request.routeId ?? '').startsWith('/(app)');
}

/**
 * Prüft ein Token; löscht abgelaufene Sitzungen und verlängert gleitend.
 *
 * Familiengerät (Issue #94): `deviceId` ist das Gerät aus einem gültigen Geräte-Cookie
 * dieser Anfrage (sonst null).
 * - Eine an ein Gerät gebundene Sitzung gilt nur zusammen mit dem Cookie genau dieses
 *   Geräts, sonst wird sie beendet.
 * - Eine normale Sitzung (z. B. von vor dem Update) mit Geräte-Cookie wird an das Gerät
 *   gebunden: ab jetzt 15 Minuten ohne Aktivität, höchstens 1 Stunde.
 * - Gebundene Sitzungen verlängert nur eine Anfrage mit `activity` (`isSessionActivity`).
 */
export function validateSessionToken(
	db: Db,
	token: string,
	now = new Date(),
	{ activity = true, deviceId = null }: { activity?: boolean; deviceId?: string | null } = {}
): SessionValidation {
	const id = hashSessionToken(token);
	const row = db
		.select({ session, person })
		.from(session)
		.innerJoin(person, eq(session.personId, person.id))
		.where(eq(session.id, id))
		.get();
	if (!row) return { sessionId: null, person: null };

	let expiresAt = row.session.expiresAt;
	const boundDevice = row.session.deviceId;
	if (expiresAt.getTime() <= now.getTime() || (boundDevice && boundDevice !== deviceId)) {
		db.delete(session).where(eq(session.id, id)).run();
		return { sessionId: null, person: null };
	}
	const p = toCurrentPerson(row.person);

	// Normale Sitzung am Familiengerät: ab jetzt kurz (Bindung an das Gerät).
	if (!boundDevice && deviceId) {
		const max = new Date(now.getTime() + DEVICE_SESSION_MAX_MS);
		expiresAt = new Date(deviceSessionEnd(now.getTime(), max.getTime()));
		db.update(session)
			.set({ deviceId, maxExpiresAt: max, expiresAt })
			.where(eq(session.id, id))
			.run();
		return { sessionId: id, person: p, expiresAt: max, renewed: true, deviceSessionEndsAt: max };
	}

	// Am Familiengerät: gleitend 15 Minuten, nie über die Höchstdauer hinaus.
	const max = row.session.maxExpiresAt;
	if (max) {
		if (activity) {
			const next = new Date(deviceSessionEnd(now.getTime(), max.getTime()));
			if (next.getTime() - expiresAt.getTime() >= DEVICE_SESSION_TOUCH_MS) {
				db.update(session).set({ expiresAt: next }).where(eq(session.id, id)).run();
			}
		}
		return { sessionId: id, person: p, expiresAt: max, renewed: false, deviceSessionEndsAt: max };
	}

	let renewed = false;
	if (expiresAt.getTime() - now.getTime() < SESSION_RENEW_THRESHOLD_MS) {
		expiresAt = new Date(now.getTime() + SESSION_DURATION_MS);
		db.update(session).set({ expiresAt }).where(eq(session.id, id)).run();
		renewed = true;
	}
	return { sessionId: id, person: p, expiresAt, renewed, deviceSessionEndsAt: null };
}

export function invalidateSession(db: Db, sessionId: string): void {
	db.delete(session).where(eq(session.id, sessionId)).run();
}

/** Beendet alle Sitzungen einer Person, optional außer der aktuellen. */
export function invalidatePersonSessions(db: Db, personId: string, exceptSessionId?: string): void {
	db.delete(session)
		.where(
			exceptSessionId
				? and(eq(session.personId, personId), ne(session.id, exceptSessionId))
				: eq(session.personId, personId)
		)
		.run();
}

export function deleteExpiredSessions(db: Db, now = new Date()): void {
	db.delete(session).where(lt(session.expiresAt, now)).run();
}

export function setSessionCookie(
	cookies: Cookies,
	token: string,
	expiresAt: Date,
	secure: boolean
) {
	cookies.set(SESSION_COOKIE, token, {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure,
		expires: expiresAt
	});
}

export function deleteSessionCookie(cookies: Cookies, secure: boolean) {
	cookies.delete(SESSION_COOKIE, { path: '/', httpOnly: true, sameSite: 'lax', secure });
}

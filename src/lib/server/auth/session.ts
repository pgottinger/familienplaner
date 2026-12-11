import { createHash, randomBytes } from 'node:crypto';
import { and, eq, lt, ne } from 'drizzle-orm';
import type { Cookies } from '@sveltejs/kit';
import { person, session } from '../db/schema';
import type { Db } from './db-type';
import { toTheme } from '../../theme.ts';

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
		theme: toTheme(p.theme)
	};
}

/** Legt eine Sitzung an und gibt das (nur im Cookie gespeicherte) Token zurück. Räumt abgelaufene Sitzungen auf. */
export function createSession(
	db: Db,
	personId: string,
	now = new Date()
): { token: string; id: string; expiresAt: Date } {
	deleteExpiredSessions(db, now);
	const token = generateSessionToken();
	const id = hashSessionToken(token);
	const expiresAt = new Date(now.getTime() + SESSION_DURATION_MS);
	db.insert(session).values({ id, personId, expiresAt }).run();
	return { token, id, expiresAt };
}

export type SessionValidation =
	| { sessionId: string; person: CurrentPerson; expiresAt: Date; renewed: boolean }
	| { sessionId: null; person: null };

/** Prüft ein Token; löscht abgelaufene Sitzungen und verlängert gleitend. */
export function validateSessionToken(db: Db, token: string, now = new Date()): SessionValidation {
	const id = hashSessionToken(token);
	const row = db
		.select({ session, person })
		.from(session)
		.innerJoin(person, eq(session.personId, person.id))
		.where(eq(session.id, id))
		.get();
	if (!row) return { sessionId: null, person: null };

	let expiresAt = row.session.expiresAt;
	if (expiresAt.getTime() <= now.getTime()) {
		db.delete(session).where(eq(session.id, id)).run();
		return { sessionId: null, person: null };
	}

	let renewed = false;
	if (expiresAt.getTime() - now.getTime() < SESSION_RENEW_THRESHOLD_MS) {
		expiresAt = new Date(now.getTime() + SESSION_DURATION_MS);
		db.update(session).set({ expiresAt }).where(eq(session.id, id)).run();
		renewed = true;
	}
	return { sessionId: id, person: toCurrentPerson(row.person), expiresAt, renewed };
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

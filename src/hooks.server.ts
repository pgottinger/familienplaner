import type { Handle } from '@sveltejs/kit/hooks';
import { dev } from '$app/env';
import { db } from '#lib/server/db/index.ts';
import {
	SESSION_COOKIE,
	deleteSessionCookie,
	setSessionCookie,
	validateSessionToken
} from '#lib/server/auth/index.ts';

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

	return resolve(event);
};

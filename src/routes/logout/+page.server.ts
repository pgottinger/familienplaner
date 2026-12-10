import { redirect } from '@sveltejs/kit';
import { dev } from '$app/env';
import { db } from '#lib/server/db/index.ts';
import { deleteSessionCookie, invalidateSession } from '#lib/server/auth/index.ts';
import type { Actions, PageServerLoad } from './$types';

// Abmelden nur per POST (Formular), GET leitet weiter.
export const load: PageServerLoad = ({ locals }) => {
	redirect(303, locals.person ? '/' : '/login');
};

export const actions: Actions = {
	default: ({ locals, cookies }) => {
		if (locals.sessionId) invalidateSession(db, locals.sessionId);
		deleteSessionCookie(cookies, !dev);
		redirect(303, '/login');
	}
};

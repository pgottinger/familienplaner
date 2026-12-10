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
	default: ({ locals, cookies, setHeaders }) => {
		if (locals.sessionId) invalidateSession(db, locals.sessionId);
		deleteSessionCookie(cookies, !dev);
		// Offline gespeicherte Daten (Seiten-Cache, IndexedDB, Service Worker) auf
		// diesem Gerät löschen – auch ohne JavaScript. Mit JS löscht der Client vorher
		// selbst und warnt, wenn noch Änderungen nicht übertragen sind.
		setHeaders({ 'clear-site-data': '"cache", "storage"' });
		redirect(303, '/login');
	}
};

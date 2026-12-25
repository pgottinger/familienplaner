import { redirect } from '@sveltejs/kit';
import { dev } from '$app/env';
import { db } from '#lib/server/db/index.ts';
import {
	DEVICE_COOKIE,
	deleteSessionCookie,
	invalidateSession,
	validateDeviceToken
} from '#lib/server/auth/index.ts';
import type { Actions, PageServerLoad } from './$types';

// Abmelden nur per POST (Formular), GET leitet weiter.
export const load: PageServerLoad = ({ locals }) => {
	redirect(303, locals.person ? '/' : '/login');
};

export const actions: Actions = {
	default: ({ locals, cookies, setHeaders }) => {
		if (locals.sessionId) invalidateSession(db, locals.sessionId);
		deleteSessionCookie(cookies, !dev);
		// Das Familiengerät selbst bleibt immer eingerichtet: Abmelden geht nur mit
		// Admin-PIN unter /geraet/abmelden (TM-11, #103). Hier endet nur die persönliche
		// Sitzung; am Familiengerät geht es danach zurück in den Kioskmodus.
		const deviceToken = locals.device ? undefined : cookies.get(DEVICE_COOKIE);
		const backToKiosk =
			!!locals.device || (!!deviceToken && validateDeviceToken(db, deviceToken) !== null);
		// Offline gespeicherte Daten (Seiten-Cache, IndexedDB, Service Worker) auf
		// diesem Gerät löschen – auch ohne JavaScript. Mit JS löscht der Client vorher
		// selbst und warnt, wenn noch Änderungen nicht übertragen sind.
		// Bewusst ohne "cache": Chrome durchsucht dafür den ganzen HTTP-Cache (dauert bei
		// einem viel genutzten Browser Sekunden). Persönliche Seiten und Daten landen
		// dort ohnehin nicht (`no-store`, siehe hooks.server.ts).
		setHeaders({ 'clear-site-data': '"storage"' });
		redirect(303, backToKiosk ? '/' : '/login');
	}
};

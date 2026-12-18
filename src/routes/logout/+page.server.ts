import { redirect } from '@sveltejs/kit';
import { dev } from '$app/env';
import { db } from '#lib/server/db/index.ts';
import {
	deleteActorCookie,
	deleteDevice,
	deleteDeviceCookie,
	DEVICE_COOKIE,
	deleteSessionCookie,
	formString,
	invalidateSession,
	validateDeviceToken
} from '#lib/server/auth/index.ts';
import type { Actions, PageServerLoad } from './$types';

// Abmelden nur per POST (Formular), GET leitet weiter.
export const load: PageServerLoad = ({ locals }) => {
	redirect(303, locals.person ? '/' : '/login');
};

export const actions: Actions = {
	default: async ({ request, locals, cookies, setHeaders }) => {
		if (locals.sessionId) invalidateSession(db, locals.sessionId);
		deleteSessionCookie(cookies, !dev);
		// Familiengerät abmelden: Gerät entfernen (eine persönliche Sitzung am Gerät
		// beendet dagegen nur sich selbst, das Gerät bleibt eingerichtet). Nur mit dem
		// Feld aus dem Gerätemenü: Ist eine persönliche Sitzung am Gerät schon abgelaufen
		// (Issue #94), darf ihr „Abmelden“ nicht das Gerät entfernen.
		const removeDevice = formString(await request.formData(), 'scope') === 'device';
		if (locals.device && removeDevice) {
			deleteDevice(db, locals.device.id);
			deleteDeviceCookie(cookies, !dev);
			deleteActorCookie(cookies, !dev);
		}
		// Persönlich am Familiengerät abgemeldet: zurück in den Kioskmodus statt zum Login.
		const deviceToken = locals.device ? undefined : cookies.get(DEVICE_COOKIE);
		const backToKiosk =
			(!!locals.device && !removeDevice) ||
			(!!deviceToken && validateDeviceToken(db, deviceToken) !== null);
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

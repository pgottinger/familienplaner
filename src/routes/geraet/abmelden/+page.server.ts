import { error, fail, redirect } from '@sveltejs/kit';
import { dev } from '$app/env';
import { db } from '#lib/server/db/index.ts';
import {
	deleteActorCookie,
	deleteDeviceCookie,
	deleteSessionCookie,
	formString,
	listDeviceAdmins,
	logoutDeviceWithAdminPin
} from '#lib/server/auth/index.ts';
import type { Actions, PageServerLoad } from './$types';

/**
 * Familiengerät abmelden (TM-11, #103): nur mit der PIN einer Admin-Person. Liegt wie
 * `/geraet` außerhalb von (app) – es betrifft das Gerät, nicht eine Person, daher kein
 * „Wer bist du?“. Nur im Kioskmodus (`locals.device`); wer am Gerät persönlich
 * angemeldet ist, meldet sich normal ab, Admins entfernen Geräte in den Einstellungen.
 */
export const load: PageServerLoad = ({ locals, url }) => {
	if (!locals.device) redirect(303, '/');
	const admins = listDeviceAdmins(db);
	const selectedId = url.searchParams.get('person');
	// Mit nur einem Admin gleich dessen PIN abfragen.
	const selected =
		admins.find((p) => p.id === selectedId) ?? (admins.length === 1 ? admins[0] : null);
	return { deviceName: locals.device.name, admins, selected };
};

export const actions: Actions = {
	default: async ({ request, locals, cookies, setHeaders }) => {
		if (!locals.device) error(403, 'Nur am Familiengerät möglich.');
		const form = await request.formData();
		const personId = formString(form, 'personId');
		const result = await logoutDeviceWithAdminPin(
			db,
			locals.device.id,
			personId,
			formString(form, 'pin')
		);
		if (!result.ok) {
			return fail(result.reason === 'locked' ? 429 : 400, { personId, message: result.message });
		}
		deleteDeviceCookie(cookies, !dev);
		deleteActorCookie(cookies, !dev);
		deleteSessionCookie(cookies, !dev);
		// Offline gespeicherte Daten auf dem Gerät löschen, auch ohne JavaScript (wie /logout).
		setHeaders({ 'clear-site-data': '"storage"' });
		redirect(303, '/login');
	}
};

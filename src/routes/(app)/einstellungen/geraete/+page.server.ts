import { fail, redirect } from '@sveltejs/kit';
import { dev } from '$app/env';
import { db } from '#lib/server/db/index.ts';
import {
	createDevice,
	deleteDevice,
	deleteSessionCookie,
	deviceNameError,
	formString,
	invalidateSession,
	listDevices,
	setDeviceCookie
} from '#lib/server/auth/index.ts';
import { requireAdmin } from '../admin.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => {
	requireAdmin(locals);
	return { devices: listDevices(db) };
};

export const actions: Actions = {
	/**
	 * Diesen Browser als Familiengerät einrichten: Gerät anlegen, die persönliche
	 * Sitzung hier beenden und das Geräte-Cookie setzen.
	 */
	setup: async ({ request, locals, cookies }) => {
		const me = requireAdmin(locals);
		const name = formString(await request.formData(), 'name');
		const error = deviceNameError(name);
		if (error) return fail(400, { setup: { name, error } });
		const { token } = createDevice(db, name, me.id);
		if (locals.sessionId) invalidateSession(db, locals.sessionId);
		deleteSessionCookie(cookies, !dev);
		setDeviceCookie(cookies, token, !dev);
		redirect(303, '/');
	},

	/** Gerät entfernen: Es ist sofort abgemeldet. */
	remove: async ({ request, locals }) => {
		requireAdmin(locals);
		const id = formString(await request.formData(), 'id');
		if (!deleteDevice(db, id)) return fail(404, { removeError: 'Gerät nicht gefunden.' });
		return { removed: true };
	}
};

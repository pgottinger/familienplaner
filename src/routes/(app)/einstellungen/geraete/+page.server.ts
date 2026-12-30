import { fail, redirect } from '@sveltejs/kit';
import { dev } from '$app/env';
import { db } from '#lib/server/db/index.ts';
import {
	ADMIN_PIN_FIELD,
	confirmAdminPin,
	createDevice,
	deleteDevice,
	deleteSessionCookie,
	deviceNameError,
	formString,
	invalidateSession,
	listDevices,
	requireRealData,
	setDeviceCookie,
	signOutEverywhere
} from '#lib/server/auth/index.ts';
import { requireAdmin } from '../admin.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => {
	requireRealData(locals);
	requireAdmin(locals);
	return { devices: listDevices(db) };
};

export const actions: Actions = {
	/**
	 * Diesen Browser als Familiengerät einrichten: Gerät anlegen, die persönliche
	 * Sitzung hier beenden und das Geräte-Cookie setzen. Kritisch (TM-03): Das Geräte-Token
	 * gilt 400 Tage, deshalb nur mit der eigenen PIN.
	 */
	setup: async ({ request, locals, cookies }) => {
		const me = requireAdmin(locals);
		const form = await request.formData();
		const name = formString(form, 'name');
		const error = deviceNameError(name);
		if (error) return fail(400, { setup: { name, error, adminPin: undefined } });
		const confirm = await confirmAdminPin(db, me.id, formString(form, ADMIN_PIN_FIELD));
		if (!confirm.ok)
			return fail(confirm.status, { setup: { name, error: undefined, adminPin: confirm.message } });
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
	},

	/**
	 * Notfall (TM-03): alle Familiengeräte entfernen und alle Sitzungen beenden – auch die
	 * aller anderen Personen; die eigene aktuelle Sitzung bleibt. Mit eigener PIN.
	 */
	signOutAll: async ({ request, locals }) => {
		const me = requireAdmin(locals);
		const form = await request.formData();
		const confirm = await confirmAdminPin(db, me.id, formString(form, ADMIN_PIN_FIELD));
		if (!confirm.ok) return fail(confirm.status, { signOutAll: { adminPin: confirm.message } });
		const result = signOutEverywhere(db, locals.sessionId ?? undefined);
		console.info(
			`[auth] Alle abgemeldet: ${result.sessions} Sitzungen, ${result.devices} Familiengeräte`
		);
		return { signedOutAll: result };
	}
};

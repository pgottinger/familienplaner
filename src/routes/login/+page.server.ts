import { fail, redirect } from '@sveltejs/kit';
import { dev } from '$app/env';
import { db } from '#lib/server/db/index.ts';
import {
	checkPersonPin,
	countPersons,
	createSession,
	DEVICE_COOKIE,
	formString,
	listPersons,
	safeRedirectTarget,
	setSessionCookie,
	validateDeviceToken
} from '#lib/server/auth/index.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, url }) => {
	const redirectTo = safeRedirectTarget(url.searchParams.get('redirectTo'));
	// Am Familiengerät darf man sich zusätzlich persönlich anmelden (z. B. für Einstellungen).
	if (locals.person && !locals.device) redirect(303, redirectTo);
	if (countPersons(db) === 0) redirect(303, '/einrichtung');

	const persons = listPersons(db).map(({ id, name, kuerzel, farbe }) => ({
		id,
		name,
		kuerzel,
		farbe
	}));
	const selectedId = url.searchParams.get('person');
	const selected = persons.find((p) => p.id === selectedId) ?? null;
	// Am Familiengerät (z. B. über „Persönlich anmelden“): Weg zurück in den Kioskmodus.
	return { persons, selected, redirectTo, deviceName: locals.device?.name ?? null };
};

export const actions: Actions = {
	default: async ({ request, cookies, url, locals }) => {
		const form = await request.formData();
		const personId = formString(form, 'personId');
		const pin = formString(form, 'pin');
		const redirectTo = safeRedirectTarget(
			formString(form, 'redirectTo') || url.searchParams.get('redirectTo')
		);

		if (!pin) return fail(400, { personId, message: 'Bitte die PIN eingeben.' });

		const result = await checkPersonPin(db, personId, pin);
		if (!result.ok) {
			return fail(result.reason === 'locked' ? 429 : 400, {
				personId,
				message: result.reason === 'unknown' ? 'Bitte eine Person auswählen.' : result.message
			});
		}

		// Am Familiengerät (gültiges Geräte-Cookie) ist die Sitzung kurz und endet von selbst
		// (Issue #94). Ohne Personen-Sitzung hat der Hook das Gerät schon geprüft.
		const deviceToken = locals.device ? undefined : cookies.get(DEVICE_COOKIE);
		const deviceId =
			locals.device?.id ?? (deviceToken ? validateDeviceToken(db, deviceToken)?.device.id : null);
		const s = createSession(db, result.person.id, new Date(), { deviceId: deviceId ?? undefined });
		setSessionCookie(cookies, s.token, s.expiresAt, !dev);
		redirect(303, redirectTo);
	}
};

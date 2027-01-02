import { fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { changePin, formString, parseNewPin, setPersonTheme } from '#lib/server/auth/index.ts';
import { isTheme } from '#lib/theme.ts';
import {
	PUSH_ORIGIN,
	hasSubscription,
	parseSettings,
	pushSettings,
	savePushSettings,
	sendTestMessage,
	vapidKey,
	vapidPublicKey
} from '#lib/server/push/index.ts';
import type { Actions, PageServerLoad } from './$types';

/** Push gibt es nur mit eigener Sitzung auf einem eigenen Gerät (Issue #234). */
const pushSession = (locals: App.Locals) =>
	PUSH_ORIGIN && !locals.demo && !locals.deviceSessionEndsAt ? locals.sessionId : null;

export const load: PageServerLoad = ({ locals }) => {
	const sessionId = pushSession(locals);
	if (!locals.person || !sessionId) return { push: null };
	return {
		push: {
			publicKey: vapidPublicKey(vapidKey(db)),
			enabled: hasSubscription(db, sessionId, PUSH_ORIGIN),
			settings: pushSettings(db, locals.person.id)
		}
	};
};

export const actions: Actions = {
	/** Darstellung (System/Hell/Dunkel) der eigenen Person speichern. */
	setTheme: async ({ request, locals }) => {
		if (!locals.person) redirect(303, '/login');
		const theme = formString(await request.formData(), 'theme');
		if (!isTheme(theme)) return fail(400, { themeError: 'Unbekannte Darstellung.' });
		setPersonTheme(db, locals.person.id, theme);
		return { themeSaved: true };
	},

	/** Welche Benachrichtigungen und wann (gilt für alle Geräte der Person). */
	savePush: async ({ request, locals }) => {
		if (!locals.person) redirect(303, '/login');
		if (!pushSession(locals)) return fail(403, { pushError: 'Hier nicht möglich.' });
		const settings = parseSettings(await request.formData());
		if (!settings) return fail(400, { pushError: 'Bitte eine gültige Uhrzeit wählen.' });
		// Das Feld sehen nur Admins; bei allen anderen bleibt der gespeicherte Wert.
		if (!locals.person.isAdmin) {
			settings.statusWarnings = pushSettings(db, locals.person.id).statusWarnings;
		}
		savePushSettings(db, locals.person.id, settings);
		return { pushSaved: true };
	},

	/** Testnachricht an dieses Gerät. */
	testPush: async ({ locals }) => {
		const sessionId = pushSession(locals);
		if (!sessionId) return fail(403, { pushTest: 'none' as const });
		return { pushTest: await sendTestMessage(sessionId) };
	},

	/** Eigene PIN ändern (alte PIN nötig; Fehlversuche zählen zur Sperre). */
	changePin: async ({ request, locals }) => {
		if (!locals.person) redirect(303, '/login');
		// In der Demo (Issue #222) gilt für alle die PIN, die dort als Hinweis steht.
		if (locals.demo)
			return fail(403, { pinErrors: { oldPin: 'In der Demo lässt sich die PIN nicht ändern.' } });
		const form = await request.formData();
		const oldPin = formString(form, 'oldPin');

		const { pin, errors } = parseNewPin(form);
		if (!oldPin) return fail(400, { pinErrors: { oldPin: 'Bitte die aktuelle PIN eingeben.' } });
		if (Object.keys(errors).length > 0) return fail(400, { pinErrors: errors });

		// Andere Geräte werden abgemeldet, die aktuelle Sitzung bleibt.
		const result = await changePin(
			db,
			locals.person.id,
			oldPin,
			pin,
			locals.sessionId ?? undefined
		);
		if (!result.ok) return fail(result.status, { pinErrors: { oldPin: result.message } });
		return { pinChanged: true };
	}
};

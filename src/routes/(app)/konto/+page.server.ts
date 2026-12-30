import { fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { changePin, formString, parseNewPin, setPersonTheme } from '#lib/server/auth/index.ts';
import { isTheme } from '#lib/theme.ts';
import type { Actions } from './$types';

export const actions: Actions = {
	/** Darstellung (System/Hell/Dunkel) der eigenen Person speichern. */
	setTheme: async ({ request, locals }) => {
		if (!locals.person) redirect(303, '/login');
		const theme = formString(await request.formData(), 'theme');
		if (!isTheme(theme)) return fail(400, { themeError: 'Unbekannte Darstellung.' });
		setPersonTheme(db, locals.person.id, theme);
		return { themeSaved: true };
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

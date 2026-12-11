import { fail, redirect } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import { person } from '#lib/server/db/schema.ts';
import {
	checkPersonPin,
	formString,
	hashPin,
	invalidatePersonSessions,
	parseNewPin
} from '#lib/server/auth/index.ts';
import { isTheme } from '#lib/theme.ts';
import type { Actions } from './$types';

export const actions: Actions = {
	/** Darstellung (System/Hell/Dunkel) der eigenen Person speichern. */
	setTheme: async ({ request, locals }) => {
		if (!locals.person) redirect(303, '/login');
		const theme = formString(await request.formData(), 'theme');
		if (!isTheme(theme)) return fail(400, { themeError: 'Unbekannte Darstellung.' });
		db.update(person).set({ theme }).where(eq(person.id, locals.person.id)).run();
		return { themeSaved: true };
	},

	/** Eigene PIN ändern (alte PIN nötig; Fehlversuche zählen zur Sperre). */
	changePin: async ({ request, locals }) => {
		if (!locals.person) redirect(303, '/login');
		const form = await request.formData();
		const oldPin = formString(form, 'oldPin');

		const { pin, errors } = parseNewPin(form);
		if (!oldPin) return fail(400, { pinErrors: { oldPin: 'Bitte die aktuelle PIN eingeben.' } });
		if (Object.keys(errors).length > 0) return fail(400, { pinErrors: errors });

		const check = await checkPersonPin(db, locals.person.id, oldPin);
		if (!check.ok) {
			return fail(check.reason === 'locked' ? 429 : 400, {
				pinErrors: { oldPin: check.message.replace('Falsche PIN', 'Aktuelle PIN falsch') }
			});
		}

		db.update(person)
			.set({ pinHash: await hashPin(pin) })
			.where(eq(person.id, locals.person.id))
			.run();
		// Andere Geräte abmelden, aktuelle Sitzung bleibt.
		invalidatePersonSessions(db, locals.person.id, locals.sessionId ?? undefined);
		return { pinChanged: true };
	}
};

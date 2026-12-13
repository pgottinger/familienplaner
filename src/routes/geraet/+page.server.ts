import { error, fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { formString, setDeviceTheme } from '#lib/server/auth/index.ts';
import { isTheme } from '#lib/theme.ts';
import type { Actions, PageServerLoad } from './$types';

/**
 * Einstellungen des Familiengeräts selbst (Kioskmodus). Liegt bewusst außerhalb von
 * (app): Sie betreffen das Gerät, nicht eine Person – daher kein „Wer bist du?“.
 */
export const load: PageServerLoad = () => redirect(303, '/');

export const actions: Actions = {
	/** Darstellung am Gerät (System / Hell / Dunkel). */
	theme: async ({ request, locals }) => {
		if (!locals.device) error(403, 'Nur am Familiengerät möglich.');
		const theme = formString(await request.formData(), 'theme');
		if (!isTheme(theme)) return fail(400, { themeError: 'Unbekannte Darstellung.' });
		setDeviceTheme(db, locals.device.id, theme);
		return { themeSaved: true };
	}
};

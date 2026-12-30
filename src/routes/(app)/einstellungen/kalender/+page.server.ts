import { fail } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { formString, requireRealData } from '#lib/server/auth/index.ts';
import {
	getCalendarStatus,
	removeCalendarSettings,
	saveCalendarSettings
} from '#lib/server/calendar/index.ts';
import {
	MAX_KEY_FILE_BYTES,
	parseCalendarId,
	parseServiceAccountKey,
	readCalendarSettings,
	type ServiceAccountKey
} from '#lib/server/calendar/settings.ts';
import { requireAdmin } from '../admin.ts';
import type { Actions, PageServerLoad } from './$types';

/**
 * Zugangsdaten des Google Kalenders (Issue #57, nur Admins). Der private Schlüssel
 * geht nie an den Browser – angezeigt wird nur die E-Mail des Dienstkontos.
 */
export const load: PageServerLoad = ({ locals }) => {
	requireRealData(locals);
	requireAdmin(locals);
	return { settings: readCalendarSettings(db), status: getCalendarStatus(db) };
};

type Errors = { calendarId?: string; key?: string };

export const actions: Actions = {
	save: async ({ request, locals }) => {
		const me = requireAdmin(locals);
		const form = await request.formData();
		const calendarIdInput = formString(form, 'calendarId');
		const errors: Errors = {};

		const calendarId = parseCalendarId(calendarIdInput);
		if (!calendarId.ok) errors.calendarId = calendarId.error;

		let key: ServiceAccountKey | null = null;
		const file = form.get('key');
		if (file instanceof File && file.size > 0) {
			if (file.size > MAX_KEY_FILE_BYTES) {
				errors.key = 'Die Datei ist zu groß für eine Schlüsseldatei.';
			} else {
				const parsed = parseServiceAccountKey(await file.text());
				if (parsed.ok) key = parsed.key;
				else errors.key = parsed.error;
			}
		} else if (!readCalendarSettings(db).serviceAccountEmail) {
			errors.key = 'Bitte die JSON-Schlüsseldatei des Dienstkontos auswählen.';
		}

		if (!calendarId.ok || Object.keys(errors).length > 0) {
			return fail(400, { calendarId: calendarIdInput, errors });
		}
		await saveCalendarSettings(db, { calendarId: calendarId.id, key }, me.id);
		return { saved: true };
	},

	remove: async ({ locals }) => {
		requireAdmin(locals);
		await removeCalendarSettings(db);
		return { removed: true };
	}
};

import { fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import {
	ADMIN_PIN_FIELD,
	type FieldErrors,
	FARBEN,
	confirmAdminPin,
	createPerson,
	formString,
	hashPin,
	parseNewPin,
	parsePersonFields,
	parsePersonRights,
	personRightsError
} from '#lib/server/auth/index.ts';
import { requireAdmin } from '../../admin.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => {
	requireAdmin(locals);
	return { farben: FARBEN };
};

export const actions: Actions = {
	default: async ({ request, locals }) => {
		const me = requireAdmin(locals);
		const form = await request.formData();
		const { values, errors } = parsePersonFields(db, form);
		const pin = parseNewPin(form);
		Object.assign(errors, pin.errors);
		const rights = parsePersonRights(form, { role: 'child', isAdmin: false });
		const message = personRightsError(db, null, rights);
		if (Object.keys(errors).length > 0 || message) {
			return fail(400, { values: { ...values, ...rights }, errors, message });
		}
		// Kritische Admin-Aktion: eigene PIN bestätigen (TM-03), erst nach den übrigen Prüfungen.
		const confirm = await confirmAdminPin(db, me.id, formString(form, ADMIN_PIN_FIELD));
		if (!confirm.ok) {
			const pinErrors: FieldErrors = { adminPin: confirm.message };
			return fail(confirm.status, {
				values: { ...values, ...rights },
				errors: pinErrors,
				message: null
			});
		}

		createPerson(db, me, values, rights, await hashPin(pin.pin));
		redirect(303, '/einstellungen/personen');
	}
};

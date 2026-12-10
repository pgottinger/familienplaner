import { fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { person } from '#lib/server/db/schema.ts';
import { FARBEN, hashPin, parseNewPin, parsePersonFields } from '#lib/server/auth/index.ts';
import { requireAdmin } from '../../admin';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => {
	requireAdmin(locals);
	return { farben: FARBEN };
};

export const actions: Actions = {
	default: async ({ request, locals }) => {
		requireAdmin(locals);
		const form = await request.formData();
		const { values, errors } = parsePersonFields(db, form);
		const pin = parseNewPin(form);
		Object.assign(errors, pin.errors);
		const isAdmin = form.get('isAdmin') === 'on';
		if (Object.keys(errors).length > 0) {
			return fail(400, { values: { ...values, isAdmin }, errors });
		}

		db.insert(person)
			.values({ ...values, isAdmin, pinHash: await hashPin(pin.pin) })
			.run();
		redirect(303, '/einstellungen/personen');
	}
};

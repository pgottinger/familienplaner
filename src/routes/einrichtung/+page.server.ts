import { fail, redirect } from '@sveltejs/kit';
import { dev } from '$app/env';
import { db } from '#lib/server/db/index.ts';
import { person } from '#lib/server/db/schema.ts';
import {
	FARBEN,
	countPersons,
	createSession,
	hashPin,
	parseNewPin,
	parsePersonFields,
	setSessionCookie
} from '#lib/server/auth/index.ts';
import type { Actions, PageServerLoad } from './$types';

// Nur solange es noch keine Person gibt: legt die erste Person als Admin (Rolle Eltern) an.
export const load: PageServerLoad = () => {
	if (countPersons(db) > 0) redirect(303, '/login');
	return { farben: FARBEN };
};

export const actions: Actions = {
	default: async ({ request, cookies }) => {
		if (countPersons(db) > 0) redirect(303, '/login');

		const form = await request.formData();
		const { values, errors } = parsePersonFields(db, form);
		const pin = parseNewPin(form);
		Object.assign(errors, pin.errors);
		if (Object.keys(errors).length > 0) return fail(400, { values, errors });

		const pinHash = await hashPin(pin.pin);
		// Erneut prüfen und einfügen in einer Transaktion (gegen doppeltes Absenden).
		const created = db.transaction((tx) => {
			if (countPersons(tx) > 0) return null;
			return tx
				.insert(person)
				.values({ ...values, pinHash, isAdmin: true, role: 'parent' })
				.returning({ id: person.id })
				.get();
		});
		if (!created) redirect(303, '/login');

		const s = createSession(db, created.id);
		setSessionCookie(cookies, s.token, s.expiresAt, !dev);
		redirect(303, '/');
	}
};

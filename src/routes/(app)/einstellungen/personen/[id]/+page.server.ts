import { error, fail, redirect } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import { person } from '#lib/server/db/schema.ts';
import {
	FARBEN,
	countAdmins,
	hashPin,
	invalidatePersonSessions,
	parseNewPin,
	parsePersonFields,
	remainingLockMs
} from '#lib/server/auth/index.ts';
import { requireAdmin } from '../../admin';
import type { Actions, PageServerLoad } from './$types';

function findPerson(id: string) {
	const p = db.select().from(person).where(eq(person.id, id)).get();
	if (!p) error(404, 'Person nicht gefunden.');
	return p;
}

export const load: PageServerLoad = ({ params, locals }) => {
	const me = requireAdmin(locals);
	const p = findPerson(params.id);
	return {
		target: {
			id: p.id,
			name: p.name,
			kuerzel: p.kuerzel,
			farbe: p.farbe,
			googleEmail: p.googleEmail,
			isAdmin: p.isAdmin,
			locked: remainingLockMs(p.lockedUntil, new Date()) > 0
		},
		isSelf: p.id === me.id,
		farben: FARBEN
	};
};

export const actions: Actions = {
	update: async ({ request, params, locals }) => {
		requireAdmin(locals);
		const p = findPerson(params.id);
		const form = await request.formData();
		const { values, errors } = parsePersonFields(db, form, p.id);
		const isAdmin = form.get('isAdmin') === 'on';
		if (Object.keys(errors).length > 0) {
			return fail(400, { update: { values: { ...values, isAdmin }, errors } });
		}
		if (p.isAdmin && !isAdmin && countAdmins(db) <= 1) {
			return fail(400, {
				update: {
					values: { ...values, isAdmin },
					errors: {},
					message: 'Es muss mindestens ein Admin bleiben.'
				}
			});
		}
		db.update(person)
			.set({ ...values, isAdmin })
			.where(eq(person.id, p.id))
			.run();
		return { saved: true };
	},

	resetPin: async ({ request, params, locals }) => {
		requireAdmin(locals);
		const p = findPerson(params.id);
		const form = await request.formData();
		const { pin, errors } = parseNewPin(form);
		if (Object.keys(errors).length > 0) return fail(400, { resetPin: { errors } });

		db.update(person)
			.set({ pinHash: await hashPin(pin), failedAttempts: 0, lockedUntil: null })
			.where(eq(person.id, p.id))
			.run();
		// Bestehende Sitzungen der Person beenden (die eigene aktuelle Sitzung bleibt).
		invalidatePersonSessions(db, p.id, locals.sessionId ?? undefined);
		return { pinReset: true };
	},

	delete: ({ params, locals }) => {
		const me = requireAdmin(locals);
		const p = findPerson(params.id);
		if (p.id === me.id) {
			return fail(400, { deleteError: 'Du kannst dich nicht selbst löschen.' });
		}
		if (p.isAdmin && countAdmins(db) <= 1) {
			return fail(400, { deleteError: 'Der letzte Admin kann nicht gelöscht werden.' });
		}
		db.delete(person).where(eq(person.id, p.id)).run();
		redirect(303, '/einstellungen/personen');
	}
};

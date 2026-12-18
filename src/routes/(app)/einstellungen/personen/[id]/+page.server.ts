import { error, fail, redirect } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import { person } from '#lib/server/db/schema.ts';
import {
	FARBEN,
	deletePerson,
	hashPin,
	invalidatePersonSessions,
	parseNewPin,
	parsePersonFields,
	parsePersonRights,
	remainingLockMs,
	updatePerson
} from '#lib/server/auth/index.ts';
import { toRole } from '#lib/roles.ts';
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
			role: toRole(p.role),
			locked: remainingLockMs(p.lockedUntil, new Date()) > 0
		},
		isSelf: p.id === me.id,
		farben: FARBEN
	};
};

export const actions: Actions = {
	update: async ({ request, params, locals }) => {
		const me = requireAdmin(locals);
		const form = await request.formData();
		const p = findPerson(params.id);
		const current = { role: toRole(p.role), isAdmin: p.isAdmin };
		const { values, errors } = parsePersonFields(db, form, p.id);
		const rights = parsePersonRights(form, current);
		if (Object.keys(errors).length > 0) {
			return fail(400, { update: { values: { ...values, ...rights }, errors } });
		}
		// Rollenwechsel wirkt sofort, auch für laufende Sitzungen: Der Hook liest die
		// Person bei jeder Anfrage frisch (US-1). Jeder Wechsel kommt ins Protokoll.
		const message = updatePerson(db, me, p.id, values, rights);
		if (message) {
			return fail(400, { update: { values: { ...values, ...rights }, errors: {}, message } });
		}
		return { saved: true };
	},

	resetPin: async ({ request, params, locals }) => {
		requireAdmin(locals);
		const form = await request.formData();
		const p = findPerson(params.id);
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
		const deleteError = deletePerson(db, me, p.id);
		if (deleteError) return fail(400, { deleteError });
		redirect(303, '/einstellungen/personen');
	}
};

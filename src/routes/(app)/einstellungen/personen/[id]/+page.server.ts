import { error, fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import {
	FARBEN,
	deletePerson,
	findPerson,
	parseNewPin,
	parsePersonFields,
	parsePersonRights,
	resetPin,
	updatePerson
} from '#lib/server/auth/index.ts';
import { requireAdmin } from '../../admin';
import type { Actions, PageServerLoad } from './$types';

function getPerson(id: string) {
	const p = findPerson(db, id);
	if (!p) error(404, 'Person nicht gefunden.');
	return p;
}

export const load: PageServerLoad = ({ params, locals }) => {
	const me = requireAdmin(locals);
	const p = getPerson(params.id);
	return {
		target: p,
		isSelf: p.id === me.id,
		farben: FARBEN
	};
};

export const actions: Actions = {
	update: async ({ request, params, locals }) => {
		const me = requireAdmin(locals);
		const form = await request.formData();
		const p = getPerson(params.id);
		const current = { role: p.role, isAdmin: p.isAdmin };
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
		const p = getPerson(params.id);
		const { pin, errors } = parseNewPin(form);
		if (Object.keys(errors).length > 0) return fail(400, { resetPin: { errors } });

		// Hebt die Sperre auf und beendet die Sitzungen der Person (die eigene aktuelle bleibt).
		await resetPin(db, p.id, pin, locals.sessionId ?? undefined);
		return { pinReset: true };
	},

	delete: ({ params, locals }) => {
		const me = requireAdmin(locals);
		const p = getPerson(params.id);
		const deleteError = deletePerson(db, me, p.id);
		if (deleteError) return fail(400, { deleteError });
		redirect(303, '/einstellungen/personen');
	}
};

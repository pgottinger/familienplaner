import { error, fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import {
	ADMIN_PIN_FIELD,
	type FieldErrors,
	FARBEN,
	OWN_PIN_RESET_MESSAGE,
	OWN_RIGHTS_MESSAGE,
	confirmAdminPin,
	deletePerson,
	findPerson,
	formString,
	parseNewPin,
	parsePersonFields,
	parsePersonRights,
	resetPin,
	updatePerson,
	updatePersonRights
} from '#lib/server/auth/index.ts';
import { requireAdmin } from '../../admin.ts';
import type { Actions, PageServerLoad } from './$types';

function getPerson(id: string) {
	const p = findPerson(db, id);
	if (!p) error(404, 'Person nicht gefunden.');
	return p;
}

/** Eigene PIN aus dem Formular prüfen (TM-03); Sperrlogik wie bei der Anmeldung. */
function confirmPin(me: CurrentPerson, form: FormData) {
	return confirmAdminPin(db, me.id, formString(form, ADMIN_PIN_FIELD));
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
	/** Name, Kürzel, Farbe, Google-E-Mail. Rolle und Admin-Recht nur über `rights` (mit PIN). */
	update: async ({ request, params, locals }) => {
		const me = requireAdmin(locals);
		const form = await request.formData();
		const p = getPerson(params.id);
		const current = { role: p.role, isAdmin: p.isAdmin };
		const { values, errors } = parsePersonFields(db, form, p.id);
		if (Object.keys(errors).length > 0) {
			return fail(400, { update: { values: { ...values, ...current }, errors } });
		}
		// Rechte bleiben hier immer, wie sie sind – auch wenn jemand die Felder mitschickt.
		const message = updatePerson(db, me, p.id, values, current);
		if (message) {
			return fail(400, { update: { values: { ...values, ...current }, errors: {}, message } });
		}
		return { saved: true };
	},

	/**
	 * Rolle und Admin-Recht ändern (kritisch, TM-03: mit eigener PIN). Wirkt sofort, auch für
	 * laufende Sitzungen: Der Hook liest die Person bei jeder Anfrage frisch (US-1). Jeder
	 * Wechsel kommt ins Protokoll.
	 */
	rights: async ({ request, params, locals }) => {
		const me = requireAdmin(locals);
		const form = await request.formData();
		const p = getPerson(params.id);
		const rights = parsePersonRights(form, { role: p.role, isAdmin: p.isAdmin });
		if (p.id === me.id) return fail(400, { rights: { ...rights, message: OWN_RIGHTS_MESSAGE } });
		const confirm = await confirmPin(me, form);
		if (!confirm.ok) {
			return fail(confirm.status, { rights: { ...rights, adminPin: confirm.message } });
		}
		const message = updatePersonRights(db, me, p.id, rights);
		if (message) return fail(400, { rights: { ...rights, message } });
		return { rightsSaved: true };
	},

	/** PIN einer anderen Person neu setzen (mit eigener PIN); die eigene nur unter „Mein Konto“. */
	resetPin: async ({ request, params, locals }) => {
		const me = requireAdmin(locals);
		const form = await request.formData();
		const p = getPerson(params.id);
		const noErrors: FieldErrors = {};
		if (p.id === me.id)
			return fail(400, { resetPin: { errors: noErrors, message: OWN_PIN_RESET_MESSAGE } });
		const { pin, errors } = parseNewPin(form);
		if (Object.keys(errors).length > 0) return fail(400, { resetPin: { errors } });
		const confirm = await confirmPin(me, form);
		if (!confirm.ok) {
			const pinErrors: FieldErrors = { adminPin: confirm.message };
			return fail(confirm.status, { resetPin: { errors: pinErrors } });
		}

		// Hebt die Sperre auf und beendet die Sitzungen der Person.
		await resetPin(db, p.id, pin);
		return { pinReset: true };
	},

	delete: async ({ request, params, locals }) => {
		const me = requireAdmin(locals);
		const form = await request.formData();
		const p = getPerson(params.id);
		if (p.id === me.id) return fail(400, { deleteError: 'Du kannst dich nicht selbst löschen.' });
		const confirm = await confirmPin(me, form);
		if (!confirm.ok) return fail(confirm.status, { deletePinError: confirm.message });
		const deleteError = deletePerson(db, me, p.id);
		if (deleteError) return fail(400, { deleteError });
		redirect(303, '/einstellungen/personen');
	}
};

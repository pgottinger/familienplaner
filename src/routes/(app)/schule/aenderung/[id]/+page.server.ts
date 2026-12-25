import { error, fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { actingPersonId } from '#lib/server/auth/index.ts';
import {
	getChange,
	isUuid,
	listChildren,
	loadPlans,
	parseChangeForm,
	saveChange
} from '#lib/server/school/index.ts';
import { dayHref, notify, requirePerson } from '../../shared.server.ts';
import type { Actions, PageServerLoad } from './$types';

function findChange(id: string) {
	const change = isUuid(id) ? getChange(db, id) : undefined;
	if (!change) error(404, 'Änderung nicht gefunden.');
	return change;
}

/** Änderung für einen Tag ändern (US-7), auch am Familiengerät (E-5). Das Kind bleibt. */
export const load: PageServerLoad = ({ locals, params }) => {
	requirePerson(locals);
	const change = findChange(params.id);
	const child = listChildren(db).find((c) => c.id === change.personId);
	if (!child) error(404, 'Kind nicht gefunden.');
	return {
		id: change.id,
		child: { id: child.id, name: child.name },
		plans: loadPlans(db, [child.id]),
		values: {
			personId: child.id,
			date: change.date,
			kind: change.kind,
			periods: change.periods ? change.periods.split(',') : [],
			endTime: change.endTime ?? '',
			reason: change.reason ?? '',
			bring: change.bring ?? '',
			note: change.note ?? ''
		}
	};
};

export const actions: Actions = {
	default: async ({ request, locals, params }) => {
		const me = requirePerson(locals);
		const change = findChange(params.id);
		const form = await request.formData();
		// Das Kind einer Änderung ändert sich nicht.
		form.set('person', change.personId);
		const { values, data, errors } = parseChangeForm(form);
		if (!data) return fail(400, { values, errors, error: null });
		const result = saveChange(db, change.id, data, actingPersonId(locals));
		if (!result.ok) return fail(400, { values, errors, error: result.error });
		notify(me);
		redirect(303, dayHref(data.personId, data.date));
	}
};

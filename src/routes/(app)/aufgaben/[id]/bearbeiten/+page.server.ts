import { error, fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import {
	choreExists,
	deleteChore,
	getChoreValues,
	parseChoreForm,
	saveChore
} from '#lib/server/chores/index.ts';
import { listPersonRefs } from '#lib/server/auth/index.ts';
import { todayInBerlin } from '#lib/dates.ts';
import { CHORE_FILTER, keepQuery } from '#lib/keep-query.ts';
import { notify, requirePerson } from '../../shared.server.ts';
import type { Actions, PageServerLoad } from './$types';

function requireChore(id: string) {
	if (!choreExists(db, id)) error(404, 'Aufgabe nicht gefunden.');
}

export const load: PageServerLoad = ({ params }) => {
	const chore = getChoreValues(db, params.id, todayInBerlin());
	if (!chore) error(404, 'Aufgabe nicht gefunden.');
	return { ...chore, persons: listPersonRefs(db) };
};

export const actions: Actions = {
	save: async ({ request, locals, params, url }) => {
		const me = requirePerson(locals);
		requireChore(params.id);
		const { values, errors } = parseChoreForm(db, await request.formData());
		if (Object.keys(errors).length > 0) return fail(400, { values, errors });
		saveChore(db, params.id, values, todayInBerlin());
		notify(me);
		redirect(303, `/aufgaben/${params.id}${keepQuery(url.searchParams, CHORE_FILTER)}`);
	},
	delete: ({ locals, params, url }) => {
		const me = requirePerson(locals);
		deleteChore(db, params.id);
		notify(me);
		redirect(303, `/aufgaben${keepQuery(url.searchParams, CHORE_FILTER)}`);
	}
};

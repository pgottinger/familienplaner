import { fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { newChoreValues, parseChoreForm, saveChore } from '#lib/server/chores/index.ts';
import { listPersonRefs } from '#lib/server/auth/index.ts';
import { todayInBerlin } from '#lib/dates.ts';
import { CHORE_FILTER, keepQuery } from '#lib/keep-query.ts';
import { notify, requirePerson } from '../shared.server.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = () => ({
	values: newChoreValues(db),
	persons: listPersonRefs(db)
});

export const actions: Actions = {
	default: async ({ request, locals, url }) => {
		const me = requirePerson(locals);
		const { values, errors } = parseChoreForm(db, await request.formData());
		if (Object.keys(errors).length > 0) return fail(400, { values, errors });
		saveChore(db, null, values, todayInBerlin());
		notify(me);
		redirect(303, `/aufgaben${keepQuery(url.searchParams, CHORE_FILTER)}`);
	}
};

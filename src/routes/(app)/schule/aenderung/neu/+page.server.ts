import { fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { actingPersonId } from '#lib/server/auth/index.ts';
import {
	changesBetween,
	childrenWithPlans,
	loadPlans,
	parseChangeForm,
	saveChange
} from '#lib/server/school/index.ts';
import { focusDate } from '#lib/school/focus.ts';
import { isValidDate } from '#lib/dates.ts';
import { chooseChild, dayHref, notify, requirePerson } from '../../shared.server.ts';
import type { Actions, PageServerLoad } from './$types';

/**
 * Neue Änderung für einen Tag (US-7), auch am Familiengerät (E-5). Kind und Tag kommen aus der
 * Tagesansicht (`?kind=&tag=`). Gibt es für diesen Tag schon eine, öffnet sich diese.
 */
export const load: PageServerLoad = ({ locals, url, cookies }) => {
	requirePerson(locals);
	const children = childrenWithPlans(db);
	const child = chooseChild(children, url, cookies, locals);
	const requested = url.searchParams.get('tag');
	const date = requested && isValidDate(requested) ? requested : focusDate(new Date());
	if (child) {
		const existing = changesBetween(db, [child.id], date, date)[0];
		if (existing) redirect(303, `/schule/aenderung/${existing.id}`);
	}
	return {
		children: children.map(({ id, name }) => ({ id, name })),
		plans: loadPlans(
			db,
			children.map((c) => c.id)
		),
		values: {
			personId: child?.id ?? '',
			date,
			kind: 'cancel',
			periods: [] as string[],
			endTime: '',
			reason: '',
			bring: '',
			note: ''
		}
	};
};

export const actions: Actions = {
	default: async ({ request, locals }) => {
		const me = requirePerson(locals);
		const { values, data, errors } = parseChangeForm(await request.formData());
		if (!data) return fail(400, { values, errors, error: null });
		const result = saveChange(db, null, data, actingPersonId(locals));
		if (!result.ok) return fail(400, { values, errors, error: result.error });
		notify(me);
		redirect(303, dayHref(data.personId, data.date));
	}
};

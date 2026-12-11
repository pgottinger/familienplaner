import { fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { createEvent, getCalendarStatus } from '#lib/server/calendar/index.ts';
import { parseEventForm } from '#lib/server/calendar/event-form.ts';
import { todayInBerlin } from '#lib/server/todos/index.ts';
import { defaultEventValues, formValues } from '#lib/calendar/event-defaults.ts';
import { calendarUrl, loadPersons, parseView } from '../shared.server.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ url }) => {
	if (!getCalendarStatus(db).configured) redirect(303, '/kalender');
	const persons = loadPersons();
	const personParam = url.searchParams.get('person');
	const person = persons.some((p) => p.id === personParam) ? personParam : null;
	return {
		persons,
		view: parseView(url.searchParams.get('ansicht')),
		defaults: defaultEventValues(todayInBerlin(), url.searchParams.get('datum'), person, new Date())
	};
};

export const actions: Actions = {
	default: async ({ request, url }) => {
		if (!getCalendarStatus(db).configured) redirect(303, '/kalender');
		const form = await request.formData();
		const persons = loadPersons();
		const parsed = parseEventForm(
			form,
			persons.map((p) => p.id)
		);
		if (!parsed.ok) {
			return fail(400, {
				errors: parsed.errors,
				values: { ...formValues(form), ...parsed.values }
			});
		}

		const result = await createEvent(parsed.event);
		if (!result.ok) {
			return fail(502, { error: result.error, errors: {}, values: formValues(form) });
		}

		redirect(
			303,
			calendarUrl(
				parsed.event.startDate.slice(0, 7),
				parseView(url.searchParams.get('ansicht')),
				'angelegt'
			)
		);
	}
};

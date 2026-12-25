import { fail, redirect } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import { calendarEvent } from '#lib/server/db/schema.ts';
import {
	deleteEvent,
	getCalendarStatus,
	getEditableEvent,
	updateEvent
} from '#lib/server/calendar/index.ts';
import { parseEventForm } from '#lib/server/calendar/event-form.ts';
import { todayInBerlin } from '#lib/server/todos/index.ts';
import { eventToFormValues, formValues } from '#lib/calendar/event-defaults.ts';
import { webUrlOrNull } from '#lib/url.ts';
import type { EditScope } from '#lib/calendar/types.ts';
import { calendarUrl, loadPersons, parseView } from '../../../shared.server.ts';
import type { Actions, PageServerLoad } from './$types';

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

function scopeOf(url: URL): EditScope {
	return url.searchParams.get('serie') === '1' ? 'series' : 'instance';
}

export const load: PageServerLoad = async ({ params, url }) => {
	if (!getCalendarStatus(db).configured) redirect(303, '/kalender');
	const scope = scopeOf(url);
	const view = parseView(url.searchParams.get('ansicht'));
	const confirmDelete = url.searchParams.get('loeschen') === '1';
	// Frisch aus Google lesen – der Cache kann veraltet sein.
	const result = await getEditableEvent(params.id, scope);
	if (!result.ok) {
		// Link zu Google aus dem lokalen Abgleich, z. B. für Serien, die nur dort änderbar sind.
		const cached = db
			.select({ htmlLink: calendarEvent.htmlLink })
			.from(calendarEvent)
			.where(eq(calendarEvent.id, params.id))
			.get();
		return {
			persons: [],
			view,
			scope,
			confirmDelete,
			loadError: result.error,
			googleLink: webUrlOrNull(cached?.htmlLink),
			editable: null
		};
	}
	return {
		persons: loadPersons(),
		view,
		scope,
		confirmDelete,
		loadError: null,
		googleLink: webUrlOrNull(result.event.htmlLink),
		editable: {
			...result.event,
			// Live aus Google gelesen: nur http(s)-Links ausgeben (TM-07).
			htmlLink: webUrlOrNull(result.event.htmlLink),
			values: eventToFormValues(result.event.event)
		}
	};
};

export const actions: Actions = {
	save: async ({ request, params, url }) => {
		if (!getCalendarStatus(db).configured) redirect(303, '/kalender');
		const form = await request.formData();
		const parsed = parseEventForm(
			form,
			loadPersons().map((p) => p.id)
		);
		if (!parsed.ok) {
			return fail(400, {
				errors: parsed.errors,
				values: { ...formValues(form), ...parsed.values }
			});
		}
		const result = await updateEvent(params.id, scopeOf(url), parsed.event);
		if (!result.ok) {
			return fail(502, { error: result.error, errors: {}, values: formValues(form) });
		}
		redirect(
			303,
			calendarUrl(
				parsed.event.startDate.slice(0, 7),
				parseView(url.searchParams.get('ansicht')),
				'geaendert'
			)
		);
	},

	delete: async ({ request, params, url }) => {
		if (!getCalendarStatus(db).configured) redirect(303, '/kalender');
		const form = await request.formData();
		const scope: EditScope = form.get('scope') === 'series' ? 'series' : 'instance';
		const monthField = form.get('monat');
		const month = typeof monthField === 'string' ? monthField : '';
		const result = await deleteEvent(params.id, scope);
		if (!result.ok) return fail(502, { deleteError: result.error });
		redirect(
			303,
			calendarUrl(
				MONTH_RE.test(month) ? month : todayInBerlin().slice(0, 7),
				parseView(url.searchParams.get('ansicht')),
				'geloescht'
			)
		);
	}
};

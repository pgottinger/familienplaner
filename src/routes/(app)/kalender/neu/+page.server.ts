import { fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { createEvent, getCalendarStatus } from '#lib/server/calendar/index.ts';
import { parseEventForm } from '#lib/server/calendar/event-form.ts';
import { todayInBerlin } from '#lib/server/todos/index.ts';
import { defaultEventValues, formValues } from '#lib/calendar/event-defaults.ts';
import { publish } from '#lib/server/events.ts';
import { attachFormFiles } from '../../attachment-actions.server.ts';
import { calendarUrl, loadPersons, parseView } from '../shared.server.ts';
import type { Actions, PageServerLoad } from './$types';

const EVENT_NOT_SYNCED =
	'Die Fotos konnten nicht angehängt werden, weil der Termin noch nicht abgeglichen ist. Bitte am Termin erneut hinzufügen.';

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
	default: async ({ request, url, locals }) => {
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

		const href = (termin: string | null) =>
			calendarUrl(
				parsed.event.startDate.slice(0, 7),
				parseView(url.searchParams.get('ansicht')),
				'angelegt',
				termin
			);

		// Fotos beim Anlegen: ohne JavaScript im selben Formular; mit JavaScript meldet der
		// Browser nur ihre Anzahl (`photoCount`) und lädt sie nach der Weiterleitung zum
		// geöffneten Termin einzeln hoch. Fotos hängen am Cache-Eintrag (Serie: erste Instanz).
		const hasFiles = form.getAll('file').some((f) => f instanceof File && f.size > 0);
		if (!hasFiles && !(Number(form.get('photoCount')) > 0)) redirect(303, href(null));
		const termin = result.cachedId;
		if (hasFiles) {
			const photos = termin
				? await attachFormFiles(locals, form, { kind: 'event', id: termin })
				: { added: [], errors: [EVENT_NOT_SYNCED] };
			if (photos.added.length > 0) publish({ topic: 'calendar', personId: locals.person?.id });
			// Termin steht schon – Fehler hier zeigen (mit Link) statt erneut anzulegen.
			if (photos.errors.length > 0)
				return { created: { href: href(termin), errors: photos.errors } };
		}
		redirect(303, href(termin));
	}
};

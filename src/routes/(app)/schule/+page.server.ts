import { fail } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { formString } from '#lib/server/auth/persons.ts';
import { todayInBerlin } from '#lib/server/todos/index.ts';
import {
	childrenWithPlans,
	daysFor,
	deleteChange,
	isUuid,
	listChildren,
	planFor,
	restoreChange
} from '#lib/server/school/index.ts';
import { focusDate } from '#lib/school/focus.ts';
import { isDate } from '#lib/school/time.ts';
import { schoolWeek } from '#lib/school/view.ts';
import { chooseChild, notify, requirePerson } from './shared.server.ts';
import type { Actions, PageServerLoad } from './$types';

/** Stundenplan eines Kindes: ein Tag (Standard) oder die Woche (`?ansicht=woche`). */
export const load: PageServerLoad = ({ locals, url, cookies, depends }) => {
	depends('live:school');
	requirePerson(locals);
	const children = childrenWithPlans(db);
	const child = chooseChild(children, url, cookies, locals);
	const today = todayInBerlin();
	const focus = focusDate(new Date());
	const requested = url.searchParams.get('tag');
	const date = requested && isDate(requested) ? requested : focus;
	const week = url.searchParams.get('ansicht') === 'woche';
	const dates = week ? schoolWeek(date) : [date];
	return {
		children,
		// Gibt es überhaupt Kinder? Sonst erklärt der leere Zustand die Rolle „Kind“.
		anyChild: children.length > 0 || listChildren(db).length > 0,
		child,
		today,
		focus,
		date,
		week,
		days: child ? daysFor(db, child.id, dates) : [],
		// Zeilen der Wochenansicht: Zeitraster des am Tag gültigen Plans.
		periods: child ? (planFor(db, child.id, date)?.periods ?? []) : []
	};
};

export const actions: Actions = {
	/**
	 * Änderung löschen (von ihrer Bearbeiten-Seite, auch am Familiengerät): sofort, mit
	 * „Rückgängig“ auf dieser Seite. Kind und Tag stehen in der Query, damit derselbe Tag kommt.
	 */
	deleteChange: async ({ request, locals }) => {
		const me = requirePerson(locals);
		const id = formString(await request.formData(), 'id');
		const deleted = isUuid(id) ? deleteChange(db, id) : undefined;
		if (!deleted) return fail(404, { changeError: 'Die Änderung fehlt.' });
		notify(me);
		return { deletedChange: deleted };
	},

	/** „Rückgängig“: Änderung mit denselben Werten, Urheber und Zeitpunkt wieder anlegen. */
	restoreChange: async ({ request, locals }) => {
		const me = requirePerson(locals);
		const form = await request.formData();
		const result = restoreChange(db, {
			personId: formString(form, 'person'),
			date: formString(form, 'date'),
			kind: formString(form, 'kind'),
			periods: form.getAll('periods').filter((v): v is string => typeof v === 'string'),
			endTime: formString(form, 'endTime'),
			reason: formString(form, 'reason'),
			bring: formString(form, 'bring'),
			note: formString(form, 'note'),
			createdBy: formString(form, 'createdBy') || null,
			createdAt: Number(formString(form, 'createdAt'))
		});
		if (!result.ok) return fail(400, { changeError: result.error });
		notify(me);
		return { restoredChange: true };
	}
};

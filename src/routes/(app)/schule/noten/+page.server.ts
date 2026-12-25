import { fail } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { actingPersonId } from '#lib/server/auth/index.ts';
import { formString } from '#lib/server/auth/persons.ts';
import { todayInBerlin } from '#lib/server/todos/index.ts';
import {
	deleteGrade,
	gradeSubjectChoices,
	isUuid,
	listChildren,
	listGrades,
	parseGradeForm,
	restoreGrade,
	saveGrade
} from '#lib/server/school/index.ts';
import { chooseChild, notify, requirePerson } from '../shared.server.ts';
import type { Actions, PageServerLoad } from './$types';

/** Noten eines Kindes (Nachtrag zu #66): einfache Liste, die neueste oben. */
export const load: PageServerLoad = ({ locals, url, cookies, depends }) => {
	depends('live:school');
	requirePerson(locals);
	const children = listChildren(db);
	const child = chooseChild(children, url, cookies, locals);
	const today = todayInBerlin();
	return {
		children,
		child,
		today,
		grades: child
			? listGrades(db, child.id).map(({ id, date, subject, grade, note }) => ({
					id,
					date,
					subject,
					grade,
					note
				}))
			: [],
		subjects: child ? gradeSubjectChoices(db, child.id, today) : []
	};
};

export const actions: Actions = {
	add: async ({ request, locals }) => {
		const me = requirePerson(locals);
		const { values, data, errors } = parseGradeForm(await request.formData());
		if (!data) return fail(400, { add: { values, errors, error: null } });
		const result = saveGrade(db, null, data, actingPersonId(locals));
		if (!result.ok) return fail(400, { add: { values, errors, error: result.error } });
		notify(me);
		return { added: result.id };
	},

	/** Löschen (von der Bearbeiten-Seite): sofort, mit „Rückgängig“ auf dieser Seite. */
	delete: async ({ request, locals }) => {
		const me = requirePerson(locals);
		const id = formString(await request.formData(), 'id');
		const deleted = isUuid(id) ? deleteGrade(db, id) : undefined;
		if (!deleted) return fail(404, { deleteError: 'Die Note fehlt.' });
		notify(me);
		return { deleted };
	},

	restore: async ({ request, locals }) => {
		const me = requirePerson(locals);
		const form = await request.formData();
		const result = restoreGrade(db, {
			personId: formString(form, 'person'),
			date: formString(form, 'date'),
			subject: formString(form, 'subject'),
			grade: formString(form, 'grade'),
			note: formString(form, 'note'),
			createdBy: formString(form, 'createdBy') || null,
			createdAt: Number(formString(form, 'createdAt'))
		});
		if (!result.ok) return fail(400, { deleteError: result.error });
		notify(me);
		return { restored: true };
	}
};

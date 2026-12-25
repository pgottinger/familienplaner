import { error, fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import {
	getGrade,
	gradeSubjectChoices,
	isUuid,
	listChildren,
	parseGradeForm,
	saveGrade
} from '#lib/server/school/index.ts';
import { actingPersonId } from '#lib/server/auth/index.ts';
import { notify, requirePerson } from '../../shared.server.ts';
import type { Actions, PageServerLoad } from './$types';

function findGrade(id: string) {
	const grade = isUuid(id) ? getGrade(db, id) : undefined;
	if (!grade) error(404, 'Note nicht gefunden.');
	return grade;
}

export const load: PageServerLoad = ({ locals, params }) => {
	requirePerson(locals);
	const grade = findGrade(params.id);
	const child = listChildren(db).find((c) => c.id === grade.personId);
	if (!child) error(404, 'Kind nicht gefunden.');
	return {
		id: grade.id,
		child,
		values: {
			date: grade.date,
			subject: grade.subject,
			grade: grade.grade,
			note: grade.note ?? ''
		},
		// Fächer des Plans, der am Tag der Note galt; ihr Fach bleibt immer wählbar.
		subjects: gradeSubjectChoices(db, child.id, grade.date, grade.subject)
	};
};

export const actions: Actions = {
	default: async ({ request, locals, params }) => {
		const me = requirePerson(locals);
		const grade = findGrade(params.id);
		const form = await request.formData();
		// Das Kind einer Note ändert sich nicht.
		form.set('person', grade.personId);
		const { values, data, errors } = parseGradeForm(form);
		if (!data) return fail(400, { values, errors, error: null });
		const result = saveGrade(db, grade.id, data, actingPersonId(locals));
		if (!result.ok) return fail(400, { values, errors, error: result.error });
		notify(me);
		redirect(303, `/schule/noten?kind=${grade.personId}`);
	}
};

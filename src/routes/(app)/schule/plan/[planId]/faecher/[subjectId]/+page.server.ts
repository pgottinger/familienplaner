import { error, fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import {
	deleteSubject,
	parseSubjectForm,
	planDetail,
	saveSubject
} from '#lib/server/school/index.ts';
import { findPlan, notify, planChild, requireEditor } from '../../../../shared.server.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, params }) => {
	requireEditor(locals);
	const plan = planDetail(db, findPlan(params.planId).id)!;
	const subject = plan.subjects.find((s) => s.id === params.subjectId);
	if (!subject) error(404, 'Fach nicht gefunden.');
	return {
		planId: plan.id,
		child: planChild(plan.personId),
		subject,
		lessons: plan.lessons.filter((l) => l.subjectId === subject.id).length
	};
};

export const actions: Actions = {
	save: async ({ request, locals, params }) => {
		const me = requireEditor(locals);
		const plan = findPlan(params.planId);
		const { values, errors } = parseSubjectForm(await request.formData());
		if (Object.keys(errors).length > 0) return fail(400, { values, errors });
		const result = saveSubject(db, plan.id, params.subjectId, values);
		if (!result.ok) return fail(400, { values, errors: { name: result.error } });
		notify(me);
		redirect(303, `/schule/plan/${plan.id}/faecher`);
	},

	delete: ({ locals, params }) => {
		const me = requireEditor(locals);
		const plan = findPlan(params.planId);
		if (!deleteSubject(db, plan.id, params.subjectId)) error(404, 'Fach nicht gefunden.');
		notify(me);
		redirect(303, `/schule/plan/${plan.id}/faecher`);
	}
};

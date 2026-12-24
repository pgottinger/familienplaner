import { fail } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { parseSubjectForm, planDetail, saveSubject } from '#lib/server/school/index.ts';
import { findPlan, notify, planChild, requireEditor } from '../../../shared.server.ts';
import type { Actions, PageServerLoad } from './$types';

/** Fächer eines Plans (Bild 5): alphabetisch, mit Anzahl der Stunden je Woche. */
export const load: PageServerLoad = ({ locals, params, depends }) => {
	depends('live:school');
	requireEditor(locals);
	const plan = planDetail(db, findPlan(params.planId).id)!;
	return {
		planId: plan.id,
		child: planChild(plan.personId),
		subjects: plan.subjects.map((s) => ({
			...s,
			lessons: plan.lessons.filter((l) => l.subjectId === s.id).length
		}))
	};
};

export const actions: Actions = {
	/** Neues Fach: der Name genügt, Kürzel und Farbe schlägt die App vor (US-1). */
	add: async ({ request, locals, params }) => {
		const me = requireEditor(locals);
		const plan = findPlan(params.planId);
		const { values, errors } = parseSubjectForm(await request.formData());
		if (Object.keys(errors).length > 0) return fail(400, { values, errors, error: null });
		const result = saveSubject(db, plan.id, null, values);
		if (!result.ok) return fail(400, { values, errors: { name: result.error }, error: null });
		notify(me);
		return { added: result.id };
	}
};

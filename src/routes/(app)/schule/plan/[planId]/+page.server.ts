import { fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import {
	deletePlan,
	listPlans,
	parseLessonForm,
	parseWeekday,
	planDetail,
	setLesson,
	setValidFrom
} from '#lib/server/school/index.ts';
import { formString } from '#lib/server/auth/persons.ts';
import { planWeekday } from '#lib/school/day.ts';
import { focusDate } from '#lib/school/focus.ts';
import { isValidDate } from '#lib/dates.ts';
import { findPlan, notify, planChild, requirePerson } from '../../shared.server.ts';
import type { Actions, PageServerLoad } from './$types';

/** Plan bearbeiten (Bild 4): Gültigkeit, Verweise auf Raster/Fächer/Betreuung, ein Wochentag. */
export const load: PageServerLoad = ({ locals, params, url, depends }) => {
	depends('live:school');
	requirePerson(locals);
	const plan = planDetail(db, findPlan(params.planId).id)!;
	const child = planChild(plan.personId);
	const summary = listPlans(db, child.id).find((p) => p.id === plan.id)!;
	const weekday =
		parseWeekday(url.searchParams.get('tag') ?? '') ?? (planWeekday(focusDate(new Date())) || 1);
	return {
		plan,
		child,
		validTo: summary.validTo,
		weekday,
		lessons: Object.fromEntries(
			plan.lessons.filter((l) => l.weekday === weekday).map((l) => [l.period, l.subjectId])
		)
	};
};

export const actions: Actions = {
	validFrom: async ({ request, locals, params }) => {
		const me = requirePerson(locals);
		const plan = findPlan(params.planId);
		const validFrom = formString(await request.formData(), 'validFrom');
		if (!isValidDate(validFrom))
			return fail(400, { validFromError: 'Bitte ein gültiges Datum eingeben.', validFrom });
		const result = setValidFrom(db, plan.id, validFrom);
		if (!result.ok) return fail(400, { validFromError: result.error, validFrom });
		notify(me);
		return { validFromSaved: true };
	},

	/** Eine Stunde setzen oder leeren (Chip-Tipp bzw. Auswahlfeld ohne JavaScript). */
	lesson: async ({ request, locals, params }) => {
		const me = requirePerson(locals);
		const plan = findPlan(params.planId);
		const lesson = parseLessonForm(await request.formData());
		if (!lesson) return fail(400, { lessonError: 'Ungültige Stunde.' });
		const result = setLesson(db, plan.id, lesson);
		if (!result.ok) return fail(400, { lessonError: result.error });
		notify(me);
		return { lessonSaved: lesson.period };
	},

	delete: ({ locals, params }) => {
		const me = requirePerson(locals);
		const plan = findPlan(params.planId);
		deletePlan(db, plan.id);
		notify(me);
		redirect(303, `/schule/plaene?kind=${plan.personId}`);
	}
};

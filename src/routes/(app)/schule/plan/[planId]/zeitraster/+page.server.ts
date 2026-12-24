import { fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { parsePeriodsForm, planDetail, setPeriods } from '#lib/server/school/index.ts';
import { findPlan, notify, planChild, requireEditor } from '../../../shared.server.ts';
import type { Actions, PageServerLoad } from './$types';

/** Zeitraster: Beginn und Ende je Stunde. */
export const load: PageServerLoad = ({ locals, params }) => {
	requireEditor(locals);
	const plan = planDetail(db, findPlan(params.planId).id)!;
	return {
		planId: plan.id,
		child: planChild(plan.personId),
		periods: plan.periods.map(({ start, end }) => ({ start, end }))
	};
};

const noRows: Record<number, string> = {};

export const actions: Actions = {
	default: async ({ request, locals, params }) => {
		const me = requireEditor(locals);
		const plan = findPlan(params.planId);
		const { values, periods, error, rows } = parsePeriodsForm(await request.formData());
		if (!periods) return fail(400, { values, error, rows });
		const result = setPeriods(db, plan.id, periods);
		if (!result.ok) return fail(400, { values, error: result.error, rows: noRows });
		notify(me);
		redirect(303, `/schule/plan/${plan.id}`);
	}
};

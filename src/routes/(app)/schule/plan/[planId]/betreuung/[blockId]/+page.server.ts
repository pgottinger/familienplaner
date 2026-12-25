import { error, fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { parseBlockForm, planDetail, saveBlock } from '#lib/server/school/index.ts';
import { findPlan, notify, planChild, requirePerson } from '../../../../shared.server.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, params }) => {
	requirePerson(locals);
	const plan = planDetail(db, findPlan(params.planId).id)!;
	const block = plan.blocks.find((b) => b.id === params.blockId);
	if (!block) error(404, 'Eintrag nicht gefunden.');
	return { planId: plan.id, child: planChild(plan.personId), block };
};

export const actions: Actions = {
	default: async ({ request, locals, params }) => {
		const me = requirePerson(locals);
		const plan = findPlan(params.planId);
		const { values, data, errors } = parseBlockForm(await request.formData());
		if (!data) return fail(400, { values, errors, error: null });
		const result = saveBlock(db, plan.id, params.blockId, data);
		if (!result.ok) return fail(400, { values, errors, error: result.error });
		notify(me);
		redirect(303, `/schule/plan/${plan.id}/betreuung`);
	}
};

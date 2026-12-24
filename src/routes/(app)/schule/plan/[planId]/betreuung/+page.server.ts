import { fail } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import {
	deleteBlock,
	isUuid,
	parseBlockForm,
	planDetail,
	saveBlock
} from '#lib/server/school/index.ts';
import { formString } from '#lib/server/auth/persons.ts';
import { findPlan, notify, planChild, requireEditor } from '../../../shared.server.ts';
import type { Actions, PageServerLoad } from './$types';

/** Betreuung und AGs eines Plans (US-8): Einträge mit eigener Uhrzeit statt Stunde. */
export const load: PageServerLoad = ({ locals, params, depends }) => {
	depends('live:school');
	requireEditor(locals);
	const plan = planDetail(db, findPlan(params.planId).id)!;
	return { planId: plan.id, child: planChild(plan.personId), blocks: plan.blocks };
};

export const actions: Actions = {
	add: async ({ request, locals, params }) => {
		const me = requireEditor(locals);
		const plan = findPlan(params.planId);
		const { values, data, errors } = parseBlockForm(await request.formData());
		if (!data) return fail(400, { add: { values, errors, error: null } });
		const result = saveBlock(db, plan.id, null, data);
		if (!result.ok) return fail(400, { add: { values, errors, error: result.error } });
		notify(me);
		return { added: result.id };
	},

	/** Löschen (von der Bearbeiten-Seite): sofort, mit „Rückgängig“ auf dieser Seite. */
	delete: async ({ request, locals, params }) => {
		const me = requireEditor(locals);
		const plan = findPlan(params.planId);
		const id = formString(await request.formData(), 'id');
		const block = planDetail(db, plan.id)!.blocks.find((b) => b.id === id);
		if (!isUuid(id) || !block || !deleteBlock(db, plan.id, id)) {
			return fail(404, { deleteError: 'Der Eintrag fehlt.' });
		}
		notify(me);
		const { weekday, start, end, title, kind } = block;
		return { deleted: { weekday, start, end, title, kind } };
	},

	/** „Rückgängig“: Eintrag mit denselben Werten wieder anlegen. */
	restore: async ({ request, locals, params }) => {
		const me = requireEditor(locals);
		const plan = findPlan(params.planId);
		const { data } = parseBlockForm(await request.formData());
		if (!data || !saveBlock(db, plan.id, null, data).ok) {
			return fail(400, { deleteError: 'Wiederherstellen ging nicht.' });
		}
		notify(me);
		return { restored: true };
	}
};

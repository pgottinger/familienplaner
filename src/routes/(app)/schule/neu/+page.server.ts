import { fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { createPlan, listChildren, listPlans, parsePlanForm } from '#lib/server/school/index.ts';
import { actingPersonId } from '#lib/server/auth/index.ts';
import { focusDate } from '#lib/school/focus.ts';
import { notify, requireEditor } from '../shared.server.ts';
import type { Actions, PageServerLoad } from './$types';

/** Neuer Plan: leer mit Zeitraster-Vorlage oder als Kopie (US-1, US-9). */
export const load: PageServerLoad = ({ locals, url }) => {
	requireEditor(locals);
	const children = listChildren(db);
	const kind = url.searchParams.get('kind') ?? '';
	const copy = url.searchParams.get('kopie') ?? '';
	const plans = children.flatMap((c) =>
		listPlans(db, c.id).map((p) => ({ ...p, personId: c.id, childName: c.name }))
	);
	// Ohne Angabe: Kopie des neuesten Plans des Kindes (zum Halbjahr der häufigste Fall).
	const latest = plans.filter((p) => p.personId === kind).at(-1);
	return {
		children,
		plans,
		values: {
			personId: children.some((c) => c.id === kind) ? kind : (children[0]?.id ?? ''),
			validFrom: focusDate(new Date()),
			copyFromId: plans.some((p) => p.id === copy) ? copy : (latest?.id ?? '')
		}
	};
};

export const actions: Actions = {
	default: async ({ request, locals }) => {
		const me = requireEditor(locals);
		const { values, errors } = parsePlanForm(await request.formData());
		if (Object.keys(errors).length > 0) return fail(400, { values, errors, error: null });
		const result = createPlan(db, values, actingPersonId(locals));
		if (!result.ok) return fail(400, { values, errors: {}, error: result.error });
		notify(me);
		redirect(303, `/schule/plan/${result.id}`);
	}
};

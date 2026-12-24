import { fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import {
	calendarYear,
	createSubsidyRule,
	emptyRuleValues,
	parseRuleForm,
	ruleValues
} from '#lib/server/finance/index.ts';
import { notifyFinance, requireFinance } from '../../../../shared.server.ts';
import { modelOr404 } from '../../model.server.ts';
import type { Actions, PageServerLoad } from './$types';

/**
 * Neue Fassung ab einem Jahr (US-16): vorbelegt mit der neuesten Fassung und dem Folgejahr,
 * damit nach einer Gesetzesänderung nur die geänderten Werte angepasst werden müssen.
 */
export const load: PageServerLoad = (event) => {
	requireFinance(event);
	const m = modelOr404(event.params.id);
	const last = m.rules.at(-1);
	const fromYear = last ? last.fromYear + 1 : calendarYear(new Date()) + 1;
	return {
		model: { id: m.id, name: m.name },
		values:
			last && last.params
				? {
						...ruleValues({ ...last, params: last.params }),
						fromYear: String(fromYear),
						checkedOn: ''
					}
				: emptyRuleValues(fromYear)
	};
};

export const actions: Actions = {
	save: async (event) => {
		const actor = requireFinance(event);
		const m = modelOr404(event.params.id);
		const { values, fields, errors } = parseRuleForm(await event.request.formData());
		if (!fields) return fail(400, { values, errors });
		const result = createSubsidyRule(db, m.id, fields, actor);
		if (!result.ok) {
			return fail(409, { values, errors: { [result.field ?? 'form']: result.error } });
		}
		notifyFinance();
		redirect(303, `/finanzen/foerdermodelle/${m.id}?fassung=${result.id}`);
	}
};

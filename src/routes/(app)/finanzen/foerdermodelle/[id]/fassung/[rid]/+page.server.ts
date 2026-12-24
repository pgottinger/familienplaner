import { error, fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import {
	emptyRuleValues,
	parseRuleForm,
	ruleValues,
	updateSubsidyRule
} from '#lib/server/finance/index.ts';
import { notifyFinance, requireFinance } from '../../../../shared.server.ts';
import { modelOr404 } from '../../model.server.ts';
import type { Actions, PageServerLoad } from './$types';

function find(id: string, ruleId: string) {
	const m = modelOr404(id);
	const rule = m.rules.find((r) => r.id === ruleId);
	if (!rule) error(404, 'Fassung nicht gefunden');
	return { m, rule };
}

/** Fassung bearbeiten (US-16); Löschen sendet an die Seite des Modells (Rückgängig dort). */
export const load: PageServerLoad = (event) => {
	requireFinance(event);
	event.depends('live:finance');
	const { m, rule } = find(event.params.id, event.params.rid);
	const loaded = rule.updatedAt.getTime();
	return {
		model: { id: m.id, name: m.name },
		id: rule.id,
		fromYear: rule.fromYear,
		paramsError: rule.paramsError,
		values: rule.params
			? ruleValues({ ...rule, params: rule.params }, loaded)
			: {
					...emptyRuleValues(rule.fromYear),
					source: rule.source,
					note: rule.note,
					loaded: String(loaded)
				}
	};
};

export const actions: Actions = {
	save: async (event) => {
		const actor = requireFinance(event);
		const { m, rule } = find(event.params.id, event.params.rid);
		const { values, fields, loadedAt, errors } = parseRuleForm(await event.request.formData());
		if (!fields) return fail(400, { values, errors });
		const result = updateSubsidyRule(db, rule.id, fields, loadedAt, actor);
		if (!result.ok) {
			return fail(409, { values, errors: { [result.field ?? 'form']: result.error } });
		}
		notifyFinance();
		redirect(303, `/finanzen/foerdermodelle/${m.id}?fassung=${rule.id}`);
	}
};

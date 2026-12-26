import { error, fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import {
	isRuleYear,
	listRuleVersions,
	parseRuleVersion,
	ruleFormValues,
	saveRuleVersion
} from '#lib/server/finance/index.ts';
import { RULE_FIELDS, RULE_GROUPS } from '#lib/finance/retirement-rules.ts';
import { notifyFinance, requireFinance } from '../../../shared.server.ts';
import type { Actions, PageServerLoad } from './$types';

function yearOr404(param: string) {
	const versions = listRuleVersions(db);
	const year = /^\d{4}$/.test(param) ? Number(param) : 0;
	if (!isRuleYear(versions, year)) error(404, 'Fassung nicht gefunden');
	return { year, versions };
}

/** Fassung der Regelwerte bearbeiten; das Jahr nach der neuesten legt eine neue an (Kopie). */
export const load: PageServerLoad = (event) => {
	requireFinance(event);
	event.depends('live:finance');
	const { year, versions } = yearOr404(event.params.jahr);
	const existing = versions.find((v) => v.fromYear === year);
	const base = existing ?? { ...versions.at(-1)!, checkedOn: null, note: '' };
	return {
		year,
		isNew: !existing,
		loaded: existing?.updatedAt ? String(existing.updatedAt.getTime()) : '',
		values: ruleFormValues(base),
		groups: RULE_GROUPS.map((g) => ({
			...g,
			sourceKey: `source${g.key[0].toUpperCase()}${g.key.slice(1)}`,
			fields: RULE_FIELDS.filter((f) => f.group === g.key).map(({ key, label, unit }) => ({
				key,
				label,
				unit: unit === 'pct' ? '%' : unit === 'euro' ? '€' : ''
			}))
		}))
	};
};

export const actions: Actions = {
	default: async (event) => {
		const actor = requireFinance(event);
		const { year } = yearOr404(event.params.jahr);
		const { values, errors, loaded, fields } = parseRuleVersion(await event.request.formData());
		const back = { values, loaded: loaded === null ? '' : String(loaded) };
		if (!fields) return fail(400, { ...back, errors });
		const result = saveRuleVersion(db, year, fields, loaded, actor);
		if (!result.ok) return fail(409, { ...back, errors: { form: result.error } });
		notifyFinance();
		redirect(303, `/finanzen/rente/regelwerte?jahr=${year}`);
	}
};

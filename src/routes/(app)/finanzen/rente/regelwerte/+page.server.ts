import { fail } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import {
	calendarYear,
	deleteRuleVersion,
	listRuleVersions,
	markRulesChecked,
	restoreRuleVersion,
	ruleVersionFor,
	setReform
} from '#lib/server/finance/index.ts';
import { isUuid } from '#lib/server/finance/parse.ts';
import {
	formatRule,
	REFORM_DRAFT,
	RULE_FIELDS,
	RULE_GROUPS
} from '#lib/finance/retirement-rules.ts';
import { formId, notifyFinance, requireFinance } from '../../shared.server.ts';
import { viewOrSetup } from '../retirement.server.ts';
import type { Actions, PageServerLoad } from './$types';

/** Regelwerte (Issue #153, Stufe 3): Fassungen je Jahr als Chips (`?jahr=`), sonst die geltende. */
export const load: PageServerLoad = (event) => {
	requireFinance(event);
	event.depends('live:finance');
	const view = viewOrSetup();
	const versions = listRuleVersions(db);
	const current = ruleVersionFor(versions, calendarYear(new Date()));
	const wanted = Number(event.url.searchParams.get('jahr'));
	const v = versions.find((x) => x.fromYear === wanted) ?? current;
	return {
		years: versions.map((x) => x.fromYear).reverse(),
		currentYear: current.fromYear,
		nextYear: versions.at(-1)!.fromYear + 1,
		reform: view.settings.reform,
		draft: {
			date: REFORM_DRAFT.date,
			checkedOn: REFORM_DRAFT.checkedOn,
			source: REFORM_DRAFT.source
		},
		version: {
			fromYear: v.fromYear,
			loaded: v.updatedAt ? String(v.updatedAt.getTime()) : '',
			own: v.updatedAt !== null,
			builtIn: v.builtIn,
			broken: v.broken,
			note: v.note,
			checkedOn: v.checkedOn,
			checkedBy: v.checkedBy,
			groups: RULE_GROUPS.map((g) => ({
				...g,
				source: v.sources[g.key],
				lines: RULE_FIELDS.filter((f) => f.group === g.key).map((f) => ({
					key: f.key,
					label: f.label,
					value: formatRule(f.key, v.rules[f.key])
				}))
			}))
		}
	};
};

function target(form: FormData) {
	const loaded = formId(form, 'loaded');
	return { year: Number(formId(form, 'year')), loaded: loaded === null ? null : Number(loaded) };
}

export const actions: Actions = {
	checked: async (event) => {
		const actor = requireFinance(event);
		const { year, loaded } = target(await event.request.formData());
		const result = markRulesChecked(db, year, loaded, actor);
		if (!result.ok) return fail(409, { error: result.error });
		notifyFinance();
		return { saved: 'Als geprüft vermerkt.' };
	},
	reform: async (event) => {
		const actor = requireFinance(event);
		const on = formId(await event.request.formData(), 'reform') === 'yes';
		const result = setReform(db, on, actor);
		if (!result.ok) return fail(409, { error: result.error });
		notifyFinance();
		return { saved: on ? 'Der Entwurf rechnet mit.' : 'Der Entwurf rechnet nicht mehr mit.' };
	},
	delete: async (event) => {
		const actor = requireFinance(event);
		const { year } = target(await event.request.formData());
		const result = deleteRuleVersion(db, year, actor);
		if (!result.ok) return fail(409, { error: result.error });
		notifyFinance();
		return { deleted: { label: result.label, token: result.token } };
	},
	restore: async (event) => {
		const actor = requireFinance(event);
		const token = formId(await event.request.formData(), 'token') ?? '';
		if (!isUuid(token)) return fail(400, { error: 'Wiederherstellen nicht möglich.' });
		const result = restoreRuleVersion(db, token, actor);
		if (!result.ok) return fail(409, { error: result.error });
		notifyFinance();
		return { saved: 'Wiederhergestellt.' };
	}
};

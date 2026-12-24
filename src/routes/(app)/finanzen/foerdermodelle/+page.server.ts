import { fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import {
	applyTemplate,
	createSubsidyModel,
	listPensions,
	listSubsidyModels,
	parseModelForm
} from '#lib/server/finance/index.ts';
import { SUBSIDY_TEMPLATES } from '#lib/finance/subsidy.ts';
import { formId, notifyFinance, requireFinance } from '../shared.server.ts';
import type { Actions, PageServerLoad } from './$types';

/** Fördermodelle (US-16): Liste, Vorlagen übernehmen, eigenes Modell anlegen. */
export const load: PageServerLoad = (event) => {
	requireFinance(event);
	event.depends('live:finance');
	const models = listSubsidyModels(db);
	const pensions = listPensions(db);
	const taken = new Set(models.map((m) => m.key));
	return {
		models: models.map((m) => ({
			id: m.id,
			name: m.name,
			description: m.description,
			rules: m.rules.map((r) => r.fromYear),
			contracts: pensions.filter((p) => p.modelId === m.id).length
		})),
		templates: SUBSIDY_TEMPLATES.filter((t) => !taken.has(t.key)).map((t) => ({
			key: t.key,
			name: t.name,
			description: t.description,
			fromYear: t.fromYear
		}))
	};
};

export const actions: Actions = {
	/** Vorlage übernehmen (T-185): vorhandene Werte bleiben unverändert. */
	template: async (event) => {
		const actor = requireFinance(event);
		const key = formId(await event.request.formData(), 'key') ?? '';
		const result = applyTemplate(db, key, actor);
		if (!result.ok) return fail(400, { templateError: result.error });
		notifyFinance();
		redirect(303, `/finanzen/foerdermodelle/${result.id}`);
	},
	create: async (event) => {
		const actor = requireFinance(event);
		const { values, fields, errors } = parseModelForm(await event.request.formData());
		if (!fields) return fail(400, { values, errors });
		const result = createSubsidyModel(db, fields, actor);
		if (!result.ok) return fail(409, { values, errors: { form: result.error } });
		notifyFinance();
		redirect(303, `/finanzen/foerdermodelle/${result.id}`);
	}
};

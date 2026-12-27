import { fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import {
	deleteSubsidyModel,
	deleteSubsidyRule,
	getSubsidyRule,
	modelUsage,
	parseModelForm,
	restoreSubsidyRule,
	updateSubsidyModel
} from '#lib/server/finance/index.ts';
import { isUuid } from '#lib/server/finance/parse.ts';
import { describeParams } from '#lib/finance/subsidy.ts';
import { deletedToast, formId, notifyFinance, requireFinance } from '../../shared.server.ts';
import { modelOr404 } from './model.server.ts';
import type { Actions, PageServerLoad } from './$types';

/**
 * Fördermodell (US-16, Bild 9): Fassungen „ab Jahr“ als Chips, die gewählte mit ihren
 * Parametern, Quelle und Prüfdatum. `?fassung=<id>` wählt eine Fassung, sonst die neueste.
 */
export const load: PageServerLoad = (event) => {
	requireFinance(event);
	event.depends('live:finance');
	const m = modelOr404(event.params.id);
	const wanted = event.url.searchParams.get('fassung');
	const rule = m.rules.find((r) => r.id === wanted) ?? m.rules.at(-1) ?? null;
	return {
		deleted: deletedToast(event, 'subsidy_rule', m.id),
		model: {
			id: m.id,
			name: m.name,
			description: m.description,
			loaded: String(m.updatedAt.getTime())
		},
		rules: m.rules.map((r) => ({ id: r.id, fromYear: r.fromYear })),
		rule: rule && {
			id: rule.id,
			fromYear: rule.fromYear,
			validTo: m.rules.find((r) => r.fromYear > rule.fromYear)?.fromYear ?? null,
			lines: rule.params ? describeParams(rule.params) : [],
			paramsError: rule.paramsError,
			source: rule.source,
			checkedOn: rule.checkedOn,
			note: rule.note
		},
		contracts: modelUsage(db, m.id)
	};
};

export const actions: Actions = {
	save: async (event) => {
		const actor = requireFinance(event);
		const m = modelOr404(event.params.id);
		const { values, fields, loadedAt, errors } = parseModelForm(await event.request.formData());
		if (!fields) return fail(400, { values, errors });
		const result = updateSubsidyModel(db, m.id, fields, loadedAt, actor);
		if (!result.ok) return fail(409, { values, errors: { form: result.error } });
		notifyFinance();
		return { saved: true };
	},
	delete: (event) => {
		const actor = requireFinance(event);
		const m = modelOr404(event.params.id);
		const result = deleteSubsidyModel(db, m.id, actor);
		if (!result.ok) return fail(409, { deleteError: result.error });
		notifyFinance();
		redirect(303, '/finanzen/foerdermodelle');
	},
	/** Fassung sofort löschen, mit „Rückgängig“ (US-21). Kommt von der Seite der Fassung. */
	deleteRule: async (event) => {
		const actor = requireFinance(event);
		const m = modelOr404(event.params.id);
		const id = formId(await event.request.formData(), 'id');
		const rule = id && isUuid(id) ? getSubsidyRule(db, id) : null;
		if (!rule || rule.modelId !== m.id) return fail(400, { ruleError: 'Fassung nicht gefunden.' });
		const result = deleteSubsidyRule(db, rule.id, actor);
		if (!result.ok) return fail(409, { ruleError: result.error });
		notifyFinance();
		redirect(303, `/finanzen/foerdermodelle/${m.id}?geloescht=${result.token}`);
	},
	restoreRule: async (event) => {
		const actor = requireFinance(event);
		const m = modelOr404(event.params.id);
		const token = formId(await event.request.formData(), 'token');
		if (!token || !isUuid(token))
			return fail(400, { ruleError: 'Wiederherstellen nicht möglich.' });
		const result = restoreSubsidyRule(db, token, m.id, actor);
		if (!result.ok) return fail(409, { ruleError: result.error });
		notifyFinance();
		return { restored: true };
	}
};

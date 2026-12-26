import { fail } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import {
	assignItems,
	deleteRetirementExtra,
	parseItemRule,
	parseRetirementExtra,
	planCosts,
	restoreRetirementExtra,
	saveRetirementExtra
} from '#lib/server/finance/index.ts';
import { isUuid, type FieldErrors } from '#lib/server/finance/parse.ts';
import { inPrices, itemKey } from '#lib/finance/retirement.ts';
import { formId, notifyFinance, requireFinance } from '../../shared.server.ts';
import { viewOrSetup } from '../retirement.server.ts';
import type { Actions, PageServerLoad } from './$types';

/** Bedarf in der Rente (Issue #153): Posten des Plans zuordnen und zusätzliche Posten. */
export const load: PageServerLoad = (event) => {
	requireFinance(event);
	event.depends('live:finance');
	const v = viewOrSetup();
	const lines = v.lines.map((l) => ({
		key: l.key,
		name: l.name,
		category: l.category,
		todayCents: l.todayCents,
		cents: l.cents,
		mode: l.mode,
		state: l.state,
		reason: l.reason,
		suggestion: l.suggestion.keep ? 'bleibt' : 'entfällt'
	}));
	const kept = lines.filter((l) => l.state === 'keep');
	const sum = (list: { cents: number }[]) => list.reduce((s, x) => s + x.cents, 0);
	const planCents = sum(kept);
	const extraCents = v.extras.reduce((s, e) => s + e.amountCents, 0) + sum(v.settingCosts);
	return {
		planName: v.planName,
		month: v.main.from,
		planCents,
		extraCents,
		// Posten, die vor dem Rentenbeginn der letzten Person enden, zählen im Bedarf nicht.
		needCents: v.needCents,
		nominalCents: inPrices(v.needCents, v.last, v.now, v.settings.inflationMilliPct, true),
		inflationPct: v.settings.inflationMilliPct / 1000,
		groups: [...new Set(kept.map((l) => l.category))].map((name) => {
			const own = kept.filter((l) => l.category === name);
			return { name, cents: sum(own), lines: own };
		}),
		open: lines.filter((l) => l.state === 'open'),
		dropped: lines.filter((l) => l.state === 'drop'),
		extras: v.extras,
		settingCosts: v.settingCosts
	};
};

/** Nur Posten, die es im geltenden Plan gibt; ohne `key` alle ohne Zuordnung. */
const planItems = () => planCosts(db).costs.map((c) => ({ key: itemKey(c.name), name: c.name }));

export const actions: Actions = {
	assign: async (event) => {
		const actor = requireFinance(event);
		const { key, fields, error, amount } = parseItemRule(await event.request.formData());
		if (!fields) return fail(400, { assign: { key, error, amount } });
		const item = planItems().find((i) => i.key === key);
		const result = assignItems(db, item ? [item] : [], fields, actor);
		if (!result.ok) return fail(409, { assign: { key, error: result.error, amount } });
		notifyFinance();
		return { saved: 'Gespeichert.' };
	},
	assignOpen: (event) => {
		const actor = requireFinance(event);
		const open = viewOrSetup().lines.filter((l) => l.state === 'open');
		const result = assignItems(db, open, { mode: 'auto', amountCents: null }, actor);
		if (!result.ok) return fail(409, { listError: 'Es sind schon alle Posten zugeordnet.' });
		notifyFinance();
		return { saved: 'Zugeordnet.' };
	},
	saveExtra: async (event) => {
		const actor = requireFinance(event);
		const form = await event.request.formData();
		const id = formId(form, 'id');
		const { values, errors, fields } = parseRetirementExtra(form);
		if (!fields) return fail(400, { extra: { id, values, errors } });
		const result = saveRetirementExtra(db, id, fields, actor);
		if (!result.ok) {
			const failed: FieldErrors = { name: result.error };
			return fail(409, { extra: { id, values, errors: failed } });
		}
		notifyFinance();
		return { saved: 'Gespeichert.' };
	},
	deleteExtra: async (event) => {
		const actor = requireFinance(event);
		const id = formId(await event.request.formData(), 'id') ?? '';
		const result = deleteRetirementExtra(db, id, actor);
		if (!result.ok) return fail(409, { listError: result.error });
		notifyFinance();
		return { deleted: { label: result.label, token: result.token } };
	},
	restoreExtra: async (event) => {
		const actor = requireFinance(event);
		const token = formId(await event.request.formData(), 'token') ?? '';
		if (!isUuid(token)) return fail(400, { listError: 'Wiederherstellen nicht möglich.' });
		const result = restoreRetirementExtra(db, token, actor);
		if (!result.ok) return fail(409, { listError: result.error });
		notifyFinance();
		return { saved: 'Wiederhergestellt.' };
	}
};

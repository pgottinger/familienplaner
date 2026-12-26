import { fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import {
	DEFAULT_SETTINGS,
	getRetirementSettings,
	listRetirementPersons,
	loadRetirement,
	parseRetirementSettings,
	planCosts,
	salarySuggestions,
	saveRetirementSettings,
	type PersonValues,
	type SettingKey
} from '#lib/server/finance/index.ts';
import { euroInput } from '#lib/finance/money.ts';
import { itemKey } from '#lib/finance/retirement.ts';
import { notifyFinance, requireFinance } from '../../shared.server.ts';
import { parents, pctText } from '../retirement.server.ts';
import type { Actions, PageServerLoad } from './$types';

const euroOrEmpty = (cents: number) => (cents ? euroInput(cents) : '');

/** Einstellungen der Rentenrechnung (Issue #153, R-1 bis R-4). */
export const load: PageServerLoad = (event) => {
	requireFinance(event);
	event.depends('live:finance');
	const saved = getRetirementSettings(db);
	const s = saved ?? DEFAULT_SETTINGS;
	const persons = parents();
	const rows = new Map(listRetirementPersons(db).map((p) => [p.personId, p]));
	const salaries = salarySuggestions(db, persons);
	const view = loadRetirement(db);
	const values: Record<SettingKey, string> = {
		consume: s.consume ? 'yes' : 'no',
		consumeUntilAge: String(s.consumeUntilAge),
		pensionConsume: s.pensionConsume ? 'yes' : 'no',
		pensionUntilAge: String(s.pensionUntilAge),
		reserve: euroOrEmpty(s.reserveCents),
		housing: s.housing,
		maintenance: euroOrEmpty(s.maintenanceCents),
		rent: euroOrEmpty(s.rentCents),
		rentGrowth: pctText(s.rentGrowthMilliPct, 3),
		jointTax: s.jointTax ? 'yes' : 'no',
		inflation: pctText(s.inflationMilliPct, 3),
		pensionGrowth: pctText(s.pensionGrowthMilliPct, 3),
		returnBefore: pctText(s.returnBeforeMilliPct, 3),
		returnAfter: pctText(s.returnAfterMilliPct, 3),
		inflationCautious: pctText(s.scenarios.cautious.inflationMilliPct, 3),
		pensionGrowthCautious: pctText(s.scenarios.cautious.pensionGrowthMilliPct, 3),
		returnBeforeCautious: pctText(s.scenarios.cautious.returnBeforeMilliPct, 3),
		returnAfterCautious: pctText(s.scenarios.cautious.returnAfterMilliPct, 3),
		inflationOptimistic: pctText(s.scenarios.optimistic.inflationMilliPct, 3),
		pensionGrowthOptimistic: pctText(s.scenarios.optimistic.pensionGrowthMilliPct, 3),
		returnBeforeOptimistic: pctText(s.scenarios.optimistic.returnBeforeMilliPct, 3),
		returnAfterOptimistic: pctText(s.scenarios.optimistic.returnAfterMilliPct, 3)
	};
	const personValues: Record<string, PersonValues> = {};
	for (const p of persons) {
		const r = rows.get(p.id);
		const age = r?.retireAgeMonths ?? 67 * 12;
		personValues[p.id] = {
			birthDate: r?.birthDate ?? '',
			retireYears: String(Math.floor(age / 12)),
			retireMonths: String(age % 12),
			insurance: r?.insurance ?? 'statutory',
			insuranceAmount: euroOrEmpty(r?.insuranceCents ?? 0),
			insuranceSubsidy: euroOrEmpty(r?.insuranceSubsidyCents ?? 0),
			insuranceGrowth: pctText(r?.insuranceGrowthMilliPct ?? 4000, 3),
			salary: r
				? r.salaryCents === null
					? ''
					: euroInput(r.salaryCents)
				: euroOrEmpty(salaries.get(p.id) ?? 0)
		};
	}
	return {
		exists: !!saved,
		loaded: saved ? String(saved.updatedAt.getTime()) : '',
		values,
		personValues,
		persons: persons.map((p) => {
			const v = view?.persons.find((x) => x.personId === p.id);
			return { ...p, start: v?.start ?? null, standardMonth: v?.standardMonth ?? null };
		}),
		loans: view?.loans.map((l) => ({ name: l.name, end: l.end })) ?? [],
		consumeUntil: view?.consumeUntil ?? null,
		pensionUntil: view?.pensionUntil ?? null
	};
};

export const actions: Actions = {
	default: async (event) => {
		const actor = requireFinance(event);
		const form = await event.request.formData();
		const { values, persons, errors, loaded, fields } = parseRetirementSettings(
			form,
			parents().map((p) => p.id)
		);
		const back = { values, personValues: persons, loaded: loaded === null ? '' : String(loaded) };
		if (!fields) return fail(400, { ...back, errors });
		const keys = planCosts(db).costs.map((c) => itemKey(c.name));
		const result = saveRetirementSettings(db, fields, loaded, keys, actor);
		if (!result.ok) return fail(409, { ...back, errors: { form: result.error } });
		notifyFinance();
		redirect(303, '/finanzen/rente');
	}
};

import { error, fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import {
	deleteRetirementIncome,
	getRetirementIncome,
	parseRetirementIncome,
	saveRetirementIncome,
	type RetirementIncomeRow
} from '#lib/server/finance/index.ts';
import { isUuid } from '#lib/server/finance/parse.ts';
import { ageLabel } from '#lib/finance/retirement.ts';
import { notifyFinance, requireFinance } from '../../../shared.server.ts';
import { incomeValues, viewOrSetup } from '../../retirement.server.ts';
import type { Actions, PageServerLoad } from './$types';

function incomeOr404(id: string): RetirementIncomeRow {
	const income = isUuid(id) ? getRetirementIncome(db, id) : null;
	if (!income) error(404, 'Einnahme nicht gefunden');
	return income;
}

/** Einnahme bearbeiten, mit Rechenweg der App; Löschen führt zurück auf die Liste. */
export const load: PageServerLoad = (event) => {
	requireFinance(event);
	event.depends('live:finance');
	const income = incomeOr404(event.params.id);
	const v = viewOrSetup();
	const row = v.incomes.find((i) => i.row.id === income.id);
	const p = v.persons.find((x) => x.personId === income.personId);
	return {
		title: p && income.kind === 'statutory' ? `${income.name} ${p.name}` : income.name,
		values: incomeValues(income),
		loaded: String(income.updatedAt.getTime()),
		persons: v.persons.map((x) => ({ id: x.personId, name: x.name })),
		result: row &&
			p && {
				statutory: income.kind === 'statutory',
				once: income.payout === 'once',
				age: ageLabel(p.retireAgeMonths),
				from: row.from,
				standardMonth: p.standardMonth,
				adjustmentPct: Math.round(row.adjustment * 1000) / 10,
				grossCents: row.grossCents
			}
	};
};

export const actions: Actions = {
	save: async (event) => {
		const actor = requireFinance(event);
		const income = incomeOr404(event.params.id);
		const form = await event.request.formData();
		form.set('kind', income.kind); // die Art steht nach dem Anlegen fest
		const ids = viewOrSetup().persons.map((p) => p.personId);
		const { values, errors, loaded, fields } = parseRetirementIncome(form, ids);
		const back = { values, loaded: loaded === null ? '' : String(loaded) };
		if (!fields) return fail(400, { ...back, errors });
		const result = saveRetirementIncome(db, income.id, fields, loaded, actor);
		if (!result.ok) return fail(409, { ...back, errors: { form: result.error } });
		notifyFinance();
		redirect(303, '/finanzen/rente/einnahmen');
	},
	delete: (event) => {
		const actor = requireFinance(event);
		const result = deleteRetirementIncome(db, incomeOr404(event.params.id).id, actor);
		if (!result.ok) return fail(409, { deleteError: result.error });
		notifyFinance();
		redirect(303, `/finanzen/rente/einnahmen?geloescht=${result.token}`);
	}
};

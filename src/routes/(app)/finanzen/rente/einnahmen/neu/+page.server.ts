import { fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import {
	DEFAULT_TAX,
	parseRetirementIncome,
	saveRetirementIncome,
	type IncomeValues
} from '#lib/server/finance/index.ts';
import { INCOME_KIND_LABELS, INCOME_KINDS, oneOf } from '#lib/finance/retirement.ts';
import { notifyFinance, requireFinance } from '../../../shared.server.ts';
import { viewOrSetup } from '../../retirement.server.ts';
import type { Actions, PageServerLoad } from './$types';

const personOptions = () => viewOrSetup().persons.map((p) => ({ id: p.personId, name: p.name }));

/** Neue Einnahme; `?art=` wählt die Art, `?person=` die Person. */
export const load: PageServerLoad = (event) => {
	requireFinance(event);
	event.depends('live:finance');
	const persons = personOptions();
	const kind = oneOf(INCOME_KINDS, event.url.searchParams.get('art') ?? '', 'company');
	const wanted = event.url.searchParams.get('person');
	const values: IncomeValues = {
		personId: persons.some((p) => p.id === wanted) ? wanted! : persons[0].id,
		kind,
		name: INCOME_KIND_LABELS[kind],
		amount: '',
		reached: '',
		statedOn: '',
		valueBasis: 'start',
		payout: 'monthly',
		fromMonth: '',
		growth: '0',
		tax: DEFAULT_TAX[kind],
		note: ''
	};
	return { persons, values };
};

export const actions: Actions = {
	save: async (event) => {
		const actor = requireFinance(event);
		const ids = personOptions().map((p) => p.id);
		const { values, errors, fields } = parseRetirementIncome(await event.request.formData(), ids);
		if (!fields) return fail(400, { values, errors });
		const result = saveRetirementIncome(db, null, fields, null, actor);
		if (!result.ok) return fail(409, { values, errors: { form: result.error } });
		notifyFinance();
		redirect(303, '/finanzen/rente/einnahmen');
	}
};

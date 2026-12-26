import { addDeductions, describeDeduction } from '#lib/finance/deductions.ts';
import { requireFinance } from '../../shared.server.ts';
import { viewOrSetup } from '../retirement.server.ts';
import type { PageServerLoad } from './$types';

/** Abzüge je Einnahme, wenn alle in Rente sind (Issue #153, Stufe 3), mittleres Szenario. */
export const load: PageServerLoad = (event) => {
	requireFinance(event);
	event.depends('live:finance');
	const v = viewOrSetup();
	const { incomes, incomeCents, from } = v.main;
	const total = addDeductions(incomes.map((i) => i.deduction));
	return {
		from,
		grossCents: incomes.reduce((s, i) => s + i.grossCents, 0),
		netCents: incomeCents,
		total,
		joint: v.settings.jointTax && v.persons.length === 2,
		reform: v.settings.reform,
		rulesYear: v.rules.fromYear,
		incomes: incomes.map((i) => {
			const owner = v.persons.filter((p) => p.personId === i.personId);
			const insurances = (owner.length ? owner : v.persons).map((p) => p.insurance);
			return {
				id: i.id,
				label: i.label,
				group: i.group,
				grossCents: i.grossCents,
				netCents: i.netCents,
				...describeDeduction(i, insurances, v.rules.rules)
			};
		})
	};
};

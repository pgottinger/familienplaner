import { amountLabel, periodLabel } from '#lib/finance/tax.ts';
import { requireFinance } from '../../shared.server.ts';
import { taxView } from './tax.server.ts';
import type { PageServerLoad } from './$types';

/** Einkommensteuer (Issue #219): markierte Posten einer Version in einem Kalenderjahr. */
export const load: PageServerLoad = (event) => {
	requireFinance(event);
	event.depends('live:finance');
	const view = taxView(event.url);
	const period = periodLabel(view.period);
	return {
		version: { id: view.version.id, name: view.version.name },
		year: view.year,
		years: view.years,
		/** Zeitraum der Version im Jahr, nur wenn sie nicht das ganze Jahr gilt. */
		partial: period === 'ganzes Jahr' ? null : period,
		others: view.others.map((v) => ({ id: v.id, name: v.name })),
		outside: view.outside.map((i) => i.name),
		groups: view.groups.map((g) => ({
			key: g.key,
			name: g.name,
			sum: g.sum,
			rows: g.rows.map(({ item, amount }) => ({
				id: item.id,
				name: item.name,
				contract: [item.provider, item.contractNumber].filter(Boolean).join(' · '),
				description: item.description,
				period: periodLabel(amount.period),
				amount: amountLabel(amount),
				cents: amount.cents
			}))
		}))
	};
};

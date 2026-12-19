import { error, fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { getPeriod, parsePeriodForm, updatePeriod } from '#lib/server/finance/index.ts';
import { isUuid } from '#lib/server/finance/parse.ts';
import { euroInput } from '#lib/finance/money.ts';
import { notifyFinance, requireFinance } from '../../../../shared.server.ts';
import { deletePart, loanOr404, pctInput } from '../../../loans.server.ts';
import type { Actions, PageServerLoad } from './$types';

function find(id: string, childId: string) {
	const loan = loanOr404(id);
	const x = isUuid(childId) ? getPeriod(db, childId) : null;
	if (!x || x.loanId !== loan.id) error(404, 'Abschnitt nicht gefunden');
	return { loan, x };
}

/** Abschnitt bearbeiten (US-15); Löschen leitet zur Liste (Rückgängig dort). */
export const load: PageServerLoad = (event) => {
	requireFinance(event);
	event.depends('live:finance');
	const { loan, x } = find(event.params.id, event.params.pid);
	return {
		loan: { id: loan.id, name: loan.name },
		id: x.id,
		values: {
			fromMonth: x.fromMonth,
			ratePct: pctInput(x.rateMilliPct, 3),
			payment: euroInput(x.paymentCents),
			loaded: String(x.updatedAt.getTime())
		}
	};
};

export const actions: Actions = {
	delete: (event) => {
		requireFinance(event);
		const { x } = find(event.params.id, event.params.pid);
		return deletePart(event, 'loan_period', x.id);
	},
	save: async (event) => {
		const actor = requireFinance(event);
		const { loan, x } = find(event.params.id, event.params.pid);
		const { values, fields, loadedAt, errors } = parsePeriodForm(await event.request.formData());
		if (!fields) return fail(400, { values, errors });
		const result = updatePeriod(db, x.id, fields, loadedAt, actor);
		if (!result.ok) {
			return fail(409, { values, errors: { [result.field ?? 'form']: result.error } });
		}
		notifyFinance();
		redirect(303, `/finanzen/kredite/${loan.id}/abschnitte`);
	}
};

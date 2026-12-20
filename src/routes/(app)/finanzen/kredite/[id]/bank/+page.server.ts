import { db } from '#lib/server/db/index.ts';
import { loadLoanView } from '#lib/server/finance/index.ts';
import { requireFinance } from '../../../shared.server.ts';
import { deletedToast, loanOr404, restoreAction } from '../../loans.server.ts';
import type { Actions, PageServerLoad } from './$types';

/** Restschuld laut Bank (US-15): je Tag mit der berechneten Restschuld und der Abweichung. */
export const load: PageServerLoad = (event) => {
	requireFinance(event);
	event.depends('live:finance');
	const loan = loanOr404(event.params.id);
	const v = loadLoanView(db, loan);
	return {
		deleted: deletedToast(event, 'loan_actual', loan.id),
		loan: { id: loan.id, name: loan.name },
		actuals: v.actuals
			.map((a) => ({
				id: a.id,
				date: a.date,
				residual: a.residualCents,
				plan: a.planCents,
				deviation: a.deviation,
				comment: a.comment
			}))
			.reverse()
	};
};

export const actions: Actions = { restore: restoreAction('loan_actual') };

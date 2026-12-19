import { db } from '#lib/server/db/index.ts';
import { listPeriods } from '#lib/server/finance/index.ts';
import { formatRate } from '#lib/finance/loan.ts';
import { requireFinance } from '../../../shared.server.ts';
import { deletedToast, loanOr404, restoreAction } from '../../loans.server.ts';
import type { Actions, PageServerLoad } from './$types';

/** Abschnitte eines Kredits (Anschlussfinanzierung, US-15): ab Monat neuer Satz und Rate. */
export const load: PageServerLoad = (event) => {
	requireFinance(event);
	event.depends('live:finance');
	const loan = loanOr404(event.params.id);
	return {
		deleted: deletedToast(event, 'loan_period', loan.id),
		loan: {
			id: loan.id,
			name: loan.name,
			firstPaymentMonth: loan.firstPaymentMonth,
			rate: formatRate(loan.rateMilliPct),
			paymentCents: loan.paymentCents,
			fixedUntilMonth: loan.fixedUntilMonth
		},
		periods: listPeriods(db, loan.id).map((p) => ({
			id: p.id,
			fromMonth: p.fromMonth,
			rate: formatRate(p.rateMilliPct),
			paymentCents: p.paymentCents
		}))
	};
};

export const actions: Actions = { restore: restoreAction('loan_period') };

import { db } from '#lib/server/db/index.ts';
import { loadLoanViews } from '#lib/server/finance/index.ts';
import { formatRate } from '#lib/finance/loan.ts';
import { requireFinance } from '../shared.server.ts';
import type { PageServerLoad } from './$types';

/** Kredite (US-12/US-13): je Kredit Restschuld, schuldenfrei und Hinweise. */
export const load: PageServerLoad = (event) => {
	requireFinance(event);
	event.depends('live:finance');
	return {
		loans: loadLoanViews(db).map((v) => ({
			id: v.loan.id,
			name: v.loan.name,
			subtitle: [v.loan.bank, formatRate(v.loan.rateMilliPct)].filter(Boolean).join(' · '),
			error: v.plan.ok ? null : v.plan.error,
			residual: v.comparison?.with.currentResidual ?? null,
			paidThrough: v.comparison?.with.paidThrough ?? null,
			debtFree: v.comparison?.with.debtFreeMonth ?? null,
			planDiffers: v.planLines.some((l) => l.differs)
		}))
	};
};

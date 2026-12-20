import { db } from '#lib/server/db/index.ts';
import { listSpecials, loadLoanView } from '#lib/server/finance/index.ts';
import { formatBp, specialLabel } from '#lib/finance/loan.ts';
import { MONTH_NAMES, monthShort } from '#lib/finance/months.ts';
import { requireFinance } from '../../../shared.server.ts';
import { deletedToast, loanOr404, restoreAction } from '../../loans.server.ts';
import type { Actions, PageServerLoad } from './$types';

/**
 * Summe je Jahr kurz (Review F9): der häufigste Jahresbetrag als eine Zeile „… je Jahr“, darunter
 * nur Jahre, die davon abweichen (erstes/letztes Jahr, einmalige) oder über dem Recht liegen.
 */
function yearSummary(all: { year: number; special: number; specialOverLimit: boolean }[]) {
	const years = all.filter((y) => y.special > 0);
	const counts = new Map<number, number>();
	for (const y of years) counts.set(y.special, (counts.get(y.special) ?? 0) + 1);
	let typical: number | null = null;
	for (const [cents, n] of counts) {
		if (n >= 2 && (typical === null || n > (counts.get(typical) ?? 0))) typical = cents;
	}
	const same = years.filter((y) => y.special === typical);
	return {
		regularYear:
			typical === null
				? null
				: { cents: typical, from: same[0].year, to: same.at(-1)!.year, count: same.length },
		years: years
			.filter((y) => y.special !== typical || y.specialOverLimit)
			.map((y) => ({ year: y.year, special: y.special, overLimit: y.specialOverLimit }))
	};
}

/**
 * Sondertilgungen eines Kredits (US-14, AN-7) mit Summe je Jahr gegen das
 * Sondertilgungsrecht und dem Abgleich mit dem Plan-Posten (E-20).
 */
export const load: PageServerLoad = (event) => {
	requireFinance(event);
	event.depends('live:finance');
	const loan = loanOr404(event.params.id);
	const v = loadLoanView(db, loan);
	return {
		deleted: deletedToast(event, 'loan_special', loan.id),
		loan: { id: loan.id, name: loan.name },
		specials: listSpecials(db, loan.id).map((s) => ({
			id: s.id,
			label: specialLabel(s, monthShort, (n) => MONTH_NAMES[n - 1]),
			cents: s.amountCents,
			comment: s.comment
		})),
		limit:
			v.limitCents === null || loan.specialLimitBp === null
				? null
				: { cents: v.limitCents, label: formatBp(loan.specialLimitBp) },
		...yearSummary(v.years),
		planLine: v.planLines.find((l) => l.part === 'special') ?? null,
		month: v.month
	};
};

export const actions: Actions = { restore: restoreAction('loan_special') };

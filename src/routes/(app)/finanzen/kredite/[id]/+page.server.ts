import { db } from '#lib/server/db/index.ts';
import { loadLoanView } from '#lib/server/finance/index.ts';
import {
	CONVENTION_LABELS,
	formatBp,
	formatRate,
	initialRepaymentMilliPct,
	LOAN_PART_LABELS,
	specialLabel
} from '#lib/finance/loan.ts';
import { formatEuro } from '#lib/finance/money.ts';
import { MONTH_NAMES, monthShort } from '#lib/finance/months.ts';
import { requireFinance } from '../../shared.server.ts';
import { loanOr404 } from '../loans.server.ts';
import type { PageServerLoad } from './$types';

/**
 * Kredit (US-13 bis US-15, Bilder 10 und 15): Kennzahlen mit dem Wert ohne Sondertilgung,
 * Tilgungsplan je Jahr (aufklappbar je Monat), umschaltbar mit/ohne Sondertilgung
 * (`?ohne`), Abgleich mit dem Plan (E-20) und der Bank.
 */
export const load: PageServerLoad = (event) => {
	requireFinance(event);
	event.depends('live:finance');
	const loan = loanOr404(event.params.id);
	const v = loadLoanView(db, loan);
	const without = event.url.searchParams.has('ohne') && v.specials.length > 0;
	const amort = without ? v.without : v.plan;
	const years = without ? v.yearsWithout : v.years;
	// Bankabgleich je Jahr: der letzte Bankstand des Jahres.
	const bankByYear = new Map<number, { date: string; deviation: number | null }>();
	for (const a of v.actuals) {
		bankByYear.set(Number(a.date.slice(0, 4)), { date: a.date, deviation: a.deviation });
	}
	const c = v.comparison;
	const latestActual = v.actuals.at(-1) ?? null;
	const regular = v.specials.filter((s) => s.kind !== 'once');
	return {
		loan: {
			id: loan.id,
			name: loan.name,
			subtitle: [
				loan.bank,
				`${formatEuro(loan.principalCents, { whole: true })}${
					loan.disbursedOn
						? ` ab ${loan.disbursedOn.slice(8, 10)}.${loan.disbursedOn.slice(5, 7)}.${loan.disbursedOn.slice(0, 4)}`
						: ''
				}`,
				formatRate(loan.rateMilliPct),
				`Rate ${formatEuro(loan.paymentCents)}`,
				`anfängliche Tilgung ${formatRate(initialRepaymentMilliPct(loan))}`,
				loan.fixedUntilMonth ? `Zinsbindung bis ${monthShort(loan.fixedUntilMonth)}` : ''
			]
				.filter(Boolean)
				.join(' · '),
			paymentCents: loan.paymentCents,
			firstPaymentMonth: loan.firstPaymentMonth,
			fixedUntilMonth: loan.fixedUntilMonth,
			limitBp: loan.specialLimitBp,
			limitLabel: loan.specialLimitBp === null ? null : formatBp(loan.specialLimitBp),
			convention: CONVENTION_LABELS[loan.convention],
			description: loan.description
		},
		error: amort.ok ? null : { message: amort.error, month: amort.month },
		without,
		hasSpecials: v.specials.length > 0,
		month: v.month,
		kpis: c && {
			residual: c.with.currentResidual,
			paidThrough: c.with.paidThrough,
			fixedEnd: c.with.fixedEndResidual,
			fixedEndWithout: c.without?.fixedEndResidual ?? null,
			debtFree: c.with.debtFreeMonth,
			debtFreeWithout: c.without?.debtFreeMonth ?? null,
			interest: c.with.totalInterest,
			interestWithout: c.without?.totalInterest ?? null,
			saved: c.interestSaved,
			monthsEarlier: c.monthsEarlier
		},
		years: years.map((y) => ({
			year: y.year,
			interest: y.interest,
			principal: y.principal,
			special: y.special,
			residual: y.residual,
			overLimit: y.specialOverLimit,
			bank: bankByYear.get(y.year) ?? null,
			rows: y.rows.map((r) => ({
				month: r.month,
				payment: r.payment,
				interest: r.interest,
				principal: r.principal,
				special: r.special,
				residual: r.residual
			}))
		})),
		specials: {
			count: v.specials.length,
			labels: v.specials.slice(0, 3).map((s) => ({
				label: specialLabel(s, monthShort, (n) => MONTH_NAMES[n - 1]),
				cents: s.amountCents
			})),
			// Regelmäßige Sondertilgungen je Jahr im laufenden Jahr (zum Vergleich mit dem Recht).
			thisYear: v.years.find((y) => y.year === Number(v.month.slice(0, 4)))?.special ?? 0,
			regular: regular.length,
			limitCents: v.limitCents
		},
		bank: latestActual && {
			date: latestActual.date,
			residual: latestActual.residualCents,
			plan: latestActual.planCents,
			deviation: latestActual.deviation,
			count: v.actuals.length
		},
		periods: v.periods.map((p) => ({
			fromMonth: p.fromMonth,
			rate: formatRate(p.rateMilliPct),
			paymentCents: p.paymentCents
		})),
		planLines: v.planLines.map((l) => ({
			part: LOAN_PART_LABELS[l.part],
			planCents: l.planCents,
			loanCents: l.loanCents,
			items: l.items,
			averaged: l.averaged,
			differs: l.differs
		}))
	};
};

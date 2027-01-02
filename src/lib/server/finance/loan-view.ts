/**
 * Fertig gerechnete Sicht auf einen Kredit (Issue #114, Stufe 3, Bilder 10 und 15): Tilgungsplan
 * mit und ohne Sondertilgungen, Kennzahlen, Jahre, Abgleich mit der Bank und mit dem Plan
 * (E-20). Für Seiten und Export gemeinsam – der Export rechnet nichts selbst (T-197).
 */
import type { Db } from '../auth/db-type.ts';
import { monthOfDate } from '../../finance/months.ts';
import {
	amortize,
	compareSpecials,
	comparePlan,
	planDueCents,
	residualOnDate,
	specialLimitCents,
	yearsOf,
	type Amortization,
	type LoanComparison,
	type LoanYear,
	type PlanLoanItem,
	type PlanLoanLine
} from '../../finance/loan.ts';
import { isActive, itemAmount, monthlyShare, planFor } from '../../finance/plan.ts';
import {
	listActuals,
	listLoans,
	listPeriods,
	listSpecials,
	type Actual,
	type Loan,
	type Period,
	type Special
} from './loans.ts';
import { listItems, listVersions } from './plans.ts';

export interface ActualCheck extends Actual {
	/** Restschuld laut Plan am selben Tag (mit Sondertilgungen). */
	planCents: number | null;
	/** Bank − Plan (positiv = die Bank sieht mehr Schulden). */
	deviation: number | null;
}

export interface LoanView {
	loan: Loan;
	periods: Period[];
	specials: Special[];
	/** Laufender Monat (Europe/Berlin); dessen Rate steht noch aus. */
	month: string;
	/** Mit Sondertilgungen (so, wie es geplant ist). */
	plan: Amortization;
	/** Ohne Sondertilgungen (Vergleich, US-14). */
	without: Amortization;
	comparison: LoanComparison | null;
	years: LoanYear[];
	yearsWithout: LoanYear[];
	limitCents: number | null;
	actuals: ActualCheck[];
	/** Abgleich mit den Plan-Posten, die auf den Kredit verweisen (E-20). */
	planLines: PlanLoanLine[];
}

/** Posten der im Monat geltenden Version mit Verweis auf einen Kredit. */
export type LoanItems = Map<string, PlanLoanItem[]>;

/** Plan-Posten je Kredit aus der Version, die in `month` gilt (nur gültige Posten). */
export function loanItemsAt(db: Db, month: string, now = new Date()): LoanItems {
	const version = planFor(listVersions(db, now), month);
	const map: LoanItems = new Map();
	if (!version) return map;
	for (const item of listItems(db, version.id)) {
		if (!item.loanId || !item.loanPart || !isActive(item, month)) continue;
		const list = map.get(item.loanId) ?? [];
		list.push({
			name: item.name,
			part: item.loanPart,
			monthlyCents: monthlyShare(itemAmount(item), item.basis),
			dueCents: planDueCents(itemAmount(item), item.basis, item.dueMonths, month)
		});
		map.set(item.loanId, list);
	}
	return map;
}

export function buildLoanView(
	loan: Loan,
	periods: Period[],
	specials: Special[],
	actuals: Actual[],
	items: PlanLoanItem[],
	now = new Date()
): LoanView {
	const month = monthOfDate(now);
	const plan = amortize(loan, periods, specials);
	const without = amortize(loan, periods, []);
	const limitCents = specialLimitCents(loan);
	return {
		loan,
		periods,
		specials,
		month,
		plan,
		without,
		comparison: plan.ok ? compareSpecials(loan, plan.rows, without, month) : null,
		years: yearsOf(plan.rows, limitCents),
		yearsWithout: yearsOf(without.rows, limitCents),
		limitCents,
		actuals: actuals.map((a) => {
			const planCents = plan.ok ? residualOnDate(loan.principalCents, plan.rows, a.date) : null;
			return {
				...a,
				planCents,
				deviation: planCents === null ? null : a.residualCents - planCents
			};
		}),
		planLines: comparePlan(items, loan, periods, specials, plan.rows, month)
	};
}

function group<T extends { loanId: string }>(rows: T[]): Map<string, T[]> {
	const map = new Map<string, T[]>();
	for (const r of rows) map.set(r.loanId, [...(map.get(r.loanId) ?? []), r]);
	return map;
}

/** Alle Kredite fertig gerechnet (Liste, Übersicht, Export; eine Abfrage je Tabelle). */
export function loadLoanViews(db: Db, now = new Date()): LoanView[] {
	const periods = group(listPeriods(db));
	const specials = group(listSpecials(db));
	const actuals = group(listActuals(db));
	const items = loanItemsAt(db, monthOfDate(now), now);
	return listLoans(db).map((loan) =>
		buildLoanView(
			loan,
			periods.get(loan.id) ?? [],
			specials.get(loan.id) ?? [],
			actuals.get(loan.id) ?? [],
			items.get(loan.id) ?? [],
			now
		)
	);
}

/** Ein Kredit fertig gerechnet (Detailseite). */
export function loadLoanView(db: Db, loan: Loan, now = new Date()): LoanView {
	return buildLoanView(
		loan,
		listPeriods(db, loan.id),
		listSpecials(db, loan.id),
		listActuals(db, loan.id),
		loanItemsAt(db, monthOfDate(now), now).get(loan.id) ?? [],
		now
	);
}

/** Kurzinfo für die Übersicht (Vermögen und Schulden): Restschuld je Kredit. */
export function loansOverview(views: LoanView[]) {
	return views.map((v) => ({
		id: v.loan.id,
		name: v.loan.name,
		ok: v.plan.ok,
		residual: v.comparison?.with.currentResidual ?? null,
		paidThrough: v.comparison?.with.paidThrough ?? null,
		debtFree: v.comparison?.with.debtFreeMonth ?? null,
		planDiffers: v.planLines.some((l) => l.differs)
	}));
}

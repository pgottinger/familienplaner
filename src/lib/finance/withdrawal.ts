/**
 * Entnahmeplan eines Depots (Issue #156): Wie viel lässt sich nach der Sparphase jeden Monat
 * entnehmen – ohne Verzehr (das Kapital bleibt erhalten) oder mit Verzehr über 15, 20, 25 oder
 * 30 Jahre. Rein und deterministisch, nur ganze Cent.
 *
 * Konvention wie beim Soll (T-2), nur umgekehrt: Die Entnahme (brutto, gleich hoch in jedem
 * Monat) geht am **Monatsanfang** ab, danach verzinst sich der Rest einen Monat mit
 * Jahresrendite ÷ 12 (je Monat auf Cent gerundet).
 *
 * Steuern (netto): Jede Entnahme ist ein Verkauf. Versteuert wird nur ihr Gewinnanteil –
 * der Anteil des Depots, der über dem Einstand (eingezahltes Geld) liegt, Durchschnittsmethode –
 * nach Teilfreistellung und abzüglich des im Kalenderjahr noch freien Freistellungsauftrags
 * (jeden Januar wieder voll), darauf Abgeltungsteuer ({@link capitalGainsTax}). Die Steuer
 * mindert die Auszahlung, nicht das Kapital. In der Sparphase fällt keine Steuer an
 * (Vorabpauschale nicht berücksichtigt).
 */
import { roundDiv } from './money.ts';
import { addMonths, monthRange } from './months.ts';
import {
	capitalGainsTax,
	sortSections,
	targetCurve,
	type ExtraInflows,
	type SavingsSection,
	type TargetStatus,
	type TaxSettings
} from './savings.ts';

/** Laufzeiten der Entnahme mit Verzehr in Jahren. */
export const WITHDRAWAL_YEARS = [15, 20, 25, 30] as const;

/** So lange zeigt das Diagramm die Entnahme (längste Laufzeit). */
export const WITHDRAWAL_HORIZON_YEARS = 30;

/** Woran das Ende der Sparphase erkannt wurde. */
export type WithdrawalStartReason = 'planEnd' | 'targetMonth' | 'targetReached';

export interface WithdrawalStart {
	/** Erster Monat der Entnahme. */
	month: string;
	reason: WithdrawalStartReason;
}

/**
 * Beginn der Entnahme = Ende der Sparphase: ein letzter Abschnitt ohne Rate nach einem mit
 * Rate (die Sparphase endet mit dem letzten Sparplan, entnommen wird ab dem Monat dieses
 * Abschnitts); sonst der Monat nach dem Zielmonat; sonst der Monat, nachdem das Soll den
 * Zielbetrag erreicht. Null, wenn die Sparphase kein Ende hat.
 */
export function withdrawalStart(
	sections: SavingsSection[],
	target: TargetStatus | null
): WithdrawalStart | null {
	const sorted = sortSections(sections);
	const last = sorted.at(-1);
	if (!last) return null;
	if (last.rateCents === 0 && sorted.slice(0, -1).some((s) => s.rateCents > 0)) {
		return { month: last.fromMonth, reason: 'planEnd' };
	}
	if (target?.targetMonth) {
		return { month: addMonths(target.targetMonth, 1), reason: 'targetMonth' };
	}
	if (target?.reachedIn) {
		return { month: addMonths(target.reachedIn, 1), reason: 'targetReached' };
	}
	return null;
}

/**
 * Kapital und Einstand zu Beginn der Entnahme: das Soll am Ende der Sparphase (Monatsletzter
 * vor dem Beginn) und die Summe der Einzahlungen bis dahin (Startstände, Raten, Zulagen; ein
 * Abschnitt mit eigenem Startstand setzt den Einstand auf diesen). Hat der Abschnitt, mit dem
 * die Entnahme beginnt, einen Startstand, gilt er als Kapital (Einstand unverändert). Null
 * ohne Soll.
 */
export function startCapital(
	sections: SavingsSection[],
	start: WithdrawalStart,
	extras: ExtraInflows
): { capitalCents: number; basisCents: number } | null {
	const sorted = sortSections(sections);
	const curve = targetCurve(sorted, addMonths(start.month, -1), extras);
	const end = curve.at(-1);
	if (!end) return null;
	const starts = new Map(
		sorted.map((s, i) => [s.fromMonth, i === 0 ? (s.startCents ?? 0) : s.startCents])
	);
	let basis = 0;
	for (const p of curve) {
		const reset = starts.get(p.month);
		if (reset != null) basis = reset;
		basis += p.rate + p.extra;
	}
	const last = sorted.at(-1)!;
	const capital =
		start.reason === 'planEnd' && last.startCents != null ? last.startCents : end.cents;
	return { capitalCents: capital, basisCents: basis };
}

/**
 * Kapital am Ende jedes Monats bei gleichbleibender Entnahme `payoutCents` (Konvention oben).
 * Ein negativer Rest wird nicht verzinst, er bleibt als Fehlbetrag stehen.
 */
export function withdrawalCurve(
	capitalCents: number,
	payoutCents: number,
	months: number,
	returnMilliPct: number
): number[] {
	const out: number[] = [];
	let balance = capitalCents;
	for (let k = 0; k < months; k++) {
		const base = balance - payoutCents;
		balance = base + (base > 0 ? roundDiv(BigInt(base) * BigInt(returnMilliPct), 1_200_000n) : 0);
		out.push(balance);
	}
	return out;
}

/**
 * Höchste Entnahme je Monat in Cent, bei der das Kapital nach `months` Monaten noch mindestens
 * `targetCents` beträgt (Bisektion über ganze Cent). Null, wenn schon ohne Entnahme weniger
 * übrig bliebe (z. B. ohne Verzehr bei negativer Rendite) oder kein Kapital da ist.
 */
export function solvePayout(
	capitalCents: number,
	months: number,
	returnMilliPct: number,
	targetCents: number
): number | null {
	const end = (payout: number) =>
		withdrawalCurve(capitalCents, payout, months, returnMilliPct).at(-1) ?? capitalCents;
	if (capitalCents <= 0 || end(0) < targetCents) return null;
	let lo = 0;
	let hi = capitalCents;
	while (lo < hi) {
		const mid = Math.ceil((lo + hi) / 2);
		if (end(mid) >= targetCents) lo = mid;
		else hi = mid - 1;
	}
	return lo;
}

/**
 * Steuer auf jede Entnahme (Cent je Monat), Konvention oben. `curve` ist das Kapital am Ende
 * jedes Monats ({@link withdrawalCurve}); vor einer Entnahme steht also das Kapital des
 * Vormonats (im ersten Monat `capitalCents`).
 */
export function withdrawalTaxes(
	capitalCents: number,
	basisCents: number,
	payoutCents: number,
	months: string[],
	curve: number[],
	tax: TaxSettings
): number[] {
	let basis = Math.max(0, basisCents);
	let allowance = tax.allowanceCents;
	return months.map((month, k) => {
		if (k > 0 && month.endsWith('-01')) allowance = tax.allowanceCents;
		const value = k === 0 ? capitalCents : curve[k - 1];
		if (value <= 0 || payoutCents <= 0) return 0;
		const sold = Math.min(payoutCents, value);
		// Durchschnittsmethode: Der Verkauf trägt anteilig Einstand und Gewinn.
		const basisSold = Math.min(basis, roundDiv(BigInt(sold) * BigInt(basis), value));
		basis -= basisSold;
		const gain = sold - basisSold;
		if (gain <= 0) return 0;
		const liable = gain - roundDiv(gain * tax.partialExemptionBp, 10_000);
		const free = Math.min(allowance, liable);
		allowance -= free;
		return capitalGainsTax(liable - free, tax.churchTaxBp);
	});
}

export interface WithdrawalVariant {
	/** Laufzeit in Jahren; null = ohne Verzehr. */
	years: number | null;
	/** Letzter Monat der Entnahme (ohne Verzehr: Ende des Diagramms). */
	untilMonth: string;
	/** Entnahme je Monat vor Steuern; null, wenn keine möglich ist. */
	grossCents: number | null;
	/** Auszahlung nach Steuern: Durchschnitt über die Laufzeit und im ersten Jahr (ohne Steuern null). */
	netAverageCents: number | null;
	netFirstYearCents: number | null;
	/** Steuern über die ganze Laufzeit (ohne Steuern null). */
	taxTotalCents: number | null;
	/** Kapital am Ende jedes Monats über den ganzen Zeitraum des Diagramms (nach Ende 0). */
	curve: number[];
}

export interface WithdrawalPlan {
	start: WithdrawalStart;
	/** Kapital und Einstand am Ende der Sparphase (Soll laut Sparplan). */
	capitalCents: number;
	basisCents: number;
	/** Rendite in der Entnahme: die des letzten Abschnitts. */
	returnMilliPct: number;
	/** Monate des Diagramms ab Beginn ({@link WITHDRAWAL_HORIZON_YEARS} Jahre). */
	months: string[];
	/** Ohne Verzehr, dann mit Verzehr über {@link WITHDRAWAL_YEARS}. */
	variants: WithdrawalVariant[];
}

/** Durchschnitt ganzer Cent, kaufmännisch gerundet. */
const average = (values: number[]) =>
	values.length
		? roundDiv(
				values.reduce((s, v) => s + v, 0),
				values.length
			)
		: 0;

/**
 * Entnahmeplan eines Depots mit Sparplan: ohne Verzehr (Kapital nach
 * {@link WITHDRAWAL_HORIZON_YEARS} Jahren mindestens so hoch wie zu Beginn) und mit Verzehr
 * (Kapital am Ende mindestens 0). Null, wenn die Sparphase kein Ende hat
 * ({@link withdrawalStart}) oder am Ende kein Kapital da ist. Ohne `tax` keine Nettowerte.
 */
export function withdrawalPlan(
	sections: SavingsSection[],
	target: TargetStatus | null,
	extras: ExtraInflows,
	tax: TaxSettings | null
): WithdrawalPlan | null {
	const start = withdrawalStart(sections, target);
	if (!start) return null;
	const capital = startCapital(sections, start, extras);
	if (!capital || capital.capitalCents <= 0) return null;
	const { capitalCents, basisCents } = capital;
	const returnMilliPct = sortSections(sections).at(-1)!.returnMilliPct;
	const months = monthRange(start.month, addMonths(start.month, WITHDRAWAL_HORIZON_YEARS * 12 - 1));
	const variant = (years: number | null): WithdrawalVariant => {
		const span = years === null ? months : months.slice(0, years * 12);
		const gross = solvePayout(
			capitalCents,
			span.length,
			returnMilliPct,
			years === null ? capitalCents : 0
		);
		const base = { years, untilMonth: span.at(-1)!, grossCents: gross };
		if (gross === null) {
			return {
				...base,
				netAverageCents: null,
				netFirstYearCents: null,
				taxTotalCents: null,
				curve: []
			};
		}
		const curve = withdrawalCurve(capitalCents, gross, span.length, returnMilliPct);
		const taxes = tax ? withdrawalTaxes(capitalCents, basisCents, gross, span, curve, tax) : null;
		return {
			...base,
			netAverageCents: taxes && gross - average(taxes),
			netFirstYearCents: taxes && gross - average(taxes.slice(0, 12)),
			taxTotalCents: taxes && taxes.reduce((s, t) => s + t, 0),
			curve: curve
				.map((c) => Math.max(0, c))
				.concat(new Array<number>(months.length - span.length).fill(0))
		};
	};
	return {
		start,
		capitalCents,
		basisCents,
		returnMilliPct,
		months,
		variants: [variant(null), ...WITHDRAWAL_YEARS.map(variant)]
	};
}

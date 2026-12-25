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
 * mindert die Auszahlung, nicht das Kapital. In der Sparphase rechnet der Plan mit dem
 * Sparplan „mit Steuern“ ({@link startCapital}).
 */
import { roundDiv } from './money.ts';
import { addMonths, monthRange } from './months.ts';
import {
	capitalGainsTax,
	projectCurve,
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
 * Grundlage des Entnahmeplans: vom neuesten Stand mit der angenommenen Rendite des Sparplans
 * (`stand`, Standard), vom neuesten Stand mit der bisherigen Rendite (`bisher`) oder das Soll
 * laut Sparplan (`soll`, reine Prognose).
 */
export const WITHDRAWAL_BASES = ['stand', 'bisher', 'soll'] as const;
export type WithdrawalBasis = (typeof WITHDRAWAL_BASES)[number];

/** Grundlage aus dem Adressparameter; Unbekanntes wird zum Standard. */
export function toWithdrawalBasis(value: string | null): WithdrawalBasis {
	return (WITHDRAWAL_BASES as readonly string[]).includes(value ?? '')
		? (value as WithdrawalBasis)
		: 'stand';
}

/**
 * Einzahlungen laut Sparplan bis einschließlich `month`: Startstände, Raten und Zulagen; ein
 * Abschnitt mit eigenem Startstand setzt die Summe auf diesen.
 */
export function plannedContributions(
	sections: SavingsSection[],
	month: string,
	extras: ExtraInflows
): number {
	const sorted = sortSections(sections);
	const starts = new Map(
		sorted.map((s, i) => [s.fromMonth, i === 0 ? (s.startCents ?? 0) : s.startCents])
	);
	let sum = 0;
	for (const p of targetCurve(sorted, month, extras)) {
		const reset = starts.get(p.month);
		if (reset != null) sum = reset;
		sum += p.rate + p.extra;
	}
	return sum;
}

export interface WithdrawalCapital {
	/** Kapital am Monatsletzten vor dem Beginn der Entnahme. */
	capitalCents: number;
	/** Einstand: der Teil des Kapitals, auf den bei der Entnahme keine Steuer mehr anfällt. */
	basisCents: number;
	/** Rendite in der Entnahme. */
	returnMilliPct: number;
}

/**
 * Kapital und Einstand zu Beginn der Entnahme je Grundlage, in der Sparphase mit `tax`
 * versteuert (Konvention von {@link targetCurve}: der Jahresertrag gilt im Dezember als
 * versteuert und zählt danach zum Einstand).
 *
 * - `soll`: Soll am Ende der Sparphase, Rendite des letzten Abschnitts. Einstand mit Steuern
 *   das ganze Kapital, ohne die Einzahlungen.
 * - `stand`/`bisher`: Fortschreibung vom neuesten Stand ({@link projectCurve}) mit den
 *   Renditen der Abschnitte bzw. der bisherigen Rendite, die auch in der Entnahme gilt.
 *   Einstand = Einzahlungen laut Sparplan bis zum Stand (höchstens der Stand: dessen
 *   Wertzuwachs ist noch nicht versteuert) plus der Zuwachs danach (mit Steuern) bzw. die
 *   Einzahlungen danach (ohne). Liegt der Stand schon am Ende der Sparphase oder danach, ist
 *   er das Kapital.
 *
 * Null ohne Soll, ohne Stand bzw. ohne bisherige Rendite.
 */
export function startCapital(
	sections: SavingsSection[],
	start: WithdrawalStart,
	extras: ExtraInflows,
	tax: TaxSettings | null,
	basis: WithdrawalBasis = 'soll',
	latest: { month: string; cents: number } | null = null,
	historicMilliPct: number | null = null
): WithdrawalCapital | null {
	const sorted = sortSections(sections);
	const last = sorted.at(-1);
	if (!last) return null;
	const end = addMonths(start.month, -1);
	if (basis === 'soll') {
		const point = targetCurve(sorted, end, extras, tax).at(-1);
		if (!point) return null;
		return {
			capitalCents: point.cents,
			basisCents: tax ? point.cents : plannedContributions(sorted, end, extras),
			returnMilliPct: last.returnMilliPct
		};
	}
	if (!latest || (basis === 'bisher' && historicMilliPct === null)) return null;
	const override = basis === 'bisher' ? historicMilliPct : null;
	const curve = projectCurve(sorted, latest, end, extras, tax, override);
	const capital = curve.at(-1)?.cents ?? latest.cents;
	const atStand = Math.min(
		Math.max(0, latest.cents),
		plannedContributions(sorted, latest.month, extras)
	);
	const after = tax ? capital - latest.cents : curve.reduce((sum, p) => sum + p.rate + p.extra, 0);
	return {
		capitalCents: capital,
		basisCents: Math.max(0, atStand + after),
		returnMilliPct: override ?? last.returnMilliPct
	};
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

export interface WithdrawalPlan extends WithdrawalCapital {
	start: WithdrawalStart;
	/** Grundlage von Kapital, Einstand und Rendite ({@link startCapital}). */
	basis: WithdrawalBasis;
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
 * ({@link withdrawalStart}) oder für die Grundlage am Ende kein Kapital da ist. `tax` gilt in
 * der Sparphase und für die Nettowerte; ohne `tax` keine Nettowerte.
 */
export function withdrawalPlan(
	sections: SavingsSection[],
	target: TargetStatus | null,
	extras: ExtraInflows,
	tax: TaxSettings | null,
	basis: WithdrawalBasis = 'soll',
	latest: { month: string; cents: number } | null = null,
	historicMilliPct: number | null = null
): WithdrawalPlan | null {
	const start = withdrawalStart(sections, target);
	if (!start) return null;
	const capital = startCapital(sections, start, extras, tax, basis, latest, historicMilliPct);
	if (!capital || capital.capitalCents <= 0) return null;
	const { capitalCents, basisCents, returnMilliPct } = capital;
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
		basis,
		capitalCents,
		basisCents,
		returnMilliPct,
		months,
		variants: [variant(null), ...WITHDRAWAL_YEARS.map(variant)]
	};
}

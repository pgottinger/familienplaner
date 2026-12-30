/**
 * Entnahmeplan eines Depots (Issue #156): Wie viel lässt sich nach der Sparphase jeden Monat
 * entnehmen – kein Verzehr oder Verzehr über 15, 20, 25 oder 30 Jahre.
 *
 * Gerechnet wird **genau wie in der Rente** (`retirement.ts`, dieselben Funktionen und Annahmen):
 * Die Entnahme geht am Monatsanfang ab und steigt mit der Inflation, alle Ergebnisse stehen in
 * heutiger Kaufkraft (Monat `now`). „Kein Verzehr“ heißt: nur der Ertrag über der Inflation. In
 * der Entnahme gilt die Rendite in der Rente, in der Sparphase die des Sparplans ohne Steuern.
 *
 * Steuern (netto): Jede Entnahme ist ein Verkauf. Versteuert wird nur ihr Gewinnanteil –
 * der Anteil des Depots, der über dem Einstand (eingezahltes Geld) liegt, Durchschnittsmethode –
 * nach Teilfreistellung und abzüglich des im Kalenderjahr noch freien Freistellungsauftrags
 * (jeden Januar wieder voll), darauf Abgeltungsteuer ({@link capitalGainsTax}). Gerechnet wird
 * sie in Euro des Jahres; sie mindert die Auszahlung, nicht das Kapital.
 */
import { roundDiv } from './money.ts';
import { addMonths, monthRange } from './months.ts';
import { growth, monthsBetween, remainingCapital, toReal, withdrawal } from './retirement.ts';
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

/** Annahmen aus der Rente (mittleres Szenario), in Tausendstel Prozent. */
export interface WithdrawalAssumptions {
	inflationMilliPct: number;
	returnAfterMilliPct: number;
}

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
 * laut Sparplan (`soll`, reine Prognose). Sie bestimmt nur das Kapital zu Beginn.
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
	/** Kapital am Monatsletzten vor dem Beginn der Entnahme, in Euro des Jahres. */
	nominalCents: number;
	/** Einstand: der Teil davon, auf den bei der Entnahme keine Steuer anfällt. */
	basisCents: number;
}

/**
 * Kapital und Einstand vor der Entnahme ab `startMonth`, ohne Steuern in der Sparphase (sie
 * fallen beim Verkauf an, wie in der Rente).
 *
 * - `soll`: Soll am Ende der Sparphase, Einstand = Einzahlungen laut Sparplan.
 * - `stand`/`bisher`: Fortschreibung vom neuesten Stand ({@link projectCurve}) mit den
 *   Renditen der Abschnitte bzw. der bisherigen Rendite. Einstand = Einzahlungen laut Sparplan
 *   bis zum Stand (höchstens der Stand; ohne Sparplan bis dahin der ganze Stand) plus die
 *   Einzahlungen danach. Liegt der Stand schon am Ende der Sparphase oder danach, ist er das
 *   Kapital.
 *
 * Null ohne Soll, ohne Stand bzw. ohne bisherige Rendite.
 */
export function startCapital(
	sections: SavingsSection[],
	startMonth: string,
	extras: ExtraInflows,
	basis: WithdrawalBasis = 'soll',
	latest: { month: string; date?: string; cents: number } | null = null,
	historicMilliPct: number | null = null
): WithdrawalCapital | null {
	const sorted = sortSections(sections);
	const end = addMonths(startMonth, -1);
	if (basis === 'soll') {
		const point = targetCurve(sorted, end, extras).at(-1);
		if (!point) return null;
		return {
			nominalCents: point.cents,
			basisCents: plannedContributions(sorted, end, extras)
		};
	}
	if (!latest || (basis === 'bisher' && historicMilliPct === null)) return null;
	const override = basis === 'bisher' ? historicMilliPct : null;
	const curve = projectCurve(sorted, latest, end, extras, null, override);
	const planned = plannedContributions(sorted, latest.month, extras);
	const atStand = planned > 0 ? Math.min(planned, latest.cents) : latest.cents;
	return {
		nominalCents: curve.at(-1)?.cents ?? latest.cents,
		basisCents: Math.max(0, atStand + curve.reduce((sum, p) => sum + p.rate + p.extra, 0))
	};
}

/**
 * Steuer auf jede Entnahme (Cent je Monat), Konvention oben, alles in Euro des jeweiligen
 * Jahres: `values` ist das Kapital vor der Entnahme, `payouts` die Entnahme je Monat.
 */
export function withdrawalTaxes(
	values: number[],
	basisCents: number,
	payouts: number[],
	months: string[],
	tax: TaxSettings
): number[] {
	let basis = Math.max(0, basisCents);
	let allowance = tax.allowanceCents;
	return months.map((month, k) => {
		if (k > 0 && month.endsWith('-01')) allowance = tax.allowanceCents;
		const value = values[k];
		if (value <= 0 || payouts[k] <= 0) return 0;
		const sold = Math.min(payouts[k], value);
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

/** Alle Beträge in heutiger Kaufkraft. */
export interface WithdrawalVariant {
	/** Laufzeit in Jahren; null = kein Verzehr. */
	years: number | null;
	/** Letzter Monat der Entnahme (kein Verzehr: Ende des Diagramms). */
	untilMonth: string;
	/** Entnahme je Monat vor Steuern; steigt mit der Inflation. */
	drawCents: number;
	/** Entnahme, die nie steigt (ohne Inflationsausgleich); nur zum Vergleich, wie in der Rente. */
	flatCents: number;
	/** Auszahlung nach Steuern: Durchschnitt über die Laufzeit und im ersten Jahr (ohne Steuern null). */
	netAverageCents: number | null;
	netFirstYearCents: number | null;
	/** Kapital am Anfang jedes Monats des Diagramms, vor der Entnahme (nach Ende 0). */
	curve: number[];
}

export interface WithdrawalPlan extends WithdrawalCapital {
	start: WithdrawalStart;
	/** Grundlage von Kapital und Einstand ({@link startCapital}). */
	basis: WithdrawalBasis;
	/** Kapital zu Beginn in heutiger Kaufkraft. */
	capitalCents: number;
	assumptions: WithdrawalAssumptions;
	/** Monate des Diagramms: {@link WITHDRAWAL_HORIZON_YEARS} Jahre ab Beginn und der Monat danach. */
	months: string[];
	/** Kein Verzehr, dann Verzehr über {@link WITHDRAWAL_YEARS}. */
	variants: WithdrawalVariant[];
}

const average = (values: number[]) => Math.round(values.reduce((s, v) => s + v, 0) / values.length);

/**
 * Entnahmeplan eines Depots mit Sparplan. Null, wenn die Sparphase kein Ende hat
 * ({@link withdrawalStart}) oder für die Grundlage am Ende kein Kapital da ist. Ist die
 * Sparphase schon vorbei, beginnt die Entnahme heute (`now`), wie in der Rente. `tax` gilt für
 * die Nettowerte; ohne `tax` keine Nettowerte.
 */
export function withdrawalPlan(
	sections: SavingsSection[],
	target: TargetStatus | null,
	extras: ExtraInflows,
	tax: TaxSettings | null,
	now: string,
	assumptions: WithdrawalAssumptions,
	basis: WithdrawalBasis = 'soll',
	latest: { month: string; date?: string; cents: number } | null = null,
	historicMilliPct: number | null = null
): WithdrawalPlan | null {
	const planned = withdrawalStart(sections, target);
	if (!planned) return null;
	const start = { ...planned, month: planned.month < now ? now : planned.month };
	const capital = startCapital(sections, start.month, extras, basis, latest, historicMilliPct);
	if (!capital || capital.nominalCents <= 0) return null;
	const { inflationMilliPct: inflation, returnAfterMilliPct: rate } = assumptions;
	const capitalCents = Math.round(toReal(capital.nominalCents, start.month, now, inflation));
	const horizon = WITHDRAWAL_HORIZON_YEARS * 12;
	const months = monthRange(start.month, addMonths(start.month, horizon));
	const before = monthsBetween(now, start.month);
	/** Preise im Monat `k` der Entnahme gegenüber heute. */
	const prices = months.map((_, k) => growth(inflation, before + k));
	const variant = (years: number | null): WithdrawalVariant => {
		const duration = years === null ? null : years * 12;
		const span = months.slice(0, duration ?? horizon);
		const drawCents = withdrawal(capitalCents, rate, inflation, duration);
		const curve = months.map((_, k) =>
			Math.round(remainingCapital(capitalCents, drawCents, rate, inflation, k, duration))
		);
		const net = tax
			? withdrawalTaxes(
					span.map((_, k) => Math.round(curve[k] * prices[k])),
					capital.basisCents,
					span.map((_, k) => Math.round(drawCents * prices[k])),
					span,
					tax
				).map((t, k) => drawCents - t / prices[k])
			: null;
		return {
			years,
			untilMonth: span.at(-1)!,
			drawCents,
			flatCents: withdrawal(capitalCents, rate, 0, duration),
			netAverageCents: net && average(net),
			netFirstYearCents: net && average(net.slice(0, 12)),
			curve
		};
	};
	return {
		...capital,
		start,
		basis,
		capitalCents,
		assumptions,
		months,
		variants: [variant(null), ...WITHDRAWAL_YEARS.map(variant)]
	};
}

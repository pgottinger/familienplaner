/**
 * Tilgungsplan eines Annuitätendarlehens (Issue #114, Stufe 3, US-12 bis US-15, E-12).
 * Reine Rechnung ohne Datenbank; gespeichert werden nur die Eingaben, der Plan wird bei
 * jedem Aufruf neu gerechnet (höchstens 600 Zeilen, unter 1 ms).
 *
 * Konvention `monthly_30_360` (E-12, dokumentiert in der Hilfe):
 * - Die Rate wird am **Monatsende** gezahlt, die erste im Monat `firstPaymentMonth`.
 * - Monatszins = Restschuld × Sollzins ÷ 12, kaufmännisch auf den Cent gerundet (BigInt, wie
 *   alle Beträge über `roundDiv`). Jeder Monat zählt gleich lang (30/360).
 * - Tilgung = Rate − Zins. Ist der Rest kleiner, ist die **letzte Rate = Rest + Zins**.
 * - Sondertilgungen kommen **nach der Rate** desselben Monats und werden auf die Restschuld
 *   gekürzt; die Restschuld wird nie negativ.
 * - Abschnitte (Anschlussfinanzierung, US-15) gelten ab ihrem Monat mit neuem Satz und neuer
 *   Rate, bis zum nächsten Abschnitt.
 * - Deckt die Rate den Zins eines Monats nicht, bricht die Rechnung mit Fehler ab; ebenso nach
 *   600 Monaten (50 Jahre).
 * Weitere Konventionen (z. B. tagesgenau act/360) kommen als weiterer Wert von `convention`
 * dazu, falls der Plan der Bank abweicht.
 */
import { roundDiv } from './money.ts';
import { ALL_MONTHS, addMonths, monthsOfMask } from './months.ts';

export const LOAN_CONVENTIONS = ['monthly_30_360'] as const;
export type LoanConvention = (typeof LOAN_CONVENTIONS)[number];

export const CONVENTION_LABELS: Record<LoanConvention, string> = {
	monthly_30_360: 'Monatlich, Zins = Sollzins ÷ 12 (30/360)'
};

/** Höchstens 600 Monatszeilen (50 Jahre). */
export const MAX_MONTHS = 600;

export const NOT_COVERED = 'Die Rate deckt die Zinsen nicht.';
export const TOO_LONG = 'Der Kredit läuft länger als 50 Jahre.';

export interface LoanTerms {
	principalCents: number;
	/** Monat der ersten Rate `YYYY-MM`. */
	firstPaymentMonth: string;
	/** Sollzins p. a. in Tausendstel Prozent (3,8 % = 3800). */
	rateMilliPct: number;
	paymentCents: number;
	/** Ende der Zinsbindung (letzter Monat mit dem Satz), null = unbekannt. */
	fixedUntilMonth: string | null;
	/** Sondertilgungsrecht p. a. in Hundertstel Prozent des Darlehens (5 % = 500), null = keins. */
	specialLimitBp: number | null;
	convention: LoanConvention;
}

/** Abschnitt ab einem Monat (Anschlussfinanzierung, US-15). */
export interface LoanPeriod {
	fromMonth: string;
	rateMilliPct: number;
	paymentCents: number;
}

export const SPECIAL_KINDS = ['monthly', 'yearly', 'once'] as const;
export type SpecialKind = (typeof SPECIAL_KINDS)[number];

export const SPECIAL_KIND_LABELS: Record<SpecialKind, string> = {
	monthly: 'jeden Monat',
	yearly: 'jährlich',
	once: 'einmalig'
};

/**
 * Sondertilgung (US-14, AN-7): `monthly` jeden Monat von `fromMonth` bis `toMonth`, `yearly`
 * im Monat `month` (1–12) jedes Jahres im Zeitraum, `once` genau im Monat `fromMonth`.
 */
export interface LoanSpecial {
	kind: SpecialKind;
	month: number | null;
	fromMonth: string;
	toMonth: string | null;
	amountCents: number;
}

export interface LoanRow {
	month: string;
	/** Sollzins des Monats (Tausendstel Prozent). */
	rateMilliPct: number;
	/** Gezahlte Rate (letzte Rate: Rest + Zins). */
	payment: number;
	interest: number;
	principal: number;
	special: number;
	/** Restschuld nach Rate und Sondertilgung. */
	residual: number;
}

export type Amortization =
	{ ok: true; rows: LoanRow[] } | { ok: false; error: string; month: string; rows: LoanRow[] };

/** Abschnitt, der in `month` gilt (der Kredit selbst bis zum ersten Abschnitt). */
export function periodAt(
	terms: Pick<LoanTerms, 'rateMilliPct' | 'paymentCents'>,
	periods: LoanPeriod[],
	month: string
): { rateMilliPct: number; paymentCents: number } {
	let current = { rateMilliPct: terms.rateMilliPct, paymentCents: terms.paymentCents };
	let from = '';
	for (const p of periods) {
		if (p.fromMonth <= month && p.fromMonth >= from) {
			current = { rateMilliPct: p.rateMilliPct, paymentCents: p.paymentCents };
			from = p.fromMonth;
		}
	}
	return current;
}

/** Ist die Sondertilgung in `month` fällig? */
export function specialDue(s: LoanSpecial, month: string): boolean {
	if (s.kind === 'once') return s.fromMonth === month;
	if (month < s.fromMonth || (s.toMonth !== null && month > s.toMonth)) return false;
	return s.kind === 'monthly' || Number(month.slice(5, 7)) === s.month;
}

/** Summe der in `month` fälligen Sondertilgungen (vor dem Kürzen auf die Restschuld). */
export function specialsIn(specials: LoanSpecial[], month: string): number {
	return specials.reduce((sum, s) => (specialDue(s, month) ? sum + s.amountCents : sum), 0);
}

/** Monatszins nach der Konvention (kaufmännisch auf Cent). */
export function monthlyInterest(residual: number, rateMilliPct: number): number {
	// Satz in Tausendstel Prozent: Zins = Rest × milli / 100.000 / 12.
	return roundDiv(BigInt(residual) * BigInt(rateMilliPct), 1_200_000n);
}

/**
 * Tilgungsplan bis zur Restschuld 0 (US-13). Bei einem Fehler stehen die Zeilen bis dahin im
 * Ergebnis, damit die Seite zeigen kann, wo es hakt.
 */
export function amortize(
	terms: LoanTerms,
	periods: LoanPeriod[] = [],
	specials: LoanSpecial[] = []
): Amortization {
	const rows: LoanRow[] = [];
	let residual = terms.principalCents;
	let month = terms.firstPaymentMonth;
	while (residual > 0) {
		if (rows.length >= MAX_MONTHS) return { ok: false, error: TOO_LONG, month, rows };
		const { rateMilliPct, paymentCents } = periodAt(terms, periods, month);
		const interest = monthlyInterest(residual, rateMilliPct);
		if (paymentCents <= interest) return { ok: false, error: NOT_COVERED, month, rows };
		let principal = paymentCents - interest;
		let payment = paymentCents;
		if (principal >= residual) {
			principal = residual;
			payment = residual + interest;
		}
		residual -= principal;
		const special = Math.min(specialsIn(specials, month), residual);
		residual -= special;
		rows.push({ month, rateMilliPct, payment, interest, principal, special, residual });
		month = addMonths(month, 1);
	}
	return { ok: true, rows };
}

/** Rate aus anfänglicher Tilgung (US-12, T-139): (Zins + Tilgung) × Darlehen ÷ 12. */
export function paymentFromInitialRepayment(
	principalCents: number,
	rateMilliPct: number,
	repaymentMilliPct: number
): number {
	return roundDiv(BigInt(principalCents) * BigInt(rateMilliPct + repaymentMilliPct), 1_200_000n);
}

/** Anfängliche Tilgung in Tausendstel Prozent aus der Rate (Anzeige). */
export function initialRepaymentMilliPct(terms: LoanTerms): number {
	if (terms.principalCents <= 0) return 0;
	return (
		roundDiv(BigInt(terms.paymentCents) * 1_200_000n, terms.principalCents) - terms.rateMilliPct
	);
}

/** Sondertilgungsrecht eines Jahres in Cent (null = keins). */
export function specialLimitCents(terms: LoanTerms): number | null {
	if (terms.specialLimitBp === null) return null;
	return roundDiv(BigInt(terms.principalCents) * BigInt(terms.specialLimitBp), 10_000n);
}

export interface LoanYear {
	year: number;
	payment: number;
	interest: number;
	principal: number;
	special: number;
	/** Restschuld am Jahresende bzw. nach der letzten Rate. */
	residual: number;
	/** Sondertilgungen des Kalenderjahres über dem Sondertilgungsrecht (US-14). */
	specialOverLimit: boolean;
	rows: LoanRow[];
}

/** Zeilen je Kalenderjahr zusammengefasst (US-13), mit Markierung über dem Recht (T-136). */
export function yearsOf(rows: LoanRow[], limitCents: number | null): LoanYear[] {
	const years: LoanYear[] = [];
	for (const row of rows) {
		const year = Number(row.month.slice(0, 4));
		let y = years.at(-1);
		if (!y || y.year !== year) {
			y = {
				year,
				payment: 0,
				interest: 0,
				principal: 0,
				special: 0,
				residual: 0,
				specialOverLimit: false,
				rows: []
			};
			years.push(y);
		}
		y.payment += row.payment;
		y.interest += row.interest;
		y.principal += row.principal;
		y.special += row.special;
		y.residual = row.residual;
		y.rows.push(row);
	}
	if (limitCents !== null) for (const y of years) y.specialOverLimit = y.special > limitCents;
	return years;
}

/**
 * Restschuld nach allen Raten, die bis einschließlich `month` fällig waren (Rate am
 * Monatsende). Vor der ersten Rate: der Darlehensbetrag.
 */
export function residualAfter(principalCents: number, rows: LoanRow[], month: string): number {
	let residual = principalCents;
	for (const row of rows) {
		if (row.month > month) break;
		residual = row.residual;
	}
	return residual;
}

/**
 * Restschuld an einem Kalendertag `YYYY-MM-DD` (Abgleich mit der Bank, US-15): Die Rate des
 * Monats zählt erst am Monatsletzten.
 */
export function residualOnDate(principalCents: number, rows: LoanRow[], date: string): number {
	const month = date.slice(0, 7);
	const [y, m] = [Number(date.slice(0, 4)), Number(date.slice(5, 7))];
	const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
	const paid = Number(date.slice(8, 10)) >= last ? month : addMonths(month, -1);
	return residualAfter(principalCents, rows, paid);
}

export interface LoanSummary {
	/** Letzter Monat mit gezahlter Rate (vor dem laufenden Monat), null = noch keine Rate. */
	paidThrough: string | null;
	/** Restschuld nach der Rate von `paidThrough`. */
	currentResidual: number;
	/** Restschuld am Ende der Zinsbindung (null = keine Zinsbindung angegeben). */
	fixedEndResidual: number | null;
	/** Monat der letzten Rate („schuldenfrei“). */
	debtFreeMonth: string | null;
	totalInterest: number;
	totalSpecial: number;
	/** Laufzeit in Monaten. */
	months: number;
}

/** Kennzahlen (US-13) zum Stichtag `currentMonth` (laufender Monat, dessen Rate noch aussteht). */
export function summarize(terms: LoanTerms, rows: LoanRow[], currentMonth: string): LoanSummary {
	const before = addMonths(currentMonth, -1);
	const paid = rows.filter((r) => r.month <= before);
	return {
		paidThrough: paid.at(-1)?.month ?? null,
		currentResidual: residualAfter(terms.principalCents, rows, before),
		fixedEndResidual: terms.fixedUntilMonth
			? residualAfter(terms.principalCents, rows, terms.fixedUntilMonth)
			: null,
		debtFreeMonth: rows.at(-1)?.month ?? null,
		totalInterest: rows.reduce((s, r) => s + r.interest, 0),
		totalSpecial: rows.reduce((s, r) => s + r.special, 0),
		months: rows.length
	};
}

/** Zahl der Monate zwischen zwei Monaten (`b` − `a`). */
export function monthsBetween(a: string, b: string): number {
	return (
		(Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 +
		Number(b.slice(5, 7)) -
		Number(a.slice(5, 7))
	);
}

export interface LoanComparison {
	/** Mit Sondertilgungen (Plan, wie er gilt). */
	with: LoanSummary;
	/** Ohne Sondertilgungen. */
	without: LoanSummary | null;
	/** Zinsersparnis durch die Sondertilgungen. */
	interestSaved: number | null;
	/** So viele Monate früher schuldenfrei. */
	monthsEarlier: number | null;
}

/** Vergleich mit / ohne Sondertilgungen (US-14). */
export function compareSpecials(
	terms: LoanTerms,
	withRows: LoanRow[],
	withoutPlan: Amortization,
	currentMonth: string
): LoanComparison {
	const withSummary = summarize(terms, withRows, currentMonth);
	if (!withoutPlan.ok) {
		return { with: withSummary, without: null, interestSaved: null, monthsEarlier: null };
	}
	const without = summarize(terms, withoutPlan.rows, currentMonth);
	return {
		with: withSummary,
		without,
		interestSaved: without.totalInterest - withSummary.totalInterest,
		monthsEarlier:
			withSummary.debtFreeMonth && without.debtFreeMonth
				? monthsBetween(withSummary.debtFreeMonth, without.debtFreeMonth)
				: null
	};
}

// ---------------------------------------------------------------------------
// Plan und Kredit (E-20)

export const LOAN_PARTS = ['payment', 'special'] as const;
export type LoanPart = (typeof LOAN_PARTS)[number];

export const LOAN_PART_LABELS: Record<LoanPart, string> = {
	payment: 'Rate',
	special: 'Sondertilgung'
};

/** Plan-Posten mit Verweis auf einen Kredit, gerechnet für einen Monat. */
export interface PlanLoanItem {
	name: string;
	part: LoanPart;
	/** Monatsanteil (Jahresbetrag ÷ 12). */
	monthlyCents: number;
	/** Im Monat fälliger Betrag; null = Jahresposten ohne Fälligkeitsmonat. */
	dueCents: number | null;
}

/**
 * Betrag eines Plan-Postens, der in `month` fällig ist: Monatsbetrag ganz, Jahresbetrag verteilt
 * auf seine Fälligkeitsmonate. Ohne Angabe (alle Monate) null: Der Monat ist nicht bekannt.
 */
export function planDueCents(
	cents: number,
	basis: 'month' | 'year',
	dueMonths: number,
	month: string
): number | null {
	if (basis === 'month') return cents;
	if (dueMonths === ALL_MONTHS) return null;
	const months = monthsOfMask(dueMonths);
	return months.includes(Number(month.slice(5, 7))) ? roundDiv(cents, months.length) : 0;
}

export interface PlanLoanLine {
	part: LoanPart;
	/** Plan-Posten mit Verweis auf den Kredit: im Monat fällig bzw. Monatsschnitt (`averaged`). */
	planCents: number;
	/** Wert laut Kredit im selben Monat. */
	loanCents: number;
	/** Namen der Plan-Posten. */
	items: string[];
	/** Jährliche Beträge zählen auf beiden Seiten mit einem Zwölftel statt im fälligen Monat. */
	averaged: boolean;
	differs: boolean;
}

/**
 * Regelmäßige Sondertilgung im Monatsschnitt laut Kredit in `month`: monatliche ganz, jährliche
 * als Zwölftel (wie der Monatsanteil eines Jahrespostens), einmalige nicht.
 */
export function regularSpecialPerMonth(specials: LoanSpecial[], month: string): number {
	// Jährliche je Sondertilgung ÷ 12 gerundet – wie der Plan den Monatsanteil je Posten rundet.
	let sum = 0;
	for (const s of specials) {
		if (s.kind === 'once') continue;
		if (month < s.fromMonth || (s.toMonth !== null && month > s.toMonth)) continue;
		sum += s.kind === 'monthly' ? s.amountCents : roundDiv(s.amountCents, 12);
	}
	return sum;
}

/**
 * Abgleich Plan ↔ Kredit (E-20, T-142): je Art (Rate, Sondertilgung) die verweisenden
 * Plan-Posten gegen den Kredit im Monat `month`. Nur Arten, für die es Posten gibt. Ist der
 * Kredit in dem Monat schon abbezahlt, zählt er als 0.
 * Sondertilgungen zählen in dem Monat, in dem sie fällig sind (jährliche nur dort, einmalige
 * nie). Hat ein Jahresposten im Plan keinen Fälligkeitsmonat, geht nur der Monatsschnitt.
 */
export function comparePlan(
	items: PlanLoanItem[],
	terms: LoanTerms,
	periods: LoanPeriod[],
	specials: LoanSpecial[],
	rows: LoanRow[],
	month: string
): PlanLoanLine[] {
	const lines: PlanLoanLine[] = [];
	const lastMonth = rows.at(-1)?.month ?? null;
	const running = month >= terms.firstPaymentMonth && (lastMonth === null || month <= lastMonth);
	for (const part of LOAN_PARTS) {
		const own = items.filter((i) => i.part === part);
		if (!own.length) continue;
		const averaged = part === 'special' && own.some((i) => i.dueCents === null);
		const due = part === 'special' && !averaged;
		const planCents = own.reduce((s, i) => s + (due ? (i.dueCents ?? 0) : i.monthlyCents), 0);
		const loanCents = !running
			? 0
			: part === 'payment'
				? periodAt(terms, periods, month).paymentCents
				: averaged
					? regularSpecialPerMonth(specials, month)
					: specialsIn(
							specials.filter((s) => s.kind !== 'once'),
							month
						);
		lines.push({
			part,
			planCents,
			loanCents,
			items: own.map((i) => i.name),
			averaged,
			differs: planCents !== loanCents
		});
	}
	return lines;
}

// ---------------------------------------------------------------------------
// Anzeige

/** 3800 → „3,800 %“ (Sollzins immer mit drei Nachkommastellen, US-12). */
export function formatRate(milli: number): string {
	const sign = milli < 0 ? '−' : '';
	const abs = Math.abs(milli);
	return `${sign}${Math.floor(abs / 1000)},${String(abs % 1000).padStart(3, '0')} %`;
}

/** 500 → „5 %“, 250 → „2,5 %“ (Sondertilgungsrecht). */
export function formatBp(bp: number): string {
	const whole = Math.floor(bp / 100);
	const rest = bp % 100;
	if (!rest) return `${whole} %`;
	return `${whole},${String(rest).padStart(2, '0').replace(/0$/, '')} %`;
}

/** Sondertilgung als kurzer Text: „jeden Monat ab 01/2024“, „jährlich im Dezember …“. */
export function specialLabel(
	s: LoanSpecial,
	short: (m: string) => string,
	monthName: (n: number) => string
): string {
	if (s.kind === 'once') return `einmalig ${short(s.fromMonth)}`;
	const range = `ab ${short(s.fromMonth)}${s.toMonth ? ` bis ${short(s.toMonth)}` : ''}`;
	if (s.kind === 'monthly') return `jeden Monat ${range}`;
	return `jährlich im ${monthName(s.month ?? 1)} ${range}`;
}

/**
 * Sparkonten (Issue #114, Stufe 2, US-10/US-11): Soll-Kurve eines Sparplans, Monatsverlauf
 * mit Lücken und Abweichung Soll/Ist. Rein und deterministisch, nur ganze Cent.
 *
 * Konvention (T-2): Die Rate geht am **Monatsanfang** ein, danach verzinst sich der Stand
 * einen Monat mit **Jahresrendite ÷ 12**; der Zins wird je Monat kaufmännisch auf Cent
 * gerundet und mit dem gerundeten Wert weitergerechnet. Das Soll eines Monats ist der Stand
 * am Monatsletzten; für einen Stand mitten im Monat zählt der Zins taggenau anteilig
 * ({@link targetOn}, Issue #224).
 */
import { formatEuro, roundDiv } from './money.ts';
import {
	addMonths,
	ALL_MONTHS,
	dayInMonth,
	maskHas,
	monthEnd,
	monthRange,
	MONTH_NAMES,
	monthShare,
	monthShort,
	monthsOfMask
} from './months.ts';

/** Abschnitt eines Sparplans (gilt bis zum nächsten Abschnitt). */
export interface SavingsSection {
	fromMonth: string;
	/** Stand vor der ersten Rate des Abschnitts; null = Soll läuft weiter (erster Abschnitt: 0). */
	startCents: number | null;
	rateCents: number;
	/** Monate mit Rate (Bit 0 = Januar). */
	rateMonths: number;
	/** Rendite p. a. in Tausendstel Prozent (5 % = 5000), darf negativ sein. */
	returnMilliPct: number;
	targetCents: number | null;
	targetMonth: string | null;
}

export interface TargetPoint {
	month: string;
	/** Soll am Monatsletzten. */
	cents: number;
	/** In diesem Monat eingezahlte Rate (0 ohne Fälligkeit). */
	rate: number;
	/** Zins bzw. Wertänderung des Monats laut Annahme. */
	interest: number;
	/** Weitere Einzahlung im Monat (Zulage der Altersvorsorge, Einmalzahlung), 0 ohne. */
	extra: number;
	/** Im Dezember abgezogene Steuer auf den Ertrag des Jahres (nur mit Steuern), sonst 0. */
	tax: number;
}

/**
 * Steuern auf den Ertrag eines Depots (Abgeltungsteuer, vereinfacht): je Kalenderjahr der
 * Ertrag laut Annahme, davon steuerpflichtig der Teil ohne Teilfreistellung, abzüglich
 * Freistellungsauftrag; Verluste eines Jahres werden nicht vorgetragen.
 */
export interface TaxSettings {
	/** Freistellungsauftrag je Jahr in Cent. */
	allowanceCents: number;
	/** Teilfreistellung in Hundertstel Prozent (Aktienfonds 30 % = 3000). */
	partialExemptionBp: number;
	/** Kirchensteuersatz in Hundertstel Prozent (0, 800 oder 900). */
	churchTaxBp: number;
}

/** Teilfreistellungen nach InvStG zur Auswahl (Hundertstel Prozent). */
export const PARTIAL_EXEMPTIONS: { bp: number; label: string }[] = [
	{ bp: 3000, label: 'Aktienfonds/-ETF (30 %)' },
	{ bp: 1500, label: 'Mischfonds (15 %)' },
	{ bp: 6000, label: 'Immobilienfonds (60 %)' },
	{ bp: 8000, label: 'Auslands-Immobilienfonds (80 %)' },
	{ bp: 0, label: 'keine (0 %)' }
];

export const CHURCH_TAX_RATES: { bp: number; label: string }[] = [
	{ bp: 0, label: 'keine' },
	{ bp: 800, label: '8 % (Bayern, Baden-Württemberg)' },
	{ bp: 900, label: '9 % (übrige Länder)' }
];

/**
 * Abgeltungsteuer auf einen steuerpflichtigen Ertrag: Kapitalertragsteuer 25 %, mit
 * Kirchensteuer ermäßigt (Ertrag ÷ (4 + Satz), § 32d EStG), dazu Soli 5,5 % und
 * Kirchensteuer davon; jeder Teil kaufmännisch auf Cent. Ohne Kirchensteuer 26,375 %.
 */
export function capitalGainsTax(taxableCents: number, churchTaxBp: number): number {
	if (taxableCents <= 0) return 0;
	const kapESt = roundDiv(BigInt(taxableCents) * 10_000n, 40_000 + churchTaxBp);
	const soli = roundDiv(kapESt * 55, 1000);
	const church = roundDiv(kapESt * churchTaxBp, 10_000);
	return kapESt + soli + church;
}

/** Steuer auf den Jahresertrag nach Teilfreistellung und Freistellungsauftrag. */
export function yearlyTax(gainCents: number, settings: TaxSettings): number {
	if (gainCents <= 0) return 0;
	const liable = gainCents - roundDiv(gainCents * settings.partialExemptionBp, 10_000);
	return capitalGainsTax(liable - settings.allowanceCents, settings.churchTaxBp);
}

/**
 * Weitere Einzahlungen je Monat (`YYYY-MM` → Cent) außerhalb der Rate, z. B. die Zulage der
 * Altersvorsorge oder eine Einmalzahlung ins Depot. Sie gehen wie die Rate am Monatsanfang
 * ein und werden mitverzinst.
 */
export type ExtraInflows = ReadonlyMap<string, number>;

const NO_EXTRAS: ExtraInflows = new Map();

/** Zwei Listen weiterer Einzahlungen zusammenzählen (Monat für Monat). */
export function addInflows(a: ExtraInflows = NO_EXTRAS, b: ExtraInflows = NO_EXTRAS): ExtraInflows {
	const out = new Map(a);
	for (const [month, cents] of b) out.set(month, (out.get(month) ?? 0) + cents);
	return out;
}

export const RHYTHMS = ['monthly', 'quarterly', 'halfyearly', 'yearly'] as const;
export type Rhythm = (typeof RHYTHMS)[number];

export const RHYTHM_LABELS: Record<Rhythm | 'custom', string> = {
	monthly: 'monatlich',
	quarterly: 'vierteljährlich',
	halfyearly: 'halbjährlich',
	yearly: 'jährlich',
	custom: 'in einzelnen Monaten'
};

const STEP: Record<Rhythm, number> = { monthly: 1, quarterly: 3, halfyearly: 6, yearly: 12 };

const monthIndex = (month: string) => Number(month.slice(5, 7)) - 1;

/** Maske der Ratenmonate: Rhythmus ab dem Monat des Abschnitts (vierteljährlich ab Februar …). */
export function rhythmMask(rhythm: Rhythm, fromMonth: string): number {
	if (rhythm === 'monthly') return ALL_MONTHS;
	let mask = 0;
	for (let i = monthIndex(fromMonth); i < monthIndex(fromMonth) + 12; i += STEP[rhythm]) {
		mask |= 1 << (i % 12);
	}
	return mask;
}

/** Rhythmus einer Maske im Abschnitt ab `fromMonth`; sonst „custom“. */
export function rhythmOf(mask: number, fromMonth: string): Rhythm | 'custom' {
	return RHYTHMS.find((r) => rhythmMask(r, fromMonth) === mask) ?? 'custom';
}

/** Ratenmonate als Text: „Februar, Mai, August, November“; alle = „jeden Monat“. */
export function maskLabel(mask: number): string {
	if (mask === ALL_MONTHS) return 'jeden Monat';
	return monthsOfMask(mask)
		.map((m) => MONTH_NAMES[m - 1])
		.join(', ');
}

/** Abschnitte nach Beginn sortiert. */
export function sortSections<T extends { fromMonth: string }>(sections: T[]): T[] {
	return [...sections].sort((a, b) => a.fromMonth.localeCompare(b.fromMonth));
}

/** Abschnitt, der im Monat gilt (der letzte mit Beginn ≤ Monat), sonst null. */
export function sectionAt<T extends { fromMonth: string }>(sections: T[], month: string): T | null {
	let found: T | null = null;
	for (const s of sortSections(sections)) if (s.fromMonth <= month) found = s;
	return found;
}

/**
 * Soll je Monat vom Beginn des ersten Abschnitts bis `to` (einschließlich). Ein neuer
 * Abschnitt setzt am Soll des Vormonats an (kein Sprung, T-129), außer er hat einen eigenen
 * Startstand. Leer ohne Abschnitte oder wenn `to` vor dem ersten Abschnitt liegt.
 */
/**
 * Obergrenze des Solls (±10 Mrd. €): Bei extremen Eingaben (hohe Rendite über Jahrzehnte)
 * bleiben alle Beträge – auch Abweichung × 1000 – sichere Ganzzahlen (Review S-K5).
 */
export const SOLL_LIMIT_CENTS = 1_000_000_000_000;

const clampSoll = (cents: number) => Math.max(-SOLL_LIMIT_CENTS, Math.min(SOLL_LIMIT_CENTS, cents));

export function targetCurve(
	sections: SavingsSection[],
	to: string,
	extras: ExtraInflows = NO_EXTRAS,
	tax: TaxSettings | null = null
): TargetPoint[] {
	const sorted = sortSections(sections);
	if (!sorted.length || to < sorted[0].fromMonth) return [];
	return runCurve(sorted, monthRange(sorted[0].fromMonth, to), 0, true, extras, tax, null);
}

/**
 * Fortschreibung vom eingetragenen Stand (Ist) aus: ab dem Monat nach `from.month` mit den
 * Raten und Zulagen des Sparplans bis `to`, verzinst mit der Rendite der Abschnitte oder –
 * mit `returnMilliPct` – mit einer festen Rendite (z. B. der bisherigen). Startstände späterer
 * Abschnitte zählen nicht (der Stand ist bekannt). Mit `from.date` vor dem Monatsletzten wird der
 * Stand erst für die restlichen Tage seines Monats verzinst; die Rate dieses Monats ist nach der
 * Konvention schon enthalten. Leer ohne Sparplan oder ohne Monate.
 */
export function projectCurve(
	sections: SavingsSection[],
	from: { month: string; cents: number; date?: string },
	to: string,
	extras: ExtraInflows = NO_EXTRAS,
	tax: TaxSettings | null = null,
	returnMilliPct: number | null = null
): TargetPoint[] {
	const sorted = sortSections(sections);
	const first = addMonths(from.month, 1);
	if (!sorted.length || to < first) return [];
	const [day, days] = monthShare(from.date ?? monthEnd(from.month));
	const yearly = returnMilliPct ?? sectionAt(sorted, from.month)?.returnMilliPct ?? 0;
	const start = clampSoll(from.cents);
	const rest = roundDiv(
		BigInt(start) * BigInt(yearly) * BigInt(days - day),
		1_200_000n * BigInt(days)
	);
	return runCurve(sorted, monthRange(first, to), start + rest, false, extras, tax, returnMilliPct);
}

/** Gemeinsame Monatsrechnung von Soll und Fortschreibung (Konvention T-2, Steuer im Dezember). */
function runCurve(
	sorted: SavingsSection[],
	months: string[],
	start: number,
	useStarts: boolean,
	extras: ExtraInflows,
	tax: TaxSettings | null,
	returnOverride: number | null
): TargetPoint[] {
	const out: TargetPoint[] = [];
	let prev = clampSoll(start);
	let i = -1;
	/** Ertrag des laufenden Kalenderjahres (für die Steuer im Dezember). */
	let yearGain = 0;
	for (const month of months) {
		while (i + 1 < sorted.length && sorted[i + 1].fromMonth <= month) {
			i++;
			if (useStarts && sorted[i].fromMonth === month && sorted[i].startCents !== null) {
				prev = clampSoll(sorted[i].startCents!);
			}
		}
		const s = i >= 0 ? sorted[i] : null;
		const rate = s && maskHas(s.rateMonths, monthIndex(month)) ? s.rateCents : 0;
		const extra = extras.get(month) ?? 0;
		const base = clampSoll(prev + rate + extra);
		const yearly = returnOverride ?? s?.returnMilliPct ?? 0;
		const interest = roundDiv(BigInt(base) * BigInt(yearly), 1_200_000n);
		prev = clampSoll(base + interest);
		yearGain += interest;
		let paid = 0;
		if (month.endsWith('-12')) {
			paid = tax ? yearlyTax(yearGain, tax) : 0;
			prev = clampSoll(prev - paid);
			yearGain = 0;
		}
		out.push({ month, cents: prev, rate, interest, extra, tax: paid });
	}
	return out;
}

/** Grenze der bisherigen Rendite (± 50 % p. a.); darüber ist die Rechnung nicht sinnvoll. */
export const HISTORIC_RETURN_LIMIT = 50_000;

/**
 * Bisherige Rendite p. a. (Tausendstel Prozent) vom ersten bis zum letzten Stand, nach
 * derselben Konvention wie das Soll (Einzahlung am Monatsanfang, Monatszins = Rendite ÷ 12):
 * die Rendite, mit der der erste Stand samt Einzahlungen genau den letzten ergibt
 * (geldgewichtet). Einzahlung eines Monats: „davon eingezahlt“, sonst Rate und Zulage laut
 * Sparplan. Im Monat des ersten und des letzten Stands zählen nur die Tage danach bzw. bis
 * dahin (`date`, sonst Monatsletzter). Auf 0,1 % gerundet. Null bei weniger als drei Monaten Abstand oder ohne Lösung
 * innerhalb ± 50 %.
 */
export function historicReturn(
	balances: {
		month: string;
		date?: string;
		balanceCents: number;
		contributionCents: number | null;
	}[],
	sections: SavingsSection[],
	extras: ExtraInflows = NO_EXTRAS
): number | null {
	const sorted = [...balances].sort((a, b) => a.month.localeCompare(b.month));
	const first = sorted[0];
	const last = sorted.at(-1);
	if (!first || !last) return null;
	const firstDate = first.date ?? monthEnd(first.month);
	const lastDate = last.date ?? monthEnd(last.month);
	const earliest = dayInMonth(addMonths(first.month, 3), Number(firstDate.slice(8, 10)));
	if (lastDate < earliest) return null;
	const [firstDay, firstDays] = monthShare(firstDate);
	const [lastDay, lastDays] = monthShare(lastDate);
	const byMonth = new Map(sorted.map((b) => [b.month, b]));
	const months = monthRange(addMonths(first.month, 1), last.month);
	const planned = plannedRates(sections, months).perMonth;
	const flows = months.map(
		(m, k) => byMonth.get(m)?.contributionCents ?? planned[k] + (extras.get(m) ?? 0)
	);
	const end = (yearly: number) => {
		const monthly = yearly / 12;
		let v = first.balanceCents * (1 + (monthly * (firstDays - firstDay)) / firstDays);
		flows.forEach((f, k) => {
			const share = k === flows.length - 1 ? lastDay / lastDays : 1;
			v = (v + f) * (1 + monthly * share);
		});
		return v;
	};
	const target = last.balanceCents;
	let lo = -HISTORIC_RETURN_LIMIT / 100_000;
	let hi = HISTORIC_RETURN_LIMIT / 100_000;
	const sign = (r: number) => Math.sign(end(r) - target);
	if (sign(lo) === sign(hi) && sign(lo) !== 0) return null;
	for (let k = 0; k < 60; k++) {
		const mid = (lo + hi) / 2;
		if (sign(mid) === sign(lo)) lo = mid;
		else hi = mid;
	}
	// Auf 0,1 % gerundet: eine Schätzung, keine Genauigkeit auf drei Stellen.
	const milli = Math.round(((lo + hi) / 2) * 1000) * 100;
	return milli === 0 ? 0 : milli;
}

/**
 * Raten laut Sparplan je Monat (ohne Startstand und Zins), z. B. als Eigenbeitrag der
 * Altersvorsorge; 0 vor dem ersten Abschnitt.
 */
export function plannedRates(
	sections: SavingsSection[],
	months: string[]
): { totalCents: number; perMonth: number[] } {
	const perMonth = months.map((month) => {
		const s = sectionAt(sections, month);
		return s && maskHas(s.rateMonths, monthIndex(month)) ? s.rateCents : 0;
	});
	return { totalCents: perMonth.reduce((sum, c) => sum + c, 0), perMonth };
}

/** Soll im Monat, sonst null (vor dem Sparplan). */
export function targetAt(curve: TargetPoint[], month: string): number | null {
	return curve.find((p) => p.month === month)?.cents ?? null;
}

/**
 * Soll am Ende eines Tages (Stichtag eines Stands, Issue #224): Rate und weitere Einzahlungen
 * des Monats sind seit dem Monatsanfang drin, der Zins zählt nach Tagen anteilig, die Steuer im
 * Dezember erst am Monatsletzten – dort ist es genau {@link targetAt}. Null vor dem Sparplan.
 */
export function targetOn(curve: TargetPoint[], date: string): number | null {
	const p = curve.find((x) => x.month === date.slice(0, 7));
	if (!p) return null;
	const [day, days] = monthShare(date);
	if (day >= days) return p.cents;
	return p.cents + p.tax - p.interest + roundDiv(p.interest * day, days);
}

export interface Deviation {
	/** Ist − Soll in Cent. */
	cents: number;
	/** Abweichung in Zehntelprozent des Solls (−32 = −3,2 %); null bei Soll 0. */
	tenthsPct: number | null;
}

/** Abweichung Ist gegen Soll; null, wenn einer der Werte fehlt (keine Abweichung bei Lücke, T-270). */
export function deviation(ist: number | null, soll: number | null): Deviation | null {
	if (ist === null || soll === null) return null;
	const cents = ist - soll;
	return { cents, tenthsPct: soll === 0 ? null : roundDiv(cents * 1000, Math.abs(soll)) };
}

/** −32 → „−3,2 %“, 15 → „+1,5 %“. */
export function formatTenthsPct(tenths: number): string {
	const abs = Math.abs(tenths);
	const sign = tenths < 0 ? '−' : tenths > 0 ? '+' : '';
	return `${sign}${Math.floor(abs / 10)},${abs % 10} %`;
}

/**
 * Abweichung als Text, Bedeutung nicht nur über Farbe (T-240): „738,65 € unter Soll
 * (−3,2 %)“, „120,00 € über Soll (+0,6 %)“, „genau im Soll“.
 */
export function deviationText(d: Deviation): string {
	if (d.cents === 0) return 'genau im Soll';
	const pct = d.tenthsPct === null ? '' : ` (${formatTenthsPct(d.tenthsPct)})`;
	return `${formatEuro(Math.abs(d.cents))} ${d.cents < 0 ? 'unter' : 'über'} Soll${pct}`;
}

/** Rendite in Tausendstel Prozent als Text: 5000 → „5 %“, 2750 → „2,75 %“. */
export function formatMilliPct(milli: number): string {
	const abs = Math.abs(milli);
	const frac = String(abs % 1000)
		.padStart(3, '0')
		.replace(/0+$/, '');
	const sign = milli < 0 ? '−' : '';
	return `${sign}${Math.floor(abs / 1000)}${frac ? `,${frac}` : ''} %`;
}

/** Angenommene Rendite der Abschnitte als Text: „5 %“ oder „5 %, ab 07/2027 6 %“. */
export function formatReturns(sections: { fromMonth: string; returnMilliPct: number }[]): string {
	const parts: string[] = [];
	let last: number | null = null;
	for (const x of sortSections(sections)) {
		if (x.returnMilliPct === last) continue;
		const pct = formatMilliPct(x.returnMilliPct);
		parts.push(last === null ? pct : `ab ${monthShort(x.fromMonth)} ${pct}`);
		last = x.returnMilliPct;
	}
	return parts.join(', ');
}

export interface BalanceEntry {
	month: string;
	/** Stichtag im Monat; ohne Angabe der Monatsletzte. */
	date?: string;
	balanceCents: number;
	contributionCents: number | null;
	comment: string;
}

export interface HistoryRow<T extends BalanceEntry = BalanceEntry> {
	month: string;
	/** Eingetragener Stand; null = Lücke (kein Stand, nicht 0). */
	entry: T | null;
	/** Veränderung zum Stand des Vormonats; null, wenn einer der beiden Monate fehlt. */
	change: number | null;
	/** Veränderung ohne Einzahlung (Wertänderung, E-11); null ohne „davon eingezahlt“. */
	valueChange: number | null;
	/** Soll am Stichtag des Stands, in einer Lücke am Monatsletzten. */
	soll: number | null;
	deviation: Deviation | null;
}

/**
 * Monatsliste eines Kontos von `from` bis `to`: jeder Monat eine Zeile, fehlende Monate als
 * Lücke. Ohne Stände und ohne Sparplan leer.
 */
export function history<T extends BalanceEntry>(
	balances: T[],
	curve: TargetPoint[],
	from: string,
	to: string
): HistoryRow<T>[] {
	if (to < from) return [];
	const byMonth = new Map(balances.map((b) => [b.month, b]));
	return monthRange(from, to).map((month) => {
		const entry = byMonth.get(month) ?? null;
		const prev = byMonth.get(addMonths(month, -1));
		const change = entry && prev ? entry.balanceCents - prev.balanceCents : null;
		const s = targetOn(curve, entry?.date ?? monthEnd(month));
		return {
			month,
			entry,
			change,
			valueChange:
				change !== null && entry?.contributionCents != null
					? change - entry.contributionCents
					: null,
			soll: s,
			deviation: deviation(entry?.balanceCents ?? null, s)
		};
	});
}

/** Zeitraum für Verlauf und Liste: erster Stand bzw. Sparplanbeginn bis letzter Stand bzw. `until`. */
export function historyRange(
	balances: { month: string }[],
	sections: { fromMonth: string }[],
	until: string
): { from: string; to: string } | null {
	const months = balances.map((b) => b.month).sort();
	const starts = sections.map((s) => s.fromMonth).sort();
	const from = [months[0], starts[0]].filter(Boolean).sort()[0];
	if (!from) return null;
	const last = months.at(-1);
	// Mit Sparplan bis `until` (z. B. Vormonat), damit eine fehlende letzte Zahl als Lücke steht.
	const to = [last, starts.length ? until : undefined].filter(Boolean).sort().at(-1)!;
	return { from, to: to < from ? from : to };
}

/** Ohne Zielmonat rechnet die Prognose so weit voraus (Review F-K6). */
export const FORECAST_YEARS = 50;

/** Ohne Zielmonat zeigt das Diagramm die Prognose so weit voraus. */
export const CHART_FORECAST_YEARS = 10;

export interface TargetStatus {
	/** Zielbetrag; null = nur Zielmonat (dann zählt das Soll im Zielmonat). */
	targetCents: number | null;
	targetMonth: string | null;
	/**
	 * Erster Monat, in dem das Soll den Zielbetrag erreicht: mit Zielmonat bis dahin (bzw. bis
	 * `horizon`), ohne Zielmonat als Prognose bis 50 Jahre nach `horizon`; sonst null (auch
	 * ohne Zielbetrag).
	 */
	reachedIn: string | null;
	/** Soll im Zielmonat (null ohne Zielmonat). */
	sollAtTarget: number | null;
}

/** Abschnitt, der zuletzt ein Ziel (Betrag oder Monat) hat. */
function lastTarget(sections: SavingsSection[]): SavingsSection | null {
	return (
		sortSections(sections)
			.filter((s) => s.targetCents !== null || s.targetMonth !== null)
			.at(-1) ?? null
	);
}

/** Ziel des Abschnitts, der zuletzt eins hat (US-11), gegen die Soll-Kurve. */
export function targetStatus(
	sections: SavingsSection[],
	horizon: string,
	extras: ExtraInflows = NO_EXTRAS,
	tax: TaxSettings | null = null
): TargetStatus | null {
	const last = lastTarget(sections);
	if (!last) return null;
	const until = last.targetMonth
		? last.targetMonth > horizon
			? last.targetMonth
			: horizon
		: addMonths(horizon, FORECAST_YEARS * 12);
	const curve = targetCurve(sections, until, extras, tax);
	const goal = last.targetCents;
	const reached = goal === null ? null : (curve.find((p) => p.cents >= goal)?.month ?? null);
	return {
		targetCents: goal,
		targetMonth: last.targetMonth,
		reachedIn: reached,
		sollAtTarget: last.targetMonth ? targetAt(curve, last.targetMonth) : null
	};
}

/**
 * Letzter Monat der Prognose im Diagramm (nach `lastMonth`, dem Ende des Verlaufs): der
 * Zielmonat, sonst der Monat, in dem das Soll den Zielbetrag erreicht (mindestens ein Jahr
 * nach `lastMonth`); ohne Ziel oder mit einem schon vergangenen {@link CHART_FORECAST_YEARS}
 * Jahre voraus.
 * Null ohne Sparplan.
 */
export function forecastEnd(
	sections: SavingsSection[],
	lastMonth: string,
	target: TargetStatus | null
): string | null {
	if (!sections.length) return null;
	const goal = target?.targetMonth ?? target?.reachedIn ?? null;
	// Liegt das Ziel schon hinter dem Verlauf, zählt es für die Prognose nicht.
	if (!goal || goal <= lastMonth) return addMonths(lastMonth, CHART_FORECAST_YEARS * 12);
	const minimum = addMonths(lastMonth, 12);
	return goal > minimum ? goal : minimum;
}

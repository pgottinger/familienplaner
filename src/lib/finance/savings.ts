/**
 * Sparkonten (Issue #114, Stufe 2, US-10/US-11): Soll-Kurve eines Sparplans, Monatsverlauf
 * mit Lücken und Abweichung Soll/Ist. Rein und deterministisch, nur ganze Cent.
 *
 * Konvention (T-2): Die Rate geht am **Monatsanfang** ein, danach verzinst sich der Stand
 * einen Monat mit **Jahresrendite ÷ 12**; der Zins wird je Monat kaufmännisch auf Cent
 * gerundet und mit dem gerundeten Wert weitergerechnet. Das Soll eines Monats ist der Stand
 * am Monatsletzten (Stichtag wie bei den Ständen).
 */
import { formatEuro, roundDiv } from './money.ts';
import { addMonths, ALL_MONTHS, maskHas, monthRange, MONTH_NAMES, monthsOfMask } from './months.ts';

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

export function targetCurve(sections: SavingsSection[], to: string): TargetPoint[] {
	const sorted = sortSections(sections);
	if (!sorted.length || to < sorted[0].fromMonth) return [];
	const out: TargetPoint[] = [];
	let prev = 0;
	let i = -1;
	for (const month of monthRange(sorted[0].fromMonth, to)) {
		while (i + 1 < sorted.length && sorted[i + 1].fromMonth <= month) {
			i++;
			if (sorted[i].fromMonth === month && sorted[i].startCents !== null) {
				prev = clampSoll(sorted[i].startCents!);
			}
		}
		const s = sorted[i];
		const rate = maskHas(s.rateMonths, monthIndex(month)) ? s.rateCents : 0;
		const base = clampSoll(prev + rate);
		const interest = roundDiv(BigInt(base) * BigInt(s.returnMilliPct), 1_200_000n);
		prev = clampSoll(base + interest);
		out.push({ month, cents: prev, rate, interest });
	}
	return out;
}

/** Soll im Monat, sonst null (vor dem Sparplan). */
export function targetAt(curve: TargetPoint[], month: string): number | null {
	return curve.find((p) => p.month === month)?.cents ?? null;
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

export interface BalanceEntry {
	month: string;
	balanceCents: number;
	contributionCents: number | null;
	comment: string;
}

export interface HistoryRow<T extends BalanceEntry = BalanceEntry> {
	month: string;
	/** Eingetragener Stand; null = Lücke (kein Stand, nicht 0). */
	entry: T | null;
	/** Veränderung zum Vormonat; null, wenn einer der beiden Monate fehlt. */
	change: number | null;
	/** Veränderung ohne Einzahlung (Wertänderung, E-11); null ohne „davon eingezahlt“. */
	valueChange: number | null;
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
	const soll = new Map(curve.map((p) => [p.month, p.cents]));
	return monthRange(from, to).map((month) => {
		const entry = byMonth.get(month) ?? null;
		const prev = byMonth.get(addMonths(month, -1));
		const change = entry && prev ? entry.balanceCents - prev.balanceCents : null;
		const s = soll.get(month) ?? null;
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

export interface TargetStatus {
	targetCents: number;
	targetMonth: string | null;
	/**
	 * Erster Monat, in dem das Soll das Ziel erreicht: mit Zielmonat bis dahin (bzw. bis
	 * `horizon`), ohne Zielmonat als Prognose bis 50 Jahre nach `horizon`; sonst null.
	 */
	reachedIn: string | null;
	/** Soll im Zielmonat (null ohne Zielmonat). */
	sollAtTarget: number | null;
}

/** Ziel des Abschnitts, der zuletzt eins hat (US-11), gegen die Soll-Kurve. */
export function targetStatus(sections: SavingsSection[], horizon: string): TargetStatus | null {
	const withTarget = sortSections(sections).filter((s) => s.targetCents !== null);
	const last = withTarget.at(-1);
	if (!last) return null;
	const until = last.targetMonth
		? last.targetMonth > horizon
			? last.targetMonth
			: horizon
		: addMonths(horizon, FORECAST_YEARS * 12);
	const curve = targetCurve(sections, until);
	const reached = curve.find((p) => p.cents >= last.targetCents!)?.month ?? null;
	return {
		targetCents: last.targetCents!,
		targetMonth: last.targetMonth,
		reachedIn: reached,
		sollAtTarget: last.targetMonth ? targetAt(curve, last.targetMonth) : null
	};
}

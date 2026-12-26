/**
 * Rentenrechnung (Issue #153): Rentenbeginn, Bedarf, Einnahmen, Vermögen mit steigender
 * Entnahme und Saldo je Zeitabschnitt. Abzüge rechnet `deductions.ts`. Rein und deterministisch.
 *
 * Alle Ergebnisse sind ganze Cent im Monat **in heutiger Kaufkraft** (Monat `now`). Anders als
 * bei Sparplan und Kredit wird dazwischen mit Gleitkommazahlen gerechnet: Es ist eine
 * Schätzung über Jahrzehnte, keine Buchführung.
 *
 * Konventionen:
 * - Jährliche Sätze wirken gleichmäßig je Monat (`(1 + p) ^ (Monate / 12)`).
 * - Das Vermögen wird angespart, bis die letzte Person in Rente geht. Ab dann wird jeden
 *   Monat am Monatsanfang derselbe Betrag in heutiger Kaufkraft entnommen (nominal steigt er
 *   also mit der Inflation), der Rest verzinst sich mit der Rendite in der Rente.
 * - Verzehr: Das Vermögen ist aufgebraucht, wenn die jüngste Person das Zielalter erreicht.
 *   Kein Verzehr: Entnommen wird nur der Ertrag über der Inflation. Beides ist für
 *   Altersvorsorgekonten getrennt von Depots und Sparkonten einstellbar.
 */
import {
	deductions,
	deductionSum,
	NO_DEDUCTION,
	type Deduction,
	type TaxKind
} from './deductions.ts';
import { formatEuro } from './money.ts';
import { addMonths } from './months.ts';
import type { RetirementRules } from './retirement-rules.ts';

export const HOUSINGS = ['owned', 'loan', 'rent'] as const;
export type Housing = (typeof HOUSINGS)[number];
export const INSURANCES = ['statutory', 'voluntary', 'private'] as const;
export type Insurance = (typeof INSURANCES)[number];
export const INSURANCE_LABELS: Record<Insurance, string> = {
	statutory: 'pflichtversichert (KVdR)',
	voluntary: 'freiwillig gesetzlich',
	private: 'privat'
};
export const INCOME_KINDS = ['statutory', 'company', 'private', 'other'] as const;
export type IncomeKind = (typeof INCOME_KINDS)[number];
export const INCOME_KIND_LABELS: Record<IncomeKind, string> = {
	statutory: 'Gesetzliche Rente',
	company: 'Betriebsrente',
	private: 'Private Rente',
	other: 'Sonstige Einnahme'
};
export const ITEM_MODES = ['auto', 'keep', 'amount', 'drop'] as const;
export type ItemMode = (typeof ITEM_MODES)[number];

/** Gespeicherten Wert auf eine feste Auswahl zurückführen. */
export function oneOf<T extends string>(options: readonly T[], value: string, fallback: T): T {
	return (options as readonly string[]).includes(value) ? (value as T) : fallback;
}

// ---------------------------------------------------------------------------
// Szenarien (Stufe 2)

export const SCENARIOS = ['cautious', 'middle', 'optimistic'] as const;
export type Scenario = (typeof SCENARIOS)[number];
/** Szenarien neben dem mittleren, das die Grundeinstellung ist. */
export type OuterScenario = Exclude<Scenario, 'middle'>;
export const SCENARIO_LABELS: Record<Scenario, string> = {
	cautious: 'vorsichtig',
	middle: 'mittel',
	optimistic: 'optimistisch'
};

/** Annahmen im Jahr in Tausendstel Prozent. */
export interface Assumptions {
	inflationMilliPct: number;
	pensionGrowthMilliPct: number;
	returnBeforeMilliPct: number;
	returnAfterMilliPct: number;
}

/** Höchster Satz im Jahr, den die Einstellungen annehmen (15 %). */
export const MAX_RATE_MILLI_PCT = 15_000;

/** Vorschlag für „vorsichtig“ und „optimistisch“, ausgehend vom mittleren Szenario. */
export function suggestScenarios(m: Assumptions): Record<OuterScenario, Assumptions> {
	const shift = (
		inflation: number,
		pension: number,
		before: number,
		after: number
	): Assumptions => {
		const to = (v: number) => Math.max(0, Math.min(MAX_RATE_MILLI_PCT, v));
		return {
			inflationMilliPct: to(m.inflationMilliPct + inflation),
			pensionGrowthMilliPct: to(m.pensionGrowthMilliPct + pension),
			returnBeforeMilliPct: to(m.returnBeforeMilliPct + before),
			returnAfterMilliPct: to(m.returnAfterMilliPct + after)
		};
	};
	return { cautious: shift(500, 0, -2000, -1000), optimistic: shift(0, 500, 1500, 1000) };
}

// ---------------------------------------------------------------------------
// Zeit und Kaufkraft

/** Monate von `from` bis `to` (negativ, wenn `to` früher liegt). */
export function monthsBetween(from: string, to: string): number {
	const n = (m: string) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7));
	return n(to) - n(from);
}

/** Wachstum über `months` Monate bei `milliPct` im Jahr. */
export function growth(milliPct: number, months: number): number {
	return (1 + milliPct / 100_000) ** (months / 12);
}

/** Regelaltersgrenze in Monaten nach Geburtsjahr (§ 235 SGB VI); ab 1964 gelten die Regelwerte. */
export function standardAgeMonths(birthYear: number): number {
	if (birthYear < 1947) return 65 * 12;
	if (birthYear <= 1958) return 65 * 12 + (birthYear - 1946);
	if (birthYear < 1964) return 66 * 12 + (birthYear - 1958) * 2;
	return 67 * 12;
}

/**
 * Erster Monat nach Vollendung eines Alters: der Monat nach dem Geburtstag. Wer am Ersten
 * geboren ist, vollendet das Lebensjahr am Tag davor; dann zählt schon der Geburtsmonat.
 */
export function monthAtAge(birthDate: string, ageMonths: number): string {
	return addMonths(birthDate.slice(0, 7), ageMonths + (birthDate.slice(8, 10) === '01' ? 0 : 1));
}

/** „67“ bzw. „65 und 6 Monate“. */
export function ageLabel(ageMonths: number): string {
	const rest = ageMonths % 12;
	const years = Math.floor(ageMonths / 12);
	return rest ? `${years} und ${rest} ${rest === 1 ? 'Monat' : 'Monaten'}` : String(years);
}

// ---------------------------------------------------------------------------
// Gesetzliche Rente

export interface StatutoryInput {
	/** Rente bei weiteren Beiträgen bis zur Regelaltersgrenze. */
	amountCents: number;
	/** Bisher erreicht. */
	reachedCents: number;
	/** Monat der Renteninformation. */
	statedMonth: string;
	standardMonth: string;
	startMonth: string;
	/** Abschlag je Monat vor der Regelaltersgrenze als Anteil, z. B. 0,003. */
	cut: number;
	/** Zuschlag je Monat danach. */
	bonus: number;
	/** Letzter Beitrag im Monat davor, wenn die Arbeit vor der Rente endet; sonst `startMonth`. */
	stopMonth?: string;
}

export interface StatutoryResult {
	/** Brutto im Monat, Preisstand der Renteninformation. */
	cents: number;
	/** Abschlag (negativ) oder Zuschlag als Anteil, z. B. −0,072. */
	adjustment: number;
}

/** Abschlag (negativ) oder Zuschlag als Anteil bei Beginn vor oder nach der Regelaltersgrenze. */
export function startAdjustment(
	standardMonth: string,
	startMonth: string,
	rate: { cut: number; bonus: number }
): number {
	const shift = monthsBetween(standardMonth, startMonth);
	return shift < 0 ? shift * rate.cut : shift * rate.bonus;
}

/**
 * Rente zum gewünschten Beginn: Zwischen heute und der Regelaltersgrenze wachsen die
 * Anwartschaften gleichmäßig; danach gilt Abschlag oder Zuschlag für immer.
 */
export function statutoryPension(p: StatutoryInput): StatutoryResult {
	const span = monthsBetween(p.statedMonth, p.standardMonth);
	const worked = Math.max(0, monthsBetween(p.statedMonth, p.stopMonth ?? p.startMonth));
	const earned =
		span > 0 ? p.reachedCents + ((p.amountCents - p.reachedCents) * worked) / span : p.amountCents;
	const adjustment = startAdjustment(p.standardMonth, p.startMonth, p);
	return { cents: Math.round(Math.max(0, earned * (1 + adjustment))), adjustment };
}

// ---------------------------------------------------------------------------
// Bedarf aus dem Plan

/** Schlüssel der Zuordnung: Name ohne Groß-/Kleinschreibung und überzählige Leerzeichen. */
export function itemKey(name: string): string {
	return name.trim().replace(/\s+/g, ' ').toLocaleLowerCase('de-DE');
}

export interface PlanCost {
	name: string;
	/** Umbuchungen sind keine Kosten. */
	transfer: boolean;
	category: string;
	saving: boolean;
	/** Monatsanteil in Cent. */
	cents: number;
	validTo: string | null;
	/** Letzter Monat mit Rate des verknüpften Kredits; `undefined` = kein Kredit, null = offen. */
	loanEnd?: string | null;
}

export interface Suggestion {
	keep: boolean;
	reason: string;
	/** Letzter Monat, in dem der Posten zählt; null = dauerhaft. */
	until: string | null;
}

const short = (m: string) => `${m.slice(5, 7)}/${m.slice(0, 4)}`;

/** Vorschlag für einen Posten, wenn die Rente (der letzten Person) in `start` beginnt. */
export function suggestItem(c: PlanCost, start: string, housing: Housing): Suggestion {
	const drop = (reason: string): Suggestion => ({ keep: false, reason, until: null });
	if (c.saving) return drop('Sparen endet mit der Rente');
	if (c.transfer) return drop('Umbuchung zwischen euren Konten');
	if (c.loanEnd !== undefined) {
		if (c.loanEnd !== null && c.loanEnd < start) return drop(`Kredit endet ${short(c.loanEnd)}`);
		if (housing !== 'loan') {
			return drop(housing === 'rent' ? 'ihr wohnt dann zur Miete' : 'laut Einstellungen abbezahlt');
		}
		return {
			keep: true,
			reason: c.loanEnd ? `Kredit läuft bis ${short(c.loanEnd)}` : 'Kredit läuft weiter',
			until: c.loanEnd
		};
	}
	if (c.validTo && c.validTo < start) return drop(`endet ${short(c.validTo)}`);
	if (/^kind(er)?\b/i.test(c.category)) return drop('Kinder sind dann erwachsen');
	if (/berufsunf/i.test(c.name)) return drop('nur im Berufsleben');
	if (/risikoleben/i.test(c.name)) return drop('nur bis zur Rente');
	return { keep: true, reason: c.validTo ? `bis ${short(c.validTo)}` : '', until: c.validTo };
}

export interface NeedLine {
	key: string;
	name: string;
	category: string;
	todayCents: number;
	/** Betrag in der Rente; 0, wenn der Posten entfällt oder nicht zugeordnet ist. */
	cents: number;
	mode: ItemMode | null;
	state: 'keep' | 'drop' | 'open';
	reason: string;
	until: string | null;
	suggestion: Suggestion;
}

/**
 * Posten des Plans mit Zuordnung. Gleichnamige Posten werden zusammengefasst. Umbuchungen und
 * Sparraten ohne Zuordnung folgen dem Vorschlag, alle anderen sind dann „offen“.
 */
export function needLines(
	costs: PlanCost[],
	rules: ReadonlyMap<string, { mode: ItemMode; amountCents: number | null }>,
	start: string,
	housing: Housing
): NeedLine[] {
	const groups = new Map<string, PlanCost>();
	for (const c of costs) {
		const key = itemKey(c.name);
		const old = groups.get(key);
		groups.set(key, old ? { ...old, cents: old.cents + c.cents } : c);
	}
	return [...groups].map(([key, c]) => {
		const suggestion = suggestItem(c, start, housing);
		const rule = rules.get(key) ?? (c.transfer || c.saving ? AUTO : null);
		const base = {
			key,
			name: c.name,
			category: c.category,
			todayCents: c.cents,
			suggestion,
			mode: rules.get(key)?.mode ?? null
		};
		if (!rule) return { ...base, cents: 0, state: 'open', reason: suggestion.reason, until: null };
		if (rule.mode === 'drop') {
			return { ...base, cents: 0, state: 'drop', reason: 'von euch gestrichen', until: null };
		}
		if (rule.mode === 'amount') {
			return {
				...base,
				cents: rule.amountCents ?? 0,
				state: 'keep',
				reason: 'anderer Betrag',
				until: null
			};
		}
		if (rule.mode === 'keep') {
			return { ...base, cents: c.cents, state: 'keep', reason: '', until: null };
		}
		return suggestion.keep
			? {
					...base,
					cents: c.cents,
					state: 'keep',
					reason: suggestion.reason,
					until: suggestion.until
				}
			: { ...base, cents: 0, state: 'drop', reason: suggestion.reason, until: null };
	});
}

const AUTO = { mode: 'auto' as const, amountCents: null };

/** Bedarf, der mit einem eigenen Satz steigt (Miete, private Krankenversicherung). */
export interface NeedCost {
	cents: number;
	/** Steigerung im Jahr; null = wie die Inflation. */
	growthMilliPct: number | null;
	from: string | null;
	until: string | null;
}

/** Bedarf im Monat `month` in heutiger Kaufkraft. */
export function needAt(costs: NeedCost[], month: string, now: string, inflation: number): number {
	const t = monthsBetween(now, month);
	return Math.round(
		costs.reduce((sum, c) => {
			if ((c.from && month < c.from) || (c.until && month > c.until)) return sum;
			const g = c.growthMilliPct === null ? 1 : growth(c.growthMilliPct, t) / growth(inflation, t);
			return sum + c.cents * g;
		}, 0)
	);
}

// ---------------------------------------------------------------------------
// Vermögen und Entnahme

/** Nominalen Betrag eines Monats in heutige Kaufkraft umrechnen. */
export function toReal(cents: number, month: string, now: string, inflation: number): number {
	return cents / growth(inflation, monthsBetween(now, month));
}

/**
 * Gleichbleibende monatliche Entnahme in heutiger Kaufkraft am Monatsanfang: mit `months` bis
 * zum vollständigen Verzehr, ohne (null) nur der Ertrag über der Inflation (mindestens 0).
 */
export function withdrawal(
	capitalCents: number,
	returnMilliPct: number,
	inflation: number,
	months: number | null
): number {
	if (capitalCents <= 0 || (months !== null && months <= 0)) return 0;
	const q = growth(returnMilliPct, 1) / growth(inflation, 1);
	if (months === null) return Math.round(Math.max(0, capitalCents * (1 - 1 / q)));
	const annuity = Math.abs(q - 1) < 1e-9 ? 1 / months : (1 - 1 / q) / (1 - q ** -months);
	return Math.round(capitalCents * annuity);
}

/**
 * Rest eines Vermögens nach `elapsed` Monaten mit gleichbleibender Entnahme (heutige
 * Kaufkraft, Entnahme am Monatsanfang). Mit `months` ist es danach aufgebraucht.
 */
export function remainingCapital(
	capitalCents: number,
	drawCents: number,
	returnMilliPct: number,
	inflation: number,
	elapsed: number,
	months: number | null
): number {
	if (capitalCents <= 0 || (months !== null && elapsed >= months)) return 0;
	const q = growth(returnMilliPct, 1) / growth(inflation, 1);
	const f = q ** elapsed;
	const drawn = Math.abs(q - 1) < 1e-9 ? elapsed : (q * (f - 1)) / (q - 1);
	return Math.max(0, capitalCents * f - drawCents * drawn);
}

/**
 * Monate, für die der Vermögensverlauf gerechnet wird: heute, jeder Januar, der Beginn der
 * Entnahme (Spitze der Kurve) und das Ende. Dazwischen verbindet das Diagramm gerade.
 */
export function wealthMonths(now: string, drawFrom: string, end: string): string[] {
	const months = new Set([now, drawFrom, end]);
	for (let y = Number(now.slice(0, 4)) + 1; `${y}-01` < end; y++) months.add(`${y}-01`);
	return [...months].sort();
}

/**
 * Notgroschen auf Konten verteilen: zuerst das erste Konto, dann das nächste. Ergebnis ist der
 * zurückgelegte Teil je Konto.
 */
export function reserveShares(capitals: number[], reserveCents: number): number[] {
	let rest = reserveCents;
	return capitals.map((c) => {
		const share = Math.min(Math.max(0, c), rest);
		rest -= share;
		return share;
	});
}

// ---------------------------------------------------------------------------
// Früher aufhören, Rente erst später (Stufe 3)

export interface GapPot {
	/** Verfügbar bei Beginn der Entnahme, heutige Kaufkraft. */
	cents: number;
	returnMilliPct: number;
	/** Ab diesem Monat ist das Geld da; null = schon heute. */
	from: string | null;
}

/**
 * Fehlbeträge vor der Rente aus dem Vermögen zahlen, die Töpfe der Reihe nach. Was früher
 * entnommen wird, fehlt später samt Rendite. `rest` ist der Stand bei Beginn der Entnahme,
 * `uncoveredCents` der Teil der Fehlbeträge, für den das Vermögen nicht reicht.
 */
export function coverGap(
	pots: GapPot[],
	needs: { month: string; cents: number }[],
	drawFrom: string,
	inflation: number
): { rest: number[]; uncoveredCents: number } {
	const rest = pots.map((p) => Math.max(0, p.cents));
	let uncoveredCents = 0;
	for (const need of needs) {
		let open = need.cents;
		const t = monthsBetween(need.month, drawFrom);
		pots.forEach((p, k) => {
			if (open <= 0 || (p.from && p.from > need.month)) return;
			const factor = growth(p.returnMilliPct, t) / growth(inflation, t);
			const taken = Math.min(open, rest[k] / factor);
			rest[k] = Math.max(0, rest[k] - taken * factor);
			open -= taken;
		});
		uncoveredCents += open;
	}
	return { rest, uncoveredCents: Math.round(uncoveredCents) };
}

// ---------------------------------------------------------------------------
// Ergebnis

export interface RetirementPerson {
	id: string;
	name: string;
	birthDate: string;
	/** Erster Monat der Rente. */
	start: string;
	/** Netto im Monat bis zur Rente, null = unbekannt. */
	salaryCents: number | null;
	insurance: Insurance;
	/** Nur privat: Beitrag nach Zuschuss heute und Steigerung im Jahr. */
	premiumCents: number;
	premiumGrowthMilliPct: number;
}

export interface RetirementIncome {
	id: string;
	personId: string | null;
	label: string;
	/** Farbe und Gruppe im Diagramm. */
	group: IncomeKind | 'pension_account' | 'assets';
	from: string;
	/** Letzter Monat, wenn das Vermögen vorher aufgebraucht ist; sonst null. */
	until?: string | null;
	/** Brutto im ersten Monat in heutiger Kaufkraft. */
	grossCents: number;
	/** Steigerung im Jahr nach Beginn; null = wie die Inflation. */
	growthMilliPct: number | null;
	tax: TaxKind;
	/** Steuerpflichtiger Anteil bzw. Ertragsanteil in Tausendstel Prozent (cohort, yield). */
	taxShareMilliPct: number;
	/** capital: Anteil der Gewinne an der ersten Entnahme (0 bis 1) und Teilfreistellung. */
	gainShare: number;
	exemptionBp: number;
}

export interface RetirementInput {
	now: string;
	inflation: number;
	persons: RetirementPerson[];
	incomes: RetirementIncome[];
	costs: NeedCost[];
	/** Sparraten je Monat (nominal), die vor der Rente der letzten Person noch laufen. */
	savingAt: (month: string) => number;
	rules: RetirementRules;
	/** Gemeinsame Steuererklärung. */
	jointTax: boolean;
	/** Rendite in der Rente: Damit wächst der Gewinnanteil der Entnahmen. */
	returnAfterMilliPct: number;
}

export interface IncomeShare {
	id: string;
	label: string;
	group: RetirementIncome['group'];
	grossCents: number;
	netCents: number;
	deduction: Deduction;
	personId: string | null;
	from: string;
	tax: TaxKind;
	taxShareMilliPct: number;
}

export interface Phase {
	from: string;
	/** Letzter Monat, null = bis zum Schluss. */
	to: string | null;
	kind: 'transition' | 'retired';
	/** Wer in Rente ist und wer noch arbeitet (Namen). */
	retired: string[];
	working: string[];
	needCents: number;
	incomes: IncomeShare[];
	incomeCents: number;
	salaryCents: number;
	savingCents: number;
	/** null, wenn ein Gehalt fehlt. */
	saldoCents: number | null;
}

/** Wann die erste und die letzte Person in Rente geht. */
export function retirementSpan(persons: { start: string }[]): { first: string; last: string } {
	const starts = persons.map((p) => p.start).sort();
	return { first: starts[0], last: starts[starts.length - 1] };
}

/**
 * Einnahmen eines Monats mit Abzügen. Der steuerfreie Teil der gesetzlichen Rente bleibt in
 * Euro gleich; der Gewinnanteil einer Entnahme steigt, weil das Restvermögen weiter wächst.
 */
export function sharesAt(input: RetirementInput, month: string): IncomeShare[] {
	const active = input.incomes
		.filter((i) => i.from <= month && (!i.until || month <= i.until))
		.map((i) => {
			const t = monthsBetween(i.from, month);
			const prices = growth(input.inflation, t);
			const g = i.growthMilliPct === null ? 1 : growth(i.growthMilliPct, t) / prices;
			const freeCents = (i.grossCents * (100_000 - i.taxShareMilliPct)) / 100_000 / prices;
			const gainShare = 1 - (1 - i.gainShare) / growth(input.returnAfterMilliPct, t);
			return { ...i, grossCents: Math.round(i.grossCents * g), freeCents, gainShare };
		});
	const deducted = deductions(
		input.persons.map((p) => {
			const t = monthsBetween(input.now, month);
			const g = growth(p.premiumGrowthMilliPct, t) / growth(input.inflation, t);
			const retired = p.start <= month;
			return {
				id: p.id,
				insurance: p.insurance,
				retired,
				premiumCents: retired && p.insurance === 'private' ? Math.max(0, p.premiumCents * g) : 0,
				salaryCents: retired ? null : (p.salaryCents ?? 0)
			};
		}),
		active.map((i) => ({
			...i,
			kind: i.group === 'statutory' || i.group === 'company' ? i.group : 'other',
			yieldMilliPct: i.taxShareMilliPct
		})),
		input.rules,
		input.jointTax && input.persons.length === 2
	);
	return active.map((i) => {
		const deduction = deducted.get(i.id) ?? NO_DEDUCTION;
		return {
			id: i.id,
			label: i.label,
			group: i.group,
			grossCents: i.grossCents,
			netCents: i.grossCents - deductionSum(deduction),
			deduction,
			personId: i.personId,
			from: i.from,
			tax: i.tax,
			taxShareMilliPct: i.taxShareMilliPct
		};
	});
}

/**
 * Zeitabschnitte ab der ersten Rente. Ein neuer Abschnitt beginnt, wenn jemand in Rente geht,
 * eine Einnahme dazukommt oder aufgebraucht ist oder ein Posten im Bedarf endet. Jeder zeigt die Werte seines
 * **ersten** Monats.
 */
export function phases(input: RetirementInput): Phase[] {
	const span = retirementSpan(input.persons);
	const last = span.last;
	// Wer schon in Rente ist: Die Rechnung beginnt heute, nicht in der Vergangenheit.
	const first = span.first < input.now ? input.now : span.first;
	const starts = new Set<string>([first]);
	const add = (m: string | null) => {
		if (m && m > first) starts.add(m);
	};
	input.persons.forEach((p) => add(p.start));
	input.incomes.forEach((i) => {
		add(i.from);
		add(i.until ? addMonths(i.until, 1) : null);
	});
	input.costs.forEach((c) => {
		add(c.from);
		add(c.until && addMonths(c.until, 1));
	});
	const months = [...starts].sort();
	return months.map((from, i): Phase => {
		const retired = input.persons.filter((p) => p.start <= from);
		const working = input.persons.filter((p) => p.start > from);
		const incomes = sharesAt(input, from);
		const incomeCents = incomes.reduce((s, x) => s + x.netCents, 0);
		const needCents = needAt(input.costs, from, input.now, input.inflation);
		const salaryCents = working.reduce((s, p) => s + (p.salaryCents ?? 0), 0);
		const savingCents =
			from < last ? Math.round(toReal(input.savingAt(from), from, input.now, input.inflation)) : 0;
		return {
			from,
			to: months[i + 1] ? addMonths(months[i + 1], -1) : null,
			kind: working.length ? 'transition' : 'retired',
			retired: retired.map((p) => p.name),
			working: working.map((p) => p.name),
			needCents,
			incomes,
			incomeCents,
			salaryCents,
			savingCents,
			saldoCents: working.some((p) => p.salaryCents === null)
				? null
				: incomeCents + salaryCents - needCents - savingCents
		};
	});
}

/** Der Abschnitt, den die Seite groß zeigt: der erste, in dem alle in Rente sind. */
export function mainPhase(list: Phase[]): Phase {
	return list.find((p) => p.kind === 'retired') ?? list[list.length - 1];
}

/** Beträge für die Anzeige „in Euro des Jahres“ bzw. heutiger Kaufkraft. */
export function inPrices(
	cents: number,
	month: string,
	now: string,
	inflation: number,
	nominal: boolean
): number {
	return nominal ? Math.round(cents * growth(inflation, monthsBetween(now, month))) : cents;
}

/** Saldo in Worten, auf 10 € gerundet (mehr Genauigkeit gibt die Rechnung nicht her). */
export function verdict(saldoCents: number): { tone: 'short' | 'ok'; roundedCents: number } {
	const rounded = Math.round(saldoCents / 1000) * 1000 || 0;
	return { tone: rounded < 0 ? 'short' : 'ok', roundedCents: rounded };
}

/** Saldo kurz: „fehlen 710 €“, „übrig 550 €“. */
export function saldoShort(s: { roundedCents: number }): string {
	const amount = formatEuro(Math.abs(s.roundedCents), { whole: true });
	if (!s.roundedCents) return 'geht genau auf';
	return `${s.roundedCents < 0 ? 'fehlen' : 'übrig'} ${amount}`;
}

// ---------------------------------------------------------------------------
// Was wäre, wenn …? (Stufe 2)

export interface WhatIf {
	/** Alle, die noch arbeiten, gehen mit diesem Alter in Rente; null = wie geplant. */
	ageYears: number | null;
	/** So viel wird ab nächstem Monat zusätzlich gespart (nominal, je Monat). */
	extraCents: number;
	/** Alter gilt nur für diese Person; null = für alle, die noch arbeiten. */
	personId: string | null;
	/** Schon mit diesem Alter aufhören zu arbeiten, die Rente beginnt später; null = gleichzeitig. */
	stopYears: number | null;
}

export const NO_WHAT_IF: WhatIf = {
	ageYears: null,
	extraCents: 0,
	personId: null,
	stopYears: null
};
/** Auswahl „Mehr sparen im Monat“ in Euro. */
export const EXTRA_SAVINGS = [50, 100, 200] as const;
/** Früher gibt es in der Regel keine gesetzliche Rente. */
const MIN_TRY_AGE = 63;

export interface AgeOptions {
	/** Geplantes Alter, wenn es für alle dasselbe volle Jahr ist; sonst null. */
	planned: number | null;
	ages: number[];
	/** Namen der Personen, die noch nicht in Rente sind. */
	names: string[];
}

/** Rentenalter zum Ausprobieren: drei Jahre vor bis ein Jahr nach dem geplanten Alter. */
export function ageOptions(
	persons: { name: string; birthDate: string; retireAgeMonths: number; start: string }[],
	now: string
): AgeOptions {
	const working = persons.filter((p) => p.start > now);
	const names = working.map((p) => p.name);
	if (!working.length) return { planned: null, ages: [], names };
	const months = working.map((p) => p.retireAgeMonths);
	const same = months.every((m) => m === months[0]) && months[0] % 12 === 0;
	const planned = same ? months[0] / 12 : null;
	const around = Math.round(Math.max(...months) / 12);
	const ages = [-3, -2, -1, 0, 1]
		.map((d) => around + d)
		.filter(
			(a) =>
				a === planned ||
				(a >= MIN_TRY_AGE && working.every((p) => monthAtAge(p.birthDate, a * 12) > now))
		);
	return { planned, ages, names };
}

/** `?alter=66&sparen=200` lesen; alles außerhalb der Auswahl zählt als „wie geplant“. */
export function parseWhatIf(params: URLSearchParams, options: AgeOptions): WhatIf {
	const age = Number(params.get('alter'));
	const extra = Number(params.get('sparen'));
	return {
		...NO_WHAT_IF,
		ageYears: options.ages.includes(age) && age !== options.planned ? age : null,
		extraCents:
			options.names.length && (EXTRA_SAVINGS as readonly number[]).includes(extra) ? extra * 100 : 0
	};
}

/** Gültiges Geburtsdatum `YYYY-MM-DD` von 1930 bis 2004 (Erwachsene). */
export function isBirthDate(value: string): boolean {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value < '1930-01-01' || value > '2004-12-31') {
		return false;
	}
	const d = new Date(`${value}T00:00:00Z`);
	return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

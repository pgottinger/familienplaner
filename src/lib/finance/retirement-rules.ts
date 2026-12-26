/**
 * Regelwerte für die Rente (Issue #153, Stufe 3): Altersgrenzen, Kassenbeiträge und Steuern je
 * Jahr. Mitgeliefert sind die Fassungen {@link BUILT_IN_RULES}; eigene Fassungen und Änderungen
 * liegen in der Datenbank. Beträge in Cent, Prozentwerte in Tausendstel Prozent.
 */
import { formatEuro } from './money.ts';
import { monthAtAge, standardAgeMonths } from './retirement.ts';

export const RULE_GROUPS = [
	{ key: 'pension', label: 'Gesetzliche Rente' },
	{ key: 'health', label: 'Kranken- und Pflegeversicherung' },
	{ key: 'tax', label: 'Steuern' }
] as const;
export type RuleGroup = (typeof RULE_GROUPS)[number]['key'];

type Unit = 'pct' | 'euro' | 'years' | 'months' | 'year';
interface FieldSpec {
	key: string;
	group: RuleGroup;
	label: string;
	unit: Unit;
	/** Grenzen in der gespeicherten Einheit. */
	min: number;
	max: number;
}

const f = <K extends string>(
	key: K,
	group: RuleGroup,
	label: string,
	unit: Unit,
	min: number,
	max: number
) => ({ key, group, label, unit, min, max });

/** Alle Werte einer Fassung: Reihenfolge, Beschriftung, Einheit und erlaubter Bereich. */
export const RULE_FIELDS = [
	f('standardAgeYears', 'pension', 'Regelaltersgrenze ab Jahrgang 1964', 'years', 60, 75),
	f('standardAgeMonths', 'pension', 'dazu Monate', 'months', 0, 11),
	f('earlyCut', 'pension', 'Abschlag je Monat früher', 'pct', 0, 2_000),
	f('lateBonus', 'pension', 'Zuschlag je Monat später', 'pct', 0, 2_000),
	f('earliestAgeYears', 'pension', 'Frühester Beginn mit 35 Jahren', 'years', 55, 75),
	f('health', 'health', 'Allgemeiner Beitrag', 'pct', 0, 40_000),
	f('healthReduced', 'health', 'Ermäßigter Beitrag', 'pct', 0, 40_000),
	f('healthExtra', 'health', 'Zusatzbeitrag (Durchschnitt)', 'pct', 0, 20_000),
	f('care', 'health', 'Pflegeversicherung mit Kindern', 'pct', 0, 20_000),
	f('companyAllowance', 'health', 'Freibetrag Betriebsrente im Monat', 'euro', 0, 200_000),
	f('ceiling', 'health', 'Beitragsbemessungsgrenze im Monat', 'euro', 100_000, 5_000_000),
	f('minBase', 'health', 'Mindesteinnahmen freiwillig Versicherte', 'euro', 0, 1_000_000),
	f('taxableYear', 'tax', 'Rentenbeginn im Jahr', 'year', 2023, 2100),
	f('taxableShare', 'tax', 'Davon steuerpflichtig', 'pct', 0, 100_000),
	f('taxableStep', 'tax', 'Mehr je späterem Jahr', 'pct', 0, 10_000),
	f('basicAllowance', 'tax', 'Grundfreibetrag im Jahr', 'euro', 100_000, 10_000_000),
	f('zone2End', 'tax', 'Tarifzone 2 bis', 'euro', 100_000, 50_000_000),
	f('zone3End', 'tax', 'Tarifzone 3 bis', 'euro', 100_000, 100_000_000),
	f('zone4End', 'tax', 'Tarifzone 4 bis', 'euro', 100_000, 1_000_000_000),
	f('rate2', 'tax', 'Eingangssteuersatz', 'pct', 0, 60_000),
	f('rate3', 'tax', 'Steuersatz ab Tarifzone 3', 'pct', 0, 60_000),
	f('rate4', 'tax', 'Spitzensteuersatz', 'pct', 0, 60_000),
	f('rate5', 'tax', 'Höchster Steuersatz', 'pct', 0, 60_000),
	f('soliFree', 'tax', 'Soli-Freigrenze, Steuer im Jahr', 'euro', 0, 100_000_000),
	f('pensionLump', 'tax', 'Werbungskosten für Renten im Jahr', 'euro', 0, 1_000_000),
	f('specialLump', 'tax', 'Sonderausgaben-Pauschbetrag im Jahr', 'euro', 0, 1_000_000),
	f('saverAllowance', 'tax', 'Sparer-Pauschbetrag je Person', 'euro', 0, 10_000_000),
	f('capitalTax', 'tax', 'Abgeltungsteuer ohne Soli', 'pct', 0, 60_000),
	f('privateDeductible', 'tax', 'Private Krankenversicherung absetzbar', 'pct', 0, 100_000)
] as const;
export type RuleKey = (typeof RULE_FIELDS)[number]['key'];
export type RetirementRules = Record<RuleKey, number>;

const spec = (key: RuleKey): FieldSpec => RULE_FIELDS.find((x) => x.key === key)!;

/** „8,75 %“, „206,50 €“, „67 Jahre“. */
export function formatRule(key: RuleKey, value: number): string {
	switch (spec(key).unit) {
		case 'pct':
			return `${String(value / 1000).replace('.', ',')} %`;
		case 'euro':
			return formatEuro(value, { whole: value % 100 === 0 });
		case 'years':
			return `${value} Jahre`;
		case 'months':
			return value === 1 ? '1 Monat' : `${value} Monate`;
		case 'year':
			return String(value);
	}
}

/** Erste Unstimmigkeit einer Fassung mit Feld, sonst null. */
export function ruleConflict(r: RetirementRules): { key: RuleKey; error: string } | null {
	const rising: RuleKey[] = ['basicAllowance', 'zone2End', 'zone3End', 'zone4End'];
	for (let i = 1; i < rising.length; i++) {
		if (r[rising[i]] <= r[rising[i - 1]]) {
			return { key: rising[i], error: 'Muss über der Grenze davor liegen.' };
		}
	}
	const rates: RuleKey[] = ['rate2', 'rate3', 'rate4', 'rate5'];
	for (let i = 1; i < rates.length; i++) {
		if (r[rates[i]] < r[rates[i - 1]]) {
			return { key: rates[i], error: 'Darf nicht unter dem Satz davor liegen.' };
		}
	}
	return null;
}

/** Gespeicherte Werte lesen: nur vollständige ganze Zahlen im erlaubten Bereich, sonst null. */
export function readRules(json: string): RetirementRules | null {
	let raw: unknown;
	try {
		raw = JSON.parse(json);
	} catch {
		return null;
	}
	if (typeof raw !== 'object' || raw === null) return null;
	const rules = {} as RetirementRules;
	for (const { key, min, max } of RULE_FIELDS) {
		const v = (raw as Record<string, unknown>)[key];
		if (!Number.isSafeInteger(v) || (v as number) < min || (v as number) > max) return null;
		rules[key] = v as number;
	}
	return ruleConflict(rules) ? null : rules;
}

export interface RuleSources {
	pension: string;
	health: string;
	tax: string;
}

export interface BuiltInRules {
	fromYear: number;
	rules: RetirementRules;
	sources: RuleSources;
	note: string;
}

const RULES_2027: RetirementRules = {
	standardAgeYears: 67,
	standardAgeMonths: 0,
	earlyCut: 300,
	lateBonus: 500,
	earliestAgeYears: 63,
	health: 14_600,
	healthReduced: 14_000,
	healthExtra: 2_900,
	care: 3_600,
	companyAllowance: 20_650,
	ceiling: 637_500,
	minBase: 137_667,
	taxableYear: 2027,
	taxableShare: 84_500,
	taxableStep: 500,
	basicAllowance: 1_234_800,
	zone2End: 1_779_900,
	zone3End: 6_987_800,
	zone4End: 27_782_500,
	rate2: 14_000,
	rate3: 23_970,
	rate4: 42_000,
	rate5: 45_000,
	soliFree: 2_035_000,
	pensionLump: 10_200,
	specialLump: 3_600,
	saverAllowance: 100_000,
	capitalTax: 25_000,
	privateDeductible: 80_000
};
const SOURCES: RuleSources = {
	pension: 'https://www.gesetze-im-internet.de/sgb_6/__77.html',
	health: 'https://www.bundesgesundheitsministerium.de/beitraege',
	tax: 'https://www.gesetze-im-internet.de/estg/__32a.html'
};

/** Mitgelieferte Fassungen, am 26.12.2026 mit den Quellen verglichen; aufsteigend nach Jahr. */
export const BUILT_IN_RULES: BuiltInRules[] = [
	{
		fromYear: 2026,
		rules: {
			...RULES_2027,
			companyAllowance: 19_775,
			ceiling: 581_250,
			minBase: 131_833,
			taxableYear: 2026,
			taxableShare: 84_000
		},
		sources: SOURCES,
		note: 'Der absetzbare Anteil der privaten Krankenversicherung ist eine Annahme.'
	},
	{
		fromYear: 2027,
		rules: RULES_2027,
		sources: {
			...SOURCES,
			health:
				'https://www.bmas.de/DE/Service/Presse/Pressemitteilungen/2026/bundeskabinett-beschliesst-sozialversicherungsrechengroessen-2027.html'
		},
		note: 'Steuertarif von 2026: Die Reform für 2027 war am 26.12.2026 nicht beschlossen. Der absetzbare Anteil der privaten Krankenversicherung ist eine Annahme.'
	}
];

// ---------------------------------------------------------------------------
// Altersgrenzen, auf Wunsch mit dem Entwurf der Rentenreform

/**
 * Referentenentwurf vom 27.11.2026, nicht beschlossen. Die Grenze je Jahrgang steht dort nicht;
 * die Schätzung (0,6 Monate je Jahrgang nach 1965) trifft das Beispiel des Ministeriums für
 * Jahrgang 1975 (67 Jahre und 6 Monate).
 */
export const REFORM_DRAFT = {
	date: '2026-11-27',
	checkedOn: '2026-12-26',
	fromBirthYear: 1968,
	monthsPerYear: 0.6,
	countFromYear: 1965,
	earliestAgeYears: 64,
	/** Höherer Abschlag für alle, die ab diesem Tag geboren sind, bei Beginn ab diesem Monat. */
	cut: 400,
	cutBornFrom: '1965-07-01',
	cutFromMonth: '2028-07',
	source:
		'https://www.buerger-geld.org/news/rente/rentenalter-der-jahrgaenge-1964-bis-1972-was-nach-dem-reformentwurf-gilt-tabelle-mit-allen-jahrgaengen/'
} as const;

export interface AgeLimits {
	/** Regelaltersgrenze in Monaten. */
	standardMonths: number;
	/** Frühester Beginn nach 35 Versicherungsjahren in Monaten. */
	earliestMonths: number;
}

export function ageLimits(birthDate: string, r: RetirementRules, reform: boolean): AgeLimits {
	const year = Number(birthDate.slice(0, 4));
	const own = r.standardAgeYears * 12 + r.standardAgeMonths;
	const base = {
		standardMonths: year < 1964 ? standardAgeMonths(year) : own,
		earliestMonths: r.earliestAgeYears * 12
	};
	if (!reform || year < REFORM_DRAFT.fromBirthYear) return base;
	const later = Math.round((year - REFORM_DRAFT.countFromYear) * REFORM_DRAFT.monthsPerYear);
	return {
		standardMonths: base.standardMonths + later,
		earliestMonths: Math.max(base.earliestMonths, REFORM_DRAFT.earliestAgeYears * 12)
	};
}

/** Abschlag und Zuschlag je Monat als Anteil (0,003 = 0,3 %). */
export function monthlyAdjustment(
	birthDate: string,
	start: string,
	r: RetirementRules,
	reform: boolean
): { cut: number; bonus: number } {
	const higher =
		reform && birthDate >= REFORM_DRAFT.cutBornFrom && start >= REFORM_DRAFT.cutFromMonth;
	return { cut: (higher ? REFORM_DRAFT.cut : r.earlyCut) / 1e5, bonus: r.lateBonus / 1e5 };
}

/** Erster Monat ohne Abschlag. */
export function standardMonthOf(birthDate: string, r: RetirementRules, reform: boolean): string {
	return monthAtAge(birthDate, ageLimits(birthDate, r, reform).standardMonths);
}

// ---------------------------------------------------------------------------
// Steuerpflichtiger Anteil

/** Besteuerungsanteil einer gesetzlichen Rente in Tausendstel Prozent (§ 22 EStG). */
export function taxableShare(startYear: number, r: RetirementRules): number {
	if (startYear <= 2005) return 50_000;
	if (startYear <= 2020) return 50_000 + (startYear - 2005) * 2_000;
	if (startYear <= 2022) return 80_000 + (startYear - 2020) * 1_000;
	const share = r.taxableShare + (startYear - r.taxableYear) * r.taxableStep;
	return Math.max(0, Math.min(100_000, share));
}

/** Alter bei Beginn → Ertragsanteil in Prozent (§ 22 EStG); dazwischen gilt der Eintrag davor (bis 50 wie mit 50). */
const YIELD_SHARES: [number, number][] = [
	[0, 30],
	[51, 29],
	[53, 28],
	[54, 27],
	[55, 26],
	[57, 25],
	[58, 24],
	[59, 23],
	[60, 22],
	[62, 21],
	[63, 20],
	[64, 19],
	[65, 18],
	[67, 17],
	[68, 16],
	[69, 15],
	[71, 14],
	[72, 13],
	[74, 12],
	[75, 11],
	[76, 10],
	[78, 9],
	[80, 8]
];

/** Ertragsanteil einer privaten Rente in Tausendstel Prozent nach dem Alter bei Beginn. */
export function yieldShare(ageYears: number): number {
	return YIELD_SHARES.findLast(([age]) => ageYears >= age)![1] * 1000;
}

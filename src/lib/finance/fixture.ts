/**
 * Erfundene Beispieldaten im Aufbau der bisherigen Excel-Tabelle (Issue #114, Kommentar 4,
 * `planFixture()`): 7 Konten, Kaskade, Blöcke, Jahresbeträge ÷ 12, eine Umbuchung auf zwei
 * Kinderkonten, ein Posten mit unsicherem Ende, Buchungstage 28., 1., 5., 10., 15., 20.,
 * 25. Die Werte sind die der Mockups (Bilder 2, 3, 14, 16). **Keine echten Daten.**
 *
 * Genutzt von den Tests (`plan.spec.ts`, `liquidity.spec.ts`) und vom Skript
 * `scripts/finance-fixture.mjs` (Test-Datenbank für die Oberflächenprüfung).
 */
import { addMonths } from './months.ts';
import type { Basis, Category, ItemKind, PlanItem, Stage } from './plan.ts';

export interface FixtureAccount {
	key: string;
	name: string;
	kind: 'giro' | 'savings' | 'depot';
	bank: string;
	/** Wofür das Konto da ist (steht im Geldfluss unter dem Namen). */
	description?: string;
	powerOfAttorney?: string;
	owner: string | null;
	isMain?: boolean;
	liquidity?: boolean;
	cycleStartDay?: number;
	startBalanceCents?: number;
	bufferCents?: number;
}

export const FIXTURE_ACCOUNTS: FixtureAccount[] = [
	{
		key: 'main',
		name: 'Hauptgiro',
		description: 'Gehälter und alle Daueraufträge',
		kind: 'giro',
		bank: 'Beispielbank',
		owner: 'Anna',
		powerOfAttorney: 'Ben',
		isMain: true,
		liquidity: true,
		cycleStartDay: 28,
		startBalanceCents: 120000,
		bufferCents: 100000
	},
	{
		key: 'joint',
		name: 'Gemeinschaft',
		description: 'Haushalt, Kredit und Kinder',
		kind: 'giro',
		bank: 'Beispielbank',
		owner: null,
		powerOfAttorney: 'Oma Inge'
	},
	{
		key: 'fixed',
		name: 'Fixkosten',
		description: 'Versicherungen, Strom und Jahresbeiträge',
		kind: 'giro',
		bank: 'Direktbank',
		owner: null,
		powerOfAttorney: 'Oma Inge'
	},
	{
		key: 'savings',
		name: 'Tagesgeld',
		description: 'Rücklage für Notfälle und Urlaub',
		kind: 'savings',
		bank: 'Direktbank',
		owner: null,
		powerOfAttorney: 'Oma Inge'
	},
	{
		key: 'etf',
		name: 'ETF-Depot',
		description: 'Langfristig sparen, auch für die Kinder',
		kind: 'depot',
		bank: 'Depotbank',
		owner: null,
		powerOfAttorney: 'Oma Inge'
	},
	{
		key: 'tom',
		name: 'Giro Tom',
		description: 'Taschengeld',
		kind: 'giro',
		bank: 'Beispielbank',
		owner: 'Tom',
		powerOfAttorney: 'Anna, Ben'
	},
	{
		key: 'mia',
		name: 'Giro Mia',
		description: 'Taschengeld',
		kind: 'giro',
		bank: 'Beispielbank',
		owner: 'Mia',
		powerOfAttorney: 'Anna, Ben'
	}
];

/** Startliste der Kategorien wie in Migration 0018 (E-9). */
export const FIXTURE_CATEGORIES: { key: string; name: string; stage: Stage }[] = [
	{ key: 'income', name: 'Einnahmen', stage: 'income' },
	{ key: 'running', name: 'Laufende Kosten', stage: 'running' },
	{ key: 'saving', name: 'Sparen', stage: 'saving' },
	{ key: 'food', name: 'Lebensmittel und Einkäufe', stage: 'other' },
	{ key: 'house', name: 'Haus', stage: 'other' },
	{ key: 'insurance', name: 'Versicherungen', stage: 'other' },
	{ key: 'kids', name: 'Kinder', stage: 'other' },
	{ key: 'misc', name: 'Sonstiges', stage: 'other' },
	{ key: 'streaming', name: 'Streaming', stage: 'other' }
];

export interface FixtureItem {
	kind: ItemKind;
	name: string;
	category: string;
	basis?: Basis;
	day?: number | null;
	/** Konto-Schlüssel → Betrag in Cent (mit Vorzeichen, auf der Basis des Postens). */
	legs: [string, number][];
	validFrom?: string | null;
	validTo?: string | null;
	endUncertain?: boolean;
	provider?: string;
	contractNumber?: string;
	/** Relevant für die Einkommensteuer (Issue #219). */
	taxRelevant?: boolean;
	description?: string;
}

const income = (name: string, cents: number, day: number): FixtureItem => ({
	kind: 'income',
	name,
	category: 'income',
	day,
	legs: [['main', cents]]
});
const expense = (
	name: string,
	category: string,
	account: string,
	cents: number,
	extra: Partial<FixtureItem> = {}
): FixtureItem => ({ kind: 'expense', name, category, legs: [[account, -cents]], ...extra });
const transfer = (
	name: string,
	category: string,
	day: number | null,
	from: string,
	to: [string, number][]
): FixtureItem => ({
	kind: 'transfer',
	name,
	category,
	day,
	legs: [[from, -to.reduce((s, [, c]) => s + c, 0)], ...to]
});
const year = { basis: 'year' as const };
const tax = { taxRelevant: true };

/** Plan 2026 (gilt ab 01/2026). */
export const FIXTURE_ITEMS_2026: FixtureItem[] = [
	income('Gehalt Anna', 342000, 28),
	income('Gehalt Ben', 215000, 15),
	{ ...income('Kindergeld', 51800, 5), ...tax },
	transfer('Dauerauftrag Gemeinschaft', 'running', 1, 'main', [['joint', 285000]]),
	transfer('Dauerauftrag Fixkosten', 'running', 1, 'main', [['fixed', 88000]]),
	transfer('Tagesgeld', 'saving', 10, 'main', [['savings', 55000]]),
	transfer('ETF-Sparplan', 'saving', 15, 'main', [['etf', 40000]]),
	transfer('ETF Kinder', 'saving', 15, 'main', [['etf', 7500]]),
	expense('Lebensmittel und Einkäufe', 'food', 'joint', 110000, { day: 3 }),
	expense('Kreditrate Baudarlehen', 'house', 'joint', 154667, { day: 30 }),
	expense('Sondertilgung monatlich', 'house', 'main', 20000, { day: 10 }),
	expense('Grundsteuer', 'house', 'fixed', 42000, { ...year, day: 15 }),
	expense('Wohngebäudeversicherung', 'house', 'fixed', 76200, {
		...year,
		day: 1,
		provider: 'Musterversicherung',
		contractNumber: 'WG-100200',
		description: 'Beitrag steigt jährlich mit dem Baupreisindex.'
	}),
	expense('Strom', 'house', 'fixed', 19000, {
		day: 5,
		provider: 'Stadtwerke Musterstadt',
		contractNumber: '4711-0815'
	}),
	expense('Wasser, Abwasser', 'house', 'fixed', 61200, { ...year, day: 15 }),
	expense('Wartung Wärmepumpe', 'house', 'fixed', 31000, { ...year, ...tax }),
	expense('Schornsteinfeger', 'house', 'fixed', 9500, { ...year, ...tax }),
	expense('Kfz-Versicherung', 'insurance', 'fixed', 64800, { ...year, day: 1, ...tax }),
	expense('Privathaftpflicht', 'insurance', 'fixed', 8400, { ...year, ...tax }),
	expense('Hausrat', 'insurance', 'fixed', 12000, year),
	expense('Risikolebensversicherung', 'insurance', 'fixed', 3260, { day: 1, ...tax }),
	expense('Berufsunfähigkeit Anna', 'insurance', 'fixed', 12000, { day: 1, ...tax }),
	expense('Berufsunfähigkeit Ben', 'insurance', 'fixed', 12100, { day: 1, ...tax }),
	transfer('Taschengeld', 'kids', 15, 'main', [
		['tom', 3000],
		['mia', 2000]
	]),
	expense('Musikschule', 'kids', 'main', 4500, { day: 20 }),
	expense('Hort Mia', 'kids', 'joint', 12000, { day: 5, ...tax }),
	expense('Sportverein', 'kids', 'joint', 7500),
	expense('Ferienbetreuung', 'kids', 'fixed', 60000, { ...year, ...tax }),
	expense('Schulbedarf', 'kids', 'fixed', 45600, year),
	expense('Handy', 'misc', 'main', 2500, { day: 20 }),
	expense('Rundfunkbeitrag', 'misc', 'fixed', 1836, { day: 15 }),
	expense('Kfz-Steuer', 'misc', 'fixed', 24000, year),
	expense('Zeitung', 'misc', 'fixed', 3824, {
		day: 1,
		validTo: '2027-06',
		endUncertain: true,
		description: 'Abo läuft vermutlich Mitte 2027 aus.'
	}),
	expense('Streaming Video', 'streaming', 'main', 2200, { day: 25 }),
	expense('Streaming Musik', 'streaming', 'main', 1600, { day: 25 })
];

/**
 * Plan 2027 als geänderte Kopie (Bild 4): Gehalt Anna +100, neu Altersvorsorgedepot 150,
 * Hort +15, Kfz-Versicherung +48 im Jahr, Musikschule +19, Streaming Video entfällt.
 * Frei verfügbar 975,00 → 928,00.
 */
export const FIXTURE_ITEMS_2027: FixtureItem[] = [
	...FIXTURE_ITEMS_2026.filter((i) => i.name !== 'Streaming Video').map((i) => {
		const change: Record<string, [string, number][]> = {
			'Gehalt Anna': [['main', 352000]],
			'Hort Mia': [['joint', -13500]],
			'Kfz-Versicherung': [['fixed', -69600]],
			Musikschule: [['main', -6400]]
		};
		return change[i.name] ? { ...i, legs: change[i.name] } : i;
	}),
	transfer('Altersvorsorgedepot Anna', 'saving', 15, 'main', [['etf', 15000]])
];

/**
 * Zweites Gehaltskonto (mehrere Hauptkonten, E-21): Ben bekommt sein Gehalt auf „Giro Ben“
 * (Hauptkonto, Gehaltstag 15.) und überweist am 16. einen Haushaltsbeitrag von 1.500,00 aufs
 * Hauptgiro – eine Umbuchung zwischen Hauptkonten in der Kategorie Einnahmen. Gemeinsam
 * bleibt alles wie im Plan mit einem Hauptkonto (frei 975,00); je Konto: Hauptgiro 325,00,
 * Giro Ben 650,00.
 */
export const FIXTURE_SECOND_MAIN: FixtureAccount = {
	key: 'ben',
	name: 'Giro Ben',
	description: 'Gehaltskonto von Ben',
	kind: 'giro',
	bank: 'Direktbank',
	owner: 'Ben',
	powerOfAttorney: 'Anna',
	isMain: true,
	liquidity: true,
	cycleStartDay: 15,
	startBalanceCents: 30000,
	bufferCents: 20000
};

/** Konten mit zweitem Gehaltskonto: „Giro Ben“ als zweite Spalte nach dem Hauptgiro. */
export const FIXTURE_ACCOUNTS_TWO_MAIN: FixtureAccount[] = [
	FIXTURE_ACCOUNTS[0],
	FIXTURE_SECOND_MAIN,
	...FIXTURE_ACCOUNTS.slice(1)
];

/** Posten einer Version auf zwei Gehaltskonten umstellen (siehe `FIXTURE_SECOND_MAIN`). */
export function withSecondMain(items: FixtureItem[]): FixtureItem[] {
	return [
		...items.map((i) => (i.name === 'Gehalt Ben' ? { ...i, legs: [['ben', i.legs[0][1]]] } : i)),
		transfer('Haushaltsbeitrag Ben', 'income', 16, 'ben', [['main', 150000]])
	] as FixtureItem[];
}

/** Beispieldaten als reine Plan-Posten (IDs = Schlüssel bzw. Namen), für Tests. */
export function planFixture(items: FixtureItem[] = FIXTURE_ITEMS_2026): {
	items: PlanItem[];
	categories: Category[];
	accountIds: string[];
} {
	return {
		accountIds: FIXTURE_ACCOUNTS.map((a) => a.key),
		categories: FIXTURE_CATEGORIES.map((c, i) => ({
			id: c.key,
			name: c.name,
			stage: c.stage,
			position: i + 1
		})),
		items: items.map((i, index) => toPlanItem(i, index))
	};
}

export function toPlanItem(i: FixtureItem, index: number): PlanItem {
	return {
		id: i.name,
		kind: i.kind,
		name: i.name,
		categoryId: i.category,
		basis: i.basis ?? 'month',
		bookingDay: i.day ?? null,
		validFrom: i.validFrom ?? null,
		validTo: i.validTo ?? null,
		endUncertain: i.endUncertain ?? false,
		position: index + 1,
		legs: i.legs.map(([accountId, amountCents]) => ({ accountId, amountCents }))
	};
}

// ---------------------------------------------------------------------------
// Stufe 2: Monatsstände und Sparpläne (erfunden, Bild 6/7, T-127 bis T-129, T-270).

export interface FixtureBalance {
	account: string;
	month: string;
	cents: number;
	contribution?: number;
	comment?: string;
}

const series = (
	account: string,
	from: [number, number],
	values: (number | null)[],
	extra: { contribution?: number; comments?: Record<string, string> } = {}
): FixtureBalance[] => {
	const out: FixtureBalance[] = [];
	let [y, m] = from;
	for (const cents of values) {
		const month = `${y}-${String(m).padStart(2, '0')}`;
		if (cents !== null) {
			out.push({
				account,
				month,
				cents,
				...(extra.contribution ? { contribution: extra.contribution } : {}),
				...(extra.comments?.[month] ? { comment: extra.comments[month] } : {})
			});
		}
		m++;
		if (m > 12) {
			m = 1;
			y++;
		}
	}
	return out;
};

/**
 * ETF-Depot 01/2025–11/2026 mit Lücke im August 2026 (US-10), 11/2026 = 22.140,00 € (T-270);
 * Tagesgeld 01–11/2026 mit Entnahme im Mai; Hauptgiro 10–11/2026 (Startstand des Verlaufs).
 */
export const FIXTURE_BALANCES: FixtureBalance[] = [
	...series(
		'etf',
		[2025, 1],
		[
			1245000,
			1261000,
			1328000,
			1392000,
			1430000,
			1459000,
			1518000,
			1554000,
			1601000,
			1670000,
			1725000,
			1748000,
			1805000,
			1821000,
			1764000,
			1833000,
			1912000,
			1980000,
			2041000,
			null,
			2115000,
			2172000,
			2214000
		],
		{
			contribution: 40000,
			comments: {
				'2026-03': 'Kursrutsch nach Zinsentscheid',
				'2026-09': 'August vergessen einzutragen'
			}
		}
	),
	...series(
		'savings',
		[2026, 1],
		[
			1450000, 1500000, 1550000, 1600000, 1370000, 1420000, 1475000, 1530000, 1585000, 1640000,
			1695000
		],
		{ comments: { '2026-05': 'Waschmaschine bezahlt' } }
	),
	...series('main', [2026, 10], [315000, 498000], {
		comments: { '2026-11': 'Weihnachtsgeld kommt im Dezember' }
	})
];

export interface FixtureSection {
	account: string;
	fromMonth: string;
	startCents: number | null;
	rateCents: number;
	returnMilliPct: number;
	targetCents?: number;
	targetMonth?: string;
}

/** ETF: 12.000 € + 400 €/Monat, 5 % p. a. ab 01/2025 (T-128); Tagesgeld: 500 €, ab 07/2026 550 €. */
export const FIXTURE_SECTIONS: FixtureSection[] = [
	{
		account: 'etf',
		fromMonth: '2025-01',
		startCents: 1200000,
		rateCents: 40000,
		returnMilliPct: 5000,
		targetCents: 3000000,
		targetMonth: '2028-12'
	},
	{
		account: 'savings',
		fromMonth: '2025-01',
		startCents: 800000,
		rateCents: 50000,
		returnMilliPct: 0
	},
	{
		account: 'savings',
		fromMonth: '2026-07',
		startCents: null,
		rateCents: 55000,
		returnMilliPct: 0
	}
];

/**
 * Stufe 3: erfundenes Baudarlehen wie in den Mockups (Bilder 10 und 15, Kommentar 3):
 * 320.000 € zu 3,800 %, Rate 1.546,67 € ab 11/2023, Zinsbindung bis 10/2038, 5 %
 * Sondertilgungsrecht, 200 € Sondertilgung jeden Monat ab 01/2024 (AN-7). Die Plan-Posten
 * „Kreditrate Baudarlehen“ und „Sondertilgung monatlich“ verweisen darauf (E-20). Die
 * Restschuld laut Bank zum 31.12.2025 stimmt mit der Rechnung überein (300.591,27 €).
 */
export const FIXTURE_LOAN = {
	name: 'Baudarlehen',
	bank: 'Sparkasse',
	account: 'joint',
	principalCents: 32_000_000,
	disbursedOn: '2023-10-01',
	firstPaymentMonth: '2023-11',
	rateMilliPct: 3800,
	paymentCents: 154_667,
	fixedUntilMonth: '2038-10',
	specialLimitBp: 500,
	special: { kind: 'monthly' as const, fromMonth: '2024-01', amountCents: 20_000 },
	actual: { date: '2025-12-31', residualCents: 30_059_127, comment: 'Jahreskontoauszug' },
	items: { payment: 'Kreditrate Baudarlehen', special: 'Sondertilgung monatlich' }
};

// ---------------------------------------------------------------------------
// Demo-Modus (Issue #222): dieselben Daten, auf das laufende Jahr verschoben.

/** Um wie viel die Beispieldaten verschoben werden; ohne Verschiebung gelten sie wie oben. */
export interface FixtureShift {
	/** Pläne, Geburtsjahre und Verträge: Aus 2026/2027 werden Vorjahr und laufendes Jahr. */
	planYears: number;
	/** Monatsstände und Sparpläne: Der letzte Stand ist der des Vormonats. */
	balanceMonths: number;
	/** Darlehen: Die Restschuld laut Bank ist die vom letzten Jahresende. */
	loanYears: number;
}

export const NO_SHIFT: FixtureShift = { planYears: 0, balanceMonths: 0, loanYears: 0 };

const LAST_BALANCE_MONTH = '2026-11';

/** Verschiebung, damit die Beispieldaten zum Monat `month` („heute“) passen. */
export function fixtureShift(month: string): FixtureShift {
	const [year, m] = month.split('-').map(Number);
	const [lastYear, lastMonth] = LAST_BALANCE_MONTH.split('-').map(Number);
	return {
		planYears: year - 2027,
		balanceMonths: (year - lastYear) * 12 + (m - 1 - lastMonth),
		loanYears: year - 2026
	};
}

/** Kommentare, die einen bestimmten Monat nennen, passen verschoben nicht mehr. */
const NEUTRAL_COMMENTS: Record<string, string> = {
	'August vergessen einzutragen': 'Vormonat vergessen einzutragen',
	'Weihnachtsgeld kommt im Dezember': 'Steuererstattung eingegangen'
};

export function shiftBalance(b: FixtureBalance, months: number): FixtureBalance {
	if (months === 0) return b;
	const comment = b.comment && (NEUTRAL_COMMENTS[b.comment] ?? b.comment);
	return { ...b, month: addMonths(b.month, months), ...(comment ? { comment } : {}) };
}

/** `'2026-05-12'` bzw. `'2026-05'` um ganze Jahre verschieben. */
export function shiftYears(date: string, years: number): string {
	return `${Number(date.slice(0, 4)) + years}${date.slice(4)}`;
}

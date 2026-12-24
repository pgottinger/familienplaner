/**
 * Geförderte Altersvorsorge (Issue #114, Stufe 4, US-16 bis US-18): Rechenbausteine für
 * Zulagen und staatliche Einzahlungen. **Die Zahlen stehen in der Datenbank** (Fassungen eines
 * Fördermodells „ab Beitragsjahr“), der Code kennt nur die Bausteine: Stufen „Anteil bis
 * Betrag“, Festbetrag, Höchstbetrag, Mindesteigenbeitrag (fest oder aus dem Vorjahreseinkommen,
 * ohne Zulage oder anteilig gekürzt), Einmalbonus unter einem Alter, förderfähiger
 * Höchstbetrag und ein Monatsbetrag in einem Altersfenster (Frühstart-Rente).
 *
 * Rundung: jede Stufe und jede Kinderzulage kaufmännisch auf Cent (`roundDiv`), Summen aus den
 * gerundeten Werten. Steuern (Sonderausgabenabzug, Günstigerprüfung) rechnet die App nicht
 * (E-14). Alle Funktionen sind rein und hängen nicht von der Uhr ab.
 */
import { MAX_CENTS, formatEuro, roundDiv } from './money.ts';
import { addMonths, monthRange } from './months.ts';

export const SUBSIDY_KEYS = ['avd', 'riester_old', 'fruehstart', 'custom'] as const;
export type SubsidyKey = (typeof SUBSIDY_KEYS)[number];

export function toSubsidyKey(value: string): SubsidyKey {
	return (SUBSIDY_KEYS as readonly string[]).includes(value) ? (value as SubsidyKey) : 'custom';
}

/** Stufe der Grundzulage: `shareBp` (Hundertstel Prozent) des Eigenbeitrags bis `uptoCents`. */
export interface Tier {
	uptoCents: number;
	shareBp: number;
}

export interface SubsidyParams {
	/** Grundzulage: Stufen (kumulativ) und/oder Festbetrag, gedeckelt auf `maxCents`. */
	base?: { tiers?: Tier[]; fixedCents?: number; maxCents?: number };
	/**
	 * Kinderzulage je Kind: Anteil am (förderfähigen) Eigenbeitrag **oder** Festbetrag (für
	 * Kinder, die vor `fixedBefore.year` geboren sind, `fixedBefore.cents`), gedeckelt auf
	 * `maxCents`. Der Eigenbeitrag wird nicht auf die Kinder aufgeteilt (§ 85 EStG n. F.).
	 */
	child?: {
		shareBp?: number;
		fixedCents?: number;
		fixedBefore?: { year: number; cents: number };
		maxCents?: number;
	};
	/**
	 * Mindesteigenbeitrag: fest oder `incomeShareBp` des Vorjahreseinkommens (höchstens
	 * `capInclSubsidyCents`) abzüglich der Zulagen, mindestens `floorCents`. Darunter gibt es
	 * keine Zulage, mit `proportional` eine im Verhältnis gekürzte (Riester alt).
	 */
	minOwn?: {
		fixedCents?: number;
		incomeShareBp?: number;
		capInclSubsidyCents?: number;
		floorCents?: number;
		proportional?: boolean;
	};
	/** Einmalbonus im ersten Beitragsjahr, wenn die Person zu Beginn des Jahres jünger ist. */
	starterBonus?: { cents: number; ageBelow: number };
	/** Förderfähiger Eigenbeitrag höchstens (darüber zählt der Betrag nicht). */
	eligibleMaxCents?: number;
	/**
	 * Staatliche Einzahlung je Monat (Frühstart-Rente) ab dem Monat des `fromAge`. bis vor dem
	 * `belowAge`. Geburtstag, für Kinder ab Jahrgang `fromBirthYear`.
	 */
	monthlyState?: { cents: number; fromAge: number; belowAge: number; fromBirthYear: number };
}

export const MAX_TIERS = 20;
const FULL_BP = 10_000;

// ---------------------------------------------------------------------------
// Prüfen (T-160): Die Parameter kommen als JSON aus der Datenbank bzw. aus dem Formular.

type Check = { ok: true; params: SubsidyParams } | { ok: false; error: string };

class ParamError extends Error {}

function obj(value: unknown, path: string, keys: string[]): Record<string, unknown> {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) {
		throw new ParamError(`${path}: Objekt erwartet.`);
	}
	for (const k of Object.keys(value)) {
		if (!keys.includes(k)) throw new ParamError(`${path}: unbekanntes Feld „${k}“.`);
	}
	return value as Record<string, unknown>;
}

function int(value: unknown, path: string, min: number, max: number): number {
	if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min || value > max) {
		throw new ParamError(`${path}: ganze Zahl von ${min} bis ${max} erwartet.`);
	}
	return value;
}

function opt<T>(o: Record<string, unknown>, key: string, read: (v: unknown) => T): T | undefined {
	return o[key] === undefined ? undefined : read(o[key]);
}

const cents = (path: string) => (v: unknown) => int(v, path, 0, MAX_CENTS);
const share = (path: string) => (v: unknown) => int(v, path, 0, FULL_BP);
const age = (path: string) => (v: unknown) => int(v, path, 0, 120);
const year = (path: string) => (v: unknown) => int(v, path, 1900, 2100);

function readParams(value: unknown): SubsidyParams {
	const o = obj(value, 'Parameter', [
		'base',
		'child',
		'minOwn',
		'starterBonus',
		'eligibleMaxCents',
		'monthlyState'
	]);
	const params: SubsidyParams = {};
	if (o.base !== undefined) {
		const b = obj(o.base, 'Grundzulage', ['tiers', 'fixedCents', 'maxCents']);
		let tiers: Tier[] | undefined;
		if (b.tiers !== undefined) {
			if (!Array.isArray(b.tiers)) throw new ParamError('Stufen: Liste erwartet.');
			if (b.tiers.length > MAX_TIERS) throw new ParamError(`Höchstens ${MAX_TIERS} Stufen.`);
			tiers = b.tiers.map((t, i) => {
				const s = obj(t, `Stufe ${i + 1}`, ['uptoCents', 'shareBp']);
				return {
					uptoCents: int(s.uptoCents, `Stufe ${i + 1}`, 1, MAX_CENTS),
					shareBp: share(`Stufe ${i + 1}`)(s.shareBp)
				};
			});
			for (let i = 1; i < tiers.length; i++) {
				if (tiers[i].uptoCents <= tiers[i - 1].uptoCents) {
					throw new ParamError('Stufen bitte mit steigenden Beträgen.');
				}
			}
		}
		params.base = {
			...(tiers ? { tiers } : {}),
			...(b.fixedCents !== undefined
				? { fixedCents: cents('Grundzulage fest')(b.fixedCents) }
				: {}),
			...(b.maxCents !== undefined ? { maxCents: cents('Grundzulage höchstens')(b.maxCents) } : {})
		};
	}
	if (o.child !== undefined) {
		const c = obj(o.child, 'Kinderzulage', ['shareBp', 'fixedCents', 'fixedBefore', 'maxCents']);
		const fixedBefore = opt(c, 'fixedBefore', (v) => {
			const f = obj(v, 'Kinderzulage vor Jahrgang', ['year', 'cents']);
			return {
				year: year('Kinderzulage vor Jahrgang')(f.year),
				cents: cents('Kinderzulage vor Jahrgang')(f.cents)
			};
		});
		params.child = {
			...(c.shareBp !== undefined ? { shareBp: share('Kinderzulage Anteil')(c.shareBp) } : {}),
			...(c.fixedCents !== undefined
				? { fixedCents: cents('Kinderzulage fest')(c.fixedCents) }
				: {}),
			...(fixedBefore ? { fixedBefore } : {}),
			...(c.maxCents !== undefined ? { maxCents: cents('Kinderzulage höchstens')(c.maxCents) } : {})
		};
	}
	if (o.minOwn !== undefined) {
		const m = obj(o.minOwn, 'Mindesteigenbeitrag', [
			'fixedCents',
			'incomeShareBp',
			'capInclSubsidyCents',
			'floorCents',
			'proportional'
		]);
		if (m.proportional !== undefined && typeof m.proportional !== 'boolean') {
			throw new ParamError('Mindesteigenbeitrag: „anteilig“ ist ja oder nein.');
		}
		params.minOwn = {
			...(m.fixedCents !== undefined
				? { fixedCents: cents('Mindesteigenbeitrag')(m.fixedCents) }
				: {}),
			...(m.incomeShareBp !== undefined
				? { incomeShareBp: share('Mindesteigenbeitrag Anteil')(m.incomeShareBp) }
				: {}),
			...(m.capInclSubsidyCents !== undefined
				? { capInclSubsidyCents: cents('Mindesteigenbeitrag Höchstbetrag')(m.capInclSubsidyCents) }
				: {}),
			...(m.floorCents !== undefined
				? { floorCents: cents('Mindesteigenbeitrag Sockel')(m.floorCents) }
				: {}),
			...(m.proportional ? { proportional: true } : {})
		};
	}
	if (o.starterBonus !== undefined) {
		const s = obj(o.starterBonus, 'Einmalbonus', ['cents', 'ageBelow']);
		params.starterBonus = {
			cents: cents('Einmalbonus')(s.cents),
			ageBelow: age('Einmalbonus Alter')(s.ageBelow)
		};
	}
	if (o.eligibleMaxCents !== undefined) {
		params.eligibleMaxCents = cents('Förderfähig höchstens')(o.eligibleMaxCents);
	}
	if (o.monthlyState !== undefined) {
		const s = obj(o.monthlyState, 'Staatliche Einzahlung', [
			'cents',
			'fromAge',
			'belowAge',
			'fromBirthYear'
		]);
		const state = {
			cents: cents('Staatliche Einzahlung')(s.cents),
			fromAge: age('Staatliche Einzahlung ab Alter')(s.fromAge),
			belowAge: age('Staatliche Einzahlung bis Alter')(s.belowAge),
			fromBirthYear: year('Staatliche Einzahlung ab Jahrgang')(s.fromBirthYear)
		};
		if (state.belowAge <= state.fromAge) {
			throw new ParamError('Staatliche Einzahlung: Das Ende liegt vor dem Beginn.');
		}
		params.monthlyState = state;
	}
	return params;
}

/** Parameter einer Fassung prüfen (JSON-Text oder schon gelesenes Objekt). */
export function parseSubsidyParams(value: unknown): Check {
	let data = value;
	if (typeof value === 'string') {
		try {
			data = JSON.parse(value);
		} catch {
			return { ok: false, error: 'Parameter: kein gültiges JSON.' };
		}
	}
	try {
		return { ok: true, params: readParams(data) };
	} catch (e) {
		if (e instanceof ParamError) return { ok: false, error: e.message };
		throw e;
	}
}

// ---------------------------------------------------------------------------
// Fassungen (US-16, T-158)

/** Fassung, die im Beitragsjahr gilt: die jüngste mit `fromYear` ≤ Jahr. */
export function ruleFor<T extends { fromYear: number }>(rules: T[], year: number): T | null {
	let best: T | null = null;
	for (const r of rules) if (r.fromYear <= year && (!best || r.fromYear > best.fromYear)) best = r;
	return best;
}

// ---------------------------------------------------------------------------
// Alter

/**
 * Vollendete Lebensjahre zu Beginn des Jahres (1. Januar). Ein Lebensjahr ist am Ende des
 * Tages vor dem Geburtstag vollendet (§ 187 Abs. 2, § 188 Abs. 2 BGB): Wer am 1. Januar
 * Geburtstag hat, hat es zu Beginn des Jahres schon vollendet.
 */
export function ageAtYearStart(birthDate: string, year: number): number {
	const birthYear = Number(birthDate.slice(0, 4));
	const janFirst = birthDate.slice(5) === '01-01';
	return year - birthYear - (janFirst ? 0 : 1);
}

// ---------------------------------------------------------------------------
// Zulage je Beitragsjahr (US-17, T-150 bis T-158)

export interface SubsidyChild {
	name: string;
	birthYear: number;
	/** Letztes Jahr mit Kinderzulage (Kindergeld), null = offen. */
	untilYear: number | null;
}

export interface SubsidyInput {
	year: number;
	/** Eigenbeitrag im Beitragsjahr. */
	ownCents: number;
	children: SubsidyChild[];
	/** Vollendete Lebensjahre zu Beginn des Jahres; null = unbekannt. */
	ageAtStart: number | null;
	/** Erstes Beitragsjahr des Vertrags (nur dann gibt es den Einmalbonus). */
	firstYear: boolean;
	/** Mindesteigenbeitrag laut Anbieter (E-13), geht vor die Rechnung. */
	minOwnCents?: number | null;
	/** Beitragspflichtige Einnahmen des Vorjahres (für `minOwn.incomeShareBp`). */
	priorIncomeCents?: number | null;
}

export interface SubsidyLine {
	label: string;
	cents: number;
}

export interface SubsidyResult {
	ownCents: number;
	/** Förderfähiger Eigenbeitrag (gedeckelt). */
	eligibleCents: number;
	/** Grundzulage je Stufe bzw. Festbetrag (nach einer Kürzung). */
	base: SubsidyLine[];
	baseCents: number;
	children: SubsidyLine[];
	childCents: number;
	starterCents: number;
	/** Mindesteigenbeitrag (null = keiner bzw. unbekannt). */
	minOwnCents: number | null;
	/** null, wenn es keinen gibt oder er unbekannt ist. */
	minOwnReached: boolean | null;
	/** Zulage vor einer Kürzung. */
	fullCents: number;
	totalCents: number;
	/** Eigenbeitrag, ab dem die volle Zulage möglich wäre (null = schon erreicht). */
	fullAtCents: number | null;
	hints: string[];
}

/** 5000 → „50 %“, 2500 → „25 %“, 400 → „4 %“, 1250 → „12,5 %“. */
export function formatShare(bp: number): string {
	const whole = Math.floor(bp / 100);
	const rest = bp % 100;
	if (!rest) return `${whole} %`;
	return `${whole},${String(rest).padStart(2, '0').replace(/0$/, '')} %`;
}

const euro = (c: number) => formatEuro(c);

/** Eigenbeitrag, ab dem Grundzulage und Kinderzulage voll sind (ohne Mindesteigenbeitrag). */
function fullPoint(params: SubsidyParams): number {
	let need = 0;
	const tiers = params.base?.tiers ?? [];
	const max = params.base?.maxCents;
	let sum = 0;
	let prev = 0;
	for (const t of tiers) {
		if (t.shareBp === 0) {
			prev = t.uptoCents;
			continue;
		}
		const part = roundDiv((t.uptoCents - prev) * t.shareBp, FULL_BP);
		if (max !== undefined && sum + part >= max) {
			// Ab hier deckelt der Höchstbetrag: kleinster Beitrag, der ihn erreicht.
			need = Math.max(need, prev + Math.ceil(((max - sum) * FULL_BP) / t.shareBp));
			break;
		}
		sum += part;
		need = Math.max(need, t.uptoCents);
		prev = t.uptoCents;
	}
	const c = params.child;
	if (c?.shareBp && c.fixedCents === undefined && c.maxCents !== undefined) {
		need = Math.max(need, Math.ceil((c.maxCents * FULL_BP) / c.shareBp));
	}
	if (params.eligibleMaxCents !== undefined) need = Math.min(need, params.eligibleMaxCents);
	return need;
}

export function subsidyForYear(params: SubsidyParams, input: SubsidyInput): SubsidyResult {
	const hints: string[] = [];
	const own = Math.max(0, input.ownCents);
	const cap = params.eligibleMaxCents;
	const eligible = cap !== undefined ? Math.min(own, cap) : own;
	if (cap !== undefined && own > cap) {
		hints.push(`Eigenbeitrag über dem förderfähigen Betrag: gefördert werden ${euro(cap)}.`);
	}

	// Grundzulage: Stufen kumulativ, jede auf Cent gerundet (T-152), dann Festbetrag, Deckel.
	let base: SubsidyLine[] = [];
	let prev = 0;
	for (const t of params.base?.tiers ?? []) {
		const portion = Math.max(0, Math.min(eligible, t.uptoCents) - prev);
		base.push({
			label:
				prev === 0
					? `Grundzulage ${formatShare(t.shareBp)} bis ${euro(t.uptoCents)}`
					: `Grundzulage ${formatShare(t.shareBp)} von ${euro(prev + 1)} bis ${euro(t.uptoCents)}`,
			cents: roundDiv(portion * t.shareBp, FULL_BP)
		});
		prev = t.uptoCents;
	}
	if (params.base?.fixedCents !== undefined) {
		base.push({ label: 'Grundzulage', cents: params.base.fixedCents });
	}
	const baseMax = params.base?.maxCents;
	if (baseMax !== undefined) {
		let left = baseMax;
		base = base.map((l) => {
			const c = Math.min(l.cents, left);
			left -= c;
			return { ...l, cents: c };
		});
	}

	// Kinderzulage je Kind im Jahr (ab Geburtsjahr bis zum letzten Jahr mit Kindergeld).
	const c = params.child;
	let children: SubsidyLine[] = [];
	if (c) {
		children = input.children
			.filter(
				(k) => k.birthYear <= input.year && (k.untilYear === null || input.year <= k.untilYear)
			)
			.map((k) => {
				let cents = 0;
				if (c.fixedCents !== undefined) {
					cents =
						c.fixedBefore && k.birthYear < c.fixedBefore.year ? c.fixedBefore.cents : c.fixedCents;
				} else if (c.shareBp !== undefined) {
					cents = roundDiv(eligible * c.shareBp, FULL_BP);
				}
				if (c.maxCents !== undefined) cents = Math.min(cents, c.maxCents);
				return { label: `Kinderzulage ${k.name}`, cents };
			});
	}

	// Einmalbonus im ersten Beitragsjahr (T-155).
	let starter = 0;
	const sb = params.starterBonus;
	if (sb && input.firstYear) {
		if (input.ageAtStart === null) {
			hints.push('Ohne Geburtsdatum prüft die App den Berufseinsteigerbonus nicht.');
		} else if (input.ageAtStart < sb.ageBelow) {
			starter = sb.cents;
		}
	}

	const sum = (lines: SubsidyLine[]) => lines.reduce((s, l) => s + l.cents, 0);
	const full = sum(base) + sum(children) + starter;

	// Mindesteigenbeitrag (T-154, T-157).
	const m = params.minOwn;
	let minOwn: number | null = null;
	if (input.minOwnCents !== undefined && input.minOwnCents !== null) {
		minOwn = input.minOwnCents;
	} else if (m?.fixedCents !== undefined) {
		minOwn = m.fixedCents;
	} else if (m?.incomeShareBp !== undefined) {
		if (input.priorIncomeCents !== undefined && input.priorIncomeCents !== null) {
			let raw = roundDiv(input.priorIncomeCents * m.incomeShareBp, FULL_BP);
			if (m.capInclSubsidyCents !== undefined) raw = Math.min(raw, m.capInclSubsidyCents);
			minOwn = Math.max(raw - full, m.floorCents ?? 0);
		} else {
			hints.push('Mindesteigenbeitrag laut Anbieter fehlt: Zulage ohne Kürzung gerechnet.');
		}
	} else if (m?.floorCents !== undefined) {
		minOwn = m.floorCents;
	}

	let total = full;
	let reached: boolean | null = null;
	if (minOwn !== null) {
		reached = own >= minOwn;
		if (!reached) {
			if (m?.proportional && minOwn > 0) {
				// Kürzung im Verhältnis Eigenbeitrag ÷ Mindesteigenbeitrag, je Zeile gerundet.
				const min = minOwn;
				const scale = (l: SubsidyLine) => ({ ...l, cents: roundDiv(l.cents * own, min) });
				base = base.map(scale);
				children = children.map(scale);
				starter = roundDiv(starter * own, min);
				total = sum(base) + sum(children) + starter;
				hints.push(`Mindesteigenbeitrag ${euro(minOwn)} nicht erreicht: Zulage anteilig gekürzt.`);
			} else {
				base = base.map((l) => ({ ...l, cents: 0 }));
				children = children.map((l) => ({ ...l, cents: 0 }));
				starter = 0;
				total = 0;
				hints.push(`Mindesteigenbeitrag ${euro(minOwn)} nicht erreicht: keine Zulage.`);
			}
		}
	}

	const need = Math.max(fullPoint(params), minOwn ?? 0);
	const fullAt = own < need ? need : null;
	if (fullAt !== null && (reached !== false || m?.proportional)) {
		hints.push(
			`Mit ${euro(fullAt - own)} mehr Eigenbeitrag (${euro(fullAt)} im Jahr) wäre die volle Zulage möglich.`
		);
	}

	return {
		ownCents: own,
		eligibleCents: eligible,
		base,
		baseCents: sum(base),
		children,
		childCents: sum(children),
		starterCents: starter,
		minOwnCents: minOwn,
		minOwnReached: reached,
		fullCents: full,
		totalCents: total,
		fullAtCents: fullAt,
		hints
	};
}

// ---------------------------------------------------------------------------
// Staatliche Einzahlung je Monat (Frühstart-Rente, US-18, T-159)

type MonthlyState = NonNullable<SubsidyParams['monthlyState']>;

/** Erster und letzter Monat mit Einzahlung, oder null (Jahrgang zu alt). */
export function stateWindow(
	state: MonthlyState,
	birthMonth: string
): { from: string; to: string } | null {
	if (Number(birthMonth.slice(0, 4)) < state.fromBirthYear) return null;
	return {
		from: addMonths(birthMonth, state.fromAge * 12),
		to: addMonths(birthMonth, state.belowAge * 12 - 1)
	};
}

/** Einzahlung im Monat: ab dem Monat des `fromAge`. bis vor den Monat des `belowAge`. Geburtstags. */
export function stateMonthly(state: MonthlyState, birthMonth: string, month: string): number {
	const w = stateWindow(state, birthMonth);
	return w && w.from <= month && month <= w.to ? state.cents : 0;
}

/** Summe der Einzahlungen in einem Kalenderjahr. */
export function stateForYear(state: MonthlyState, birthMonth: string, year: number): number {
	return monthRange(`${year}-01`, `${year}-12`).reduce(
		(s, m) => s + stateMonthly(state, birthMonth, m),
		0
	);
}

/** Summe über die ganze Zeit. */
export function stateTotal(state: MonthlyState, birthMonth: string): number {
	const w = stateWindow(state, birthMonth);
	return w ? monthRange(w.from, w.to).length * state.cents : 0;
}

// ---------------------------------------------------------------------------
// Anzeige der Parameter (Bild 9, Export)

export interface ParamLine {
	group: 'Grundzulage' | 'Kinderzulage' | 'Bedingungen' | 'Staatliche Einzahlung';
	label: string;
	value: string;
}

/** Parameter als lesbare Zeilen, für die Seite des Fördermodells und den Export. */
export function describeParams(p: SubsidyParams): ParamLine[] {
	const out: ParamLine[] = [];
	let prev = 0;
	for (const t of p.base?.tiers ?? []) {
		out.push({
			group: 'Grundzulage',
			label: `${formatShare(t.shareBp)} des Eigenbeitrags`,
			value:
				prev === 0 ? `bis ${euro(t.uptoCents)}` : `von ${euro(prev + 1)} bis ${euro(t.uptoCents)}`
		});
		prev = t.uptoCents;
	}
	if (p.base?.fixedCents !== undefined) {
		out.push({ group: 'Grundzulage', label: 'fester Betrag', value: euro(p.base.fixedCents) });
	}
	if (p.base?.maxCents !== undefined) {
		out.push({ group: 'Grundzulage', label: 'höchstens', value: euro(p.base.maxCents) });
	}
	const c = p.child;
	if (c) {
		if (c.fixedCents !== undefined) {
			out.push({
				group: 'Kinderzulage',
				label: 'fester Betrag je Kind',
				value: euro(c.fixedCents)
			});
		} else if (c.shareBp !== undefined) {
			out.push({
				group: 'Kinderzulage',
				label: `${formatShare(c.shareBp)} des Eigenbeitrags`,
				value: 'je Kind'
			});
		}
		if (c.fixedBefore) {
			out.push({
				group: 'Kinderzulage',
				label: `Kinder geboren vor ${c.fixedBefore.year}`,
				value: euro(c.fixedBefore.cents)
			});
		}
		if (c.maxCents !== undefined) {
			out.push({ group: 'Kinderzulage', label: 'höchstens je Kind', value: euro(c.maxCents) });
		}
	}
	const m = p.minOwn;
	if (m) {
		if (m.fixedCents !== undefined) {
			out.push({ group: 'Bedingungen', label: 'Mindesteigenbeitrag', value: euro(m.fixedCents) });
		}
		if (m.incomeShareBp !== undefined) {
			out.push({
				group: 'Bedingungen',
				label: 'Mindesteigenbeitrag',
				value:
					`${formatShare(m.incomeShareBp)} des Vorjahreseinkommens` +
					(m.capInclSubsidyCents !== undefined
						? `, höchstens ${euro(m.capInclSubsidyCents)}`
						: '') +
					', abzüglich Zulagen'
			});
		}
		if (m.floorCents !== undefined) {
			out.push({
				group: 'Bedingungen',
				label: 'Mindesteigenbeitrag mindestens',
				value: euro(m.floorCents)
			});
		}
		out.push({
			group: 'Bedingungen',
			label: 'Darunter',
			value: m.proportional ? 'Zulage anteilig gekürzt' : 'keine Zulage'
		});
	}
	if (p.starterBonus) {
		out.push({
			group: 'Bedingungen',
			label: `Einmalbonus unter ${p.starterBonus.ageBelow} Jahren`,
			value: euro(p.starterBonus.cents)
		});
	}
	if (p.eligibleMaxCents !== undefined) {
		out.push({
			group: 'Bedingungen',
			label: 'Förderfähig höchstens',
			value: `${euro(p.eligibleMaxCents)} im Jahr`
		});
	}
	const s = p.monthlyState;
	if (s) {
		out.push(
			{ group: 'Staatliche Einzahlung', label: 'je Monat', value: euro(s.cents) },
			{
				group: 'Staatliche Einzahlung',
				label: 'Alter',
				value: `ab dem ${s.fromAge}. bis vor dem ${s.belowAge}. Geburtstag`
			},
			{ group: 'Staatliche Einzahlung', label: 'Jahrgänge', value: `ab ${s.fromBirthYear}` }
		);
	}
	return out;
}

// ---------------------------------------------------------------------------
// Vorlagen (US-16). Werte aus den Quellen in Issue #114, Kommentar 1, und dem Wortlaut des
// AltVRefG (geprüft am 24.12.2026). Sie werden nur auf Knopfdruck in die Datenbank
// übernommen; danach gelten die Werte dort.

export interface SubsidyTemplate {
	key: Exclude<SubsidyKey, 'custom'>;
	name: string;
	description: string;
	fromYear: number;
	params: SubsidyParams;
	source: string;
	checkedOn: string;
	note: string;
}

export const SUBSIDY_TEMPLATES: SubsidyTemplate[] = [
	{
		key: 'avd',
		name: 'Altersvorsorgedepot',
		description:
			'Neue Zulagenförderung ab Beitragsjahr 2027 (Altersvorsorgedepot, Garantieprodukte).',
		fromYear: 2027,
		params: {
			base: {
				tiers: [
					{ uptoCents: 36_000, shareBp: 5000 },
					{ uptoCents: 180_000, shareBp: 2500 }
				],
				maxCents: 54_000
			},
			child: { shareBp: 10_000, maxCents: 30_000 },
			minOwn: { fixedCents: 12_000 },
			starterBonus: { cents: 20_000, ageBelow: 25 },
			eligibleMaxCents: 180_000
		},
		source:
			'Altersvorsorgereformgesetz vom 26.05.2026, BGBl. 2026 I Nr. 156, §§ 84–86 EStG n. F. (https://www.buzer.de/gesetz/17547/index.htm)',
		checkedOn: '2026-12-24',
		note: 'Kinderzulage: jedes Kind 100 % des Eigenbeitrags, höchstens 300 € (der Eigenbeitrag wird nicht aufgeteilt). Unter 120 € gibt es keine Zulage. Mittelbar Berechtigte (höchstens 175 €) sind nicht abgebildet. Die Kinderzulage gehört bis 2027 der Mutter, ab 2028 dem Elternteil mit Kindergeld.'
	},
	{
		key: 'riester_old',
		name: 'Riester (alte Förderung)',
		description: 'Bestehende Riester-Verträge ohne Wechsel in die neue Förderung.',
		fromYear: 2018,
		params: {
			base: { fixedCents: 17_500 },
			child: { fixedCents: 30_000, fixedBefore: { year: 2008, cents: 18_500 } },
			minOwn: {
				incomeShareBp: 400,
				capInclSubsidyCents: 210_000,
				floorCents: 6000,
				proportional: true
			},
			starterBonus: { cents: 20_000, ageBelow: 25 }
		},
		source:
			'§§ 84–86 EStG in der Fassung bis 2026; Verbraucherzentrale, Stand 30.11.2026 (https://www.verbraucherzentrale.de/wissen/geld-versicherungen/altersvorsorge/riestervertrag-alte-oder-neue-zulagenfoerderung-so-rechnen-sie-127463)',
		checkedOn: '2026-12-24',
		note: 'Mindesteigenbeitrag: 4 % der beitragspflichtigen Einnahmen des Vorjahres, höchstens 2.100 €, abzüglich der Zulagen, mindestens 60 €. Die App rechnet kein Einkommen: den Mindesteigenbeitrag aus der Bescheinigung des Anbieters je Beitragsjahr eintragen (E-13).'
	},
	{
		key: 'fruehstart',
		name: 'Frühstart-Rente',
		description: 'Staatliche Einzahlung in ein Depot auf den Namen des Kindes.',
		fromYear: 2026,
		params: { monthlyState: { cents: 1000, fromAge: 6, belowAge: 18, fromBirthYear: 2020 } },
		source:
			'Gesetz zur Einführung einer Frühstartrente vom 08.12.2026, BGBl. 2026 I Nr. 371 (https://www.recht.bund.de/bgbl/1/2026/371/VO.html)',
		checkedOn: '2026-12-24',
		note: 'Laut Sekundärquellen: 10 € je Monat ab dem Monat des 6. bis vor dem 18. Geburtstag, zuerst Jahrgang 2020. Der Gesetzestext war nicht maschinenlesbar – bitte prüfen. Private Zuzahlungen sind möglich (Höchstgrenze laut einer Quelle 6.840 € im Jahr).'
	}
];

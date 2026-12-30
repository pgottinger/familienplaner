/**
 * Fertig gerechnete Sicht auf die Sparkonten (Issue #114, Stufe 2, Bilder 1, 6, 7): Stände,
 * Sparplan, Soll-Kurve, Monatsliste mit Lücken und Abweichung. Für Seiten und Export
 * gemeinsam; Daten einmal je Tabelle laden (T-252).
 */
import type { Db } from '../auth/db-type.ts';
import { addMonths, monthOfDate } from '../../finance/months.ts';
import {
	addInflows,
	deviation,
	FORECAST_YEARS,
	forecastEnd,
	historicReturn,
	history,
	historyRange,
	projectCurve,
	targetCurve,
	targetOn,
	targetStatus,
	type Deviation,
	type ExtraInflows,
	type TaxSettings,
	type HistoryRow,
	type TargetPoint,
	type TargetStatus
} from '../../finance/savings.ts';
import {
	WITHDRAWAL_BASES,
	withdrawalPlan,
	withdrawalStart,
	type WithdrawalAssumptions,
	type WithdrawalBasis,
	type WithdrawalPlan
} from '../../finance/withdrawal.ts';
import { vlDates, vlSections, type VlDates } from '../../finance/vl.ts';
import { listAccounts, type Account } from './accounts.ts';
import { depositInflows } from './deposits.ts';
import { balancesByAccount, listBalances, type Balance } from './balances.ts';
import { calendarYear, loadSubsidyInflows, type PlanData } from './pension-view.ts';
import { DEFAULT_SETTINGS, getRetirementSettings } from './retirement.ts';
import { listSections, sectionsByAccount, type Section } from './savings-plans.ts';

export interface AccountSavings {
	account: Account;
	balances: Balance[];
	/** Abschnitte, mit denen gerechnet wird; bei VL mit dem Ende der Sparphase ({@link planSections}). */
	sections: Section[];
	/** Zahl der selbst angelegten Abschnitte. */
	sectionCount: number;
	/** Zeiten des VL-Vertrags; null bei anderen Arten und ohne Vertragsbeginn und Sparplan. */
	vl: VlDates | null;
	/** Soll vom Beginn des Sparplans bis zum Ende der Monatsliste. */
	curve: TargetPoint[];
	/** Neuester Stand. */
	latest: Balance | null;
	/** Soll am Stichtag des neuesten Stands und Abweichung (aktuell, US-11). */
	sollAtLatest: number | null;
	deviation: Deviation | null;
	/** Monatsliste vom ersten Stand bzw. Sparplanbeginn bis zum letzten Stand bzw. Vormonat. */
	history: HistoryRow<Balance>[];
	target: TargetStatus | null;
	/**
	 * Soll nach dem Ende der Monatsliste bis zum Zielmonat bzw. einige Jahre voraus (Prognose
	 * fürs Diagramm); leer ohne Sparplan und bei archivierten Konten.
	 */
	forecast: TargetPoint[];
	/** Weitere Einzahlungen im Soll (Monat → Cent): Zulagen und Einmalzahlungen; sonst leer. */
	inflows: ExtraInflows;
	/**
	 * Fortschreibung vom neuesten Stand bis zum Ende der Prognose mit der angenommenen Rendite
	 * des Sparplans; leer ohne Stand oder ohne Prognose.
	 */
	projection: TargetPoint[];
	/** Dasselbe mit der bisherigen Rendite seit dem ersten Stand; null, wenn sie fehlt. */
	historic: { returnMilliPct: number; curve: TargetPoint[] } | null;
}

/** Letzter abgeschlossener Monat (bis hier werden Stände erwartet). */
export function lastClosedMonth(now: Date): string {
	return addMonths(monthOfDate(now), -1);
}

/** Zeiten des VL-Vertrags (Issue #175); null bei anderen Arten oder ohne Beginn. */
export function accountVl(account: Account, sections: Section[]): VlDates | null {
	if (account.kind !== 'vl') return null;
	const contract = { startMonth: account.vlStartMonth, availableFrom: account.vlAvailableFrom };
	return vlDates(contract, sections);
}

/** Abschnitte, mit denen das Soll rechnet: bei VL ohne Raten ab der Ruhezeit. */
export function planSections(account: Account, sections: Section[]): Section[] {
	const vl = accountVl(account, sections);
	return vl ? vlSections(sections, vl) : sections;
}

export function buildAccountSavings(
	account: Account,
	balances: Balance[],
	own: Section[],
	now: Date,
	inflows: ExtraInflows = new Map(),
	tax: TaxSettings | null = null
): AccountSavings {
	const sections = planSections(account, own);
	const until = lastClosedMonth(now);
	const range = historyRange(balances, sections, until);
	const curve = range ? targetCurve(sections, range.to, inflows, tax) : [];
	const latest = balances.at(-1) ?? null;
	const sollAtLatest = latest ? targetOn(curve, latest.date) : null;
	const target = targetStatus(sections, until, inflows, tax);
	const end = range && !account.archivedAt ? forecastEnd(sections, range.to, target) : null;
	const forecast =
		range && end ? targetCurve(sections, end, inflows, tax).filter((p) => p.month > range.to) : [];
	const forecastTo = forecast.at(-1)?.month ?? null;
	const from =
		latest && forecastTo
			? { month: latest.month, date: latest.date, cents: latest.balanceCents }
			: null;
	const projection = from ? projectCurve(sections, from, forecastTo!, inflows, tax) : [];
	const historicRate = from ? historicReturn(balances, sections, inflows) : null;
	const historic =
		from && historicRate !== null
			? {
					returnMilliPct: historicRate,
					curve: projectCurve(sections, from, forecastTo!, inflows, tax, historicRate)
				}
			: null;
	return {
		account,
		balances,
		sections,
		sectionCount: own.length,
		vl: accountVl(account, own),
		curve,
		latest,
		sollAtLatest,
		deviation: deviation(latest?.balanceCents ?? null, sollAtLatest),
		history: range ? history(balances, curve, range.from, range.to) : [],
		target,
		forecast,
		inflows,
		projection,
		historic
	};
}

/**
 * Weitere Einzahlungen fürs Soll (Konto → Monat → Cent): Zulagen der Altersvorsorge, so weit,
 * wie Soll, Ziel und Prognose rechnen (bis zu {@link FORECAST_YEARS} Jahre voraus), und
 * Einmalzahlungen in Depots.
 */
export function loadInflows(db: Db, now: Date, plan?: PlanData): Map<string, ExtraInflows> {
	const lastYear = calendarYear(now) + FORECAST_YEARS + 1;
	const subsidies = loadSubsidyInflows(db, now, lastYear, plan);
	const out = new Map<string, ExtraInflows>(subsidies);
	for (const [id, deposits] of depositInflows(db, `${lastYear}-12`)) {
		out.set(id, addInflows(out.get(id), deposits));
	}
	return out;
}

/** Alle Konten (archivierte eingeschlossen) in Spaltenreihenfolge. */
export function loadSavings(db: Db, now = new Date(), plan?: PlanData): AccountSavings[] {
	const balances = balancesByAccount(db);
	const sections = sectionsByAccount(db);
	const inflows = loadInflows(db, now, plan);
	return listAccounts(db).map((a) =>
		buildAccountSavings(
			a,
			balances.get(a.id) ?? [],
			sections.get(a.id) ?? [],
			now,
			inflows.get(a.id)
		)
	);
}

/**
 * Steuern für die Ansicht „mit Steuern“: nur bei Depots (ETF); Altersvorsorge wird in der
 * Ansparphase nicht versteuert. Sonst null.
 */
export function taxSettingsOf(account: Account): TaxSettings | null {
	if (account.kind !== 'depot') return null;
	return {
		allowanceCents: account.taxAllowanceCents,
		partialExemptionBp: account.partialExemptionBp,
		churchTaxBp: account.churchTaxBp
	};
}

/**
 * Sicht auf ein Konto (Kontoseite): wie {@link loadSavings}, nur für dieses Konto; mit
 * `withTax` Soll, Ziel und Prognose nach Steuern (nur Depots, {@link taxSettingsOf}).
 */
export function loadAccountSavings(
	db: Db,
	account: Account,
	now = new Date(),
	withTax = false
): AccountSavings {
	return buildAccountSavings(
		account,
		listBalances(db, account.id),
		listSections(db, account.id),
		now,
		loadInflows(db, now).get(account.id),
		withTax ? taxSettingsOf(account) : null
	);
}

export interface SavingsOverview {
	/** Monat, für den Stände erwartet werden (Vormonat). */
	month: string;
	/** Summe der neuesten Stände der aktiven Konten mit Stand. */
	totalCents: number;
	/** Neuester Stichtag, der in die Summe eingeht, und ob es mehrere verschiedene sind. */
	latestDate: string | null;
	mixedDates: boolean;
	/** Aktive Konten ohne Stand im Vormonat, die einen früheren Stand oder einen laufenden Sparplan haben. */
	missing: string[];
	/** Konten mit Sparplan, deren letzter Stand unter dem Soll liegt. */
	belowTarget: { id: string; name: string; missingCents: number }[];
	withPlan: number;
	/** Aktive Konten ohne Vollmacht; jedes Konto soll eine haben. */
	missingAttorney: { id: string; name: string }[];
}

/** Kennzahlen für die Übersicht (Bild 1): Vermögen, fehlende Stände, Soll/Ist. */
export function savingsOverview(list: AccountSavings[], now: Date): SavingsOverview {
	const month = lastClosedMonth(now);
	const active = list.filter((s) => !s.account.archivedAt);
	const withBalance = active.filter((s) => s.latest);
	const dates = new Set(withBalance.map((s) => s.latest!.date));
	return {
		month,
		totalCents: withBalance.reduce((sum, s) => sum + s.latest!.balanceCents, 0),
		latestDate: [...dates].sort().at(-1) ?? null,
		mixedDates: dates.size > 1,
		// Erwartet wird ein Stand, wo es schon einen früheren gibt oder der Sparplan schon läuft
		// (Review F-M3); ein später erst eingetragener Monat zählt nicht als „früher“.
		missing: active
			.filter(
				(s) =>
					!s.balances.some((b) => b.month === month) &&
					(s.balances.some((b) => b.month < month) || s.sections.some((x) => x.fromMonth <= month))
			)
			.map((s) => s.account.name),
		belowTarget: active
			.filter((s) => s.deviation && s.deviation.cents < 0)
			.map((s) => ({
				id: s.account.id,
				name: s.account.name,
				missingCents: -s.deviation!.cents
			})),
		withPlan: active.filter((s) => s.sections.length).length,
		missingAttorney: active
			.filter((s) => !s.account.powerOfAttorney.trim())
			.map((s) => ({ id: s.account.id, name: s.account.name }))
	};
}

/** Annahmen der Entnahme: aus den Einstellungen der Rente, ohne sie deren Vorbelegung. */
export function withdrawalAssumptions(db: Db): WithdrawalAssumptions {
	const { inflationMilliPct, returnAfterMilliPct } = getRetirementSettings(db) ?? DEFAULT_SETTINGS;
	return { inflationMilliPct, returnAfterMilliPct };
}

/** Grundlagen des Entnahmeplans zur Auswahl: verfügbar nur mit Stand bzw. bisheriger Rendite. */
export interface WithdrawalView {
	/** Gewählte Grundlage (die erste verfügbare, wenn die gewünschte fehlt). */
	basis: WithdrawalBasis;
	/** Ob die Sparphase ein Ende hat (sonst Hinweis statt Plan). */
	hasEnd: boolean;
	plan: WithdrawalPlan | null;
	options: { basis: WithdrawalBasis; available: boolean; returnMilliPct: number | null }[];
}

/**
 * Entnahmeplan (Issue #156) nur für aktive Depots mit Sparplan, gerechnet wie die Rente
 * mit deren Annahmen ({@link withdrawalAssumptions}). `s` ist die Sicht ohne Steuern. Grundlage
 * `basis` (Standard: ab Stand mit angenommener Rendite); ist sie nicht verfügbar, die erste
 * verfügbare. `undefined` = für dieses Konto
 * nicht vorgesehen, `plan: null` = die Sparphase hat kein Ende oder kein Kapital.
 */
export function accountWithdrawal(
	s: AccountSavings,
	now: Date,
	assumptions: WithdrawalAssumptions,
	basis: WithdrawalBasis = 'stand'
): WithdrawalView | undefined {
	if (s.account.kind !== 'depot' || s.account.archivedAt || !s.sections.length) return undefined;
	const latest = s.latest && {
		month: s.latest.month,
		date: s.latest.date,
		cents: s.latest.balanceCents
	};
	const historic = latest ? historicReturn(s.balances, s.sections, s.inflows) : null;
	const options = WITHDRAWAL_BASES.map((b) => ({
		basis: b,
		available: b === 'soll' || (!!latest && (b === 'stand' || historic !== null)),
		returnMilliPct: b === 'bisher' ? historic : null
	}));
	const chosen =
		options.find((o) => o.basis === basis && o.available) ?? options.find((o) => o.available)!;
	return {
		basis: chosen.basis,
		hasEnd: withdrawalStart(s.sections, s.target) !== null,
		plan: withdrawalPlan(
			s.sections,
			s.target,
			s.inflows,
			taxSettingsOf(s.account),
			monthOfDate(now),
			assumptions,
			chosen.basis,
			latest,
			historic
		),
		options
	};
}

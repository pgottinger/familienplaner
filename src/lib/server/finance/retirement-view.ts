/**
 * Fertig gerechnete Sicht der Rente (Issue #153): Bedarf aus dem Jahresplan, Einnahmen
 * aus Renten und Konten, Zeitabschnitte, Saldo und Vermögensverlauf, je Szenario. Für Seiten und Export gemeinsam.
 * Alle Beträge in Cent je Monat und heutiger Kaufkraft, wenn nichts anderes dabeisteht.
 */
import type { Db } from '../auth/db-type.ts';
import type { AccountKind } from '../../finance/accounts.ts';
import type { IncomeTax } from '../../finance/deductions.ts';
import { selfPaidHealth } from '../../finance/deductions.ts';
import { formatEuro } from '../../finance/money.ts';
import { addMonths, ALL_MONTHS, monthOfDate, monthRange } from '../../finance/months.ts';
import { isActive, itemAmount, monthlyShare, plannedInflow } from '../../finance/plan.ts';
import {
	ageOptions,
	coverGap,
	type GapPot,
	growth,
	mainPhase,
	monthAtAge,
	monthsBetween,
	needAt,
	needLines,
	NO_WHAT_IF,
	parseWhatIf,
	phases,
	remainingCapital,
	reserveShares,
	retirementSpan,
	sharesAt,
	startAdjustment,
	statutoryPension,
	toReal,
	wealthMonths,
	withdrawal,
	type AgeOptions,
	type NeedCost,
	type NeedLine,
	type Phase,
	type PlanCost,
	type RetirementIncome,
	type RetirementInput,
	type Scenario,
	type WhatIf
} from '../../finance/retirement.ts';
import {
	ageLimits,
	monthlyAdjustment,
	standardMonthOf,
	taxableShare,
	yieldShare,
	type AgeLimits,
	type RetirementRules
} from '../../finance/retirement-rules.ts';
import { plannedContributions } from '../../finance/withdrawal.ts';
import {
	plannedRates,
	projectCurve,
	sectionAt,
	sortSections,
	targetCurve,
	type SavingsSection
} from '../../finance/savings.ts';
import { listPersons } from '../auth/persons.ts';
import { listCategories } from './categories.ts';
import { loadLoanViews, type LoanView } from './loan-view.ts';
import { loadPlanData, type PlanData } from './pension-view.ts';
import { listItems, listVersions } from './plans.ts';
import {
	getRetirementSettings,
	listAccountChoices,
	listItemRules,
	listRetirementExtras,
	listRetirementIncomes,
	listRetirementPersons,
	type RetirementExtra,
	type RetirementIncomeRow,
	type RetirementPersonRow,
	type RetirementSettings
} from './retirement.ts';
import { listRuleVersions, ruleVersionFor, type RuleVersion } from './retirement-rules.ts';
import { loadSavings, type AccountSavings } from './savings-view.ts';

/** Kontoarten, die als Vermögen für die Rente in Frage kommen. */
const ASSET_KINDS: readonly AccountKind[] = [
	'savings',
	'fixed',
	'depot',
	'building_savings',
	'vl',
	'pension'
];

/** Kontoarten mit Wertpapieren: Ihre Rendite hängt vom Szenario ab. */
const INVESTED_KINDS: readonly AccountKind[] = ['depot', 'pension'];

/** So alt darf eine Renteninformation sein, bevor die Seite an eine neue erinnert. */
export const STATEMENT_MAX_MONTHS = 18;

export interface PersonView extends RetirementPersonRow {
	start: string;
	standardMonth: string;
	/** Regelaltersgrenze und frühester Beginn nach den Regelwerten. */
	limits: AgeLimits;
	/** Abschlag (negativ) oder Zuschlag der gesetzlichen Rente als Anteil. */
	adjustment: number;
	/** Erster Monat ohne Arbeit; vor `start`, wenn die Rente erst später beginnt. */
	stop: string;
}

/** Zeit zwischen Aufhören und Rente; Summen in heutiger Kaufkraft. */
export interface GapView {
	months: number;
	needCents: number;
	/** Selbst gezahlte Kranken- und Pflegeversicherung. */
	healthCents: number;
	savingCents: number;
	/** Gehalt der anderen Person und laufende Renten nach Abzügen, höchstens so viel wie nötig. */
	incomeCents: number;
	/** Aus dem Vermögen nötig. */
	totalCents: number;
	/** Davon nicht durch Vermögen (ohne Notgroschen und Altersvorsorge) gedeckt. */
	uncoveredCents: number;
	/** Wer in der Zeit arbeitet, ohne dass ein Nettogehalt eingetragen ist. */
	salaryMissing: string[];
}

export interface IncomeView {
	row: RetirementIncomeRow;
	/** Erster Monat der Zahlung. */
	from: string;
	/** Brutto im ersten Monat; bei einmaliger Auszahlung der ganze Betrag. */
	grossCents: number;
	/** Abschlag oder Zuschlag der gesetzlichen Rente, sonst 0. */
	adjustment: number;
	/** Besteuerung und steuerpflichtiger Anteil in Tausendstel Prozent. */
	tax: IncomeTax;
	taxShareMilliPct: number;
	/** Renteninformation älter als {@link STATEMENT_MAX_MONTHS} Monate. */
	outdated: boolean;
}

export interface AssetView {
	id: string;
	name: string;
	kind: AccountKind;
	ownerName: string | null;
	included: boolean;
	/** Vermögen, wenn die letzte Person in Rente geht: heutige Kaufkraft und Euro des Jahres. */
	capitalCents: number;
	nominalCents: number;
	/** Rendite, mit der das Konto bis dahin wächst (Sparplan, sonst Einstellungen). */
	returnMilliPct: number;
	/** Laufende Sparrate im Monat (Plan oder Sparplan), nominal. */
	rateCents: number;
	/** Anteil der Kursgewinne am Vermögen bei Rentenbeginn (0 bis 1), nur Depots. */
	gainShare: number;
}

/** Entnahme aus einem Konto oder einer einmaligen Auszahlung. */
export interface DrawView {
	id: string;
	name: string;
	group: 'assets' | 'pension_account';
	/** Davon bleibt als Notgroschen übrig. */
	reserveCents: number;
	/** Monatlich, steigt mit der Inflation. */
	drawCents: number;
	/** Monatlich, wenn der Betrag nie steigt (ohne Inflationsausgleich); nur zum Vergleich. */
	flatCents: number;
}

/** Vermögen am Anfang eines Monats, heutige Kaufkraft, mit Notgroschen und Altersvorsorge. */
export interface WealthPoint {
	month: string;
	cents: number;
}

export interface LoanEndView {
	name: string;
	/** Letzte Rate; null = nicht berechenbar. */
	end: string | null;
	/** Restschuld, wenn die letzte Person in Rente geht (nominal). */
	residualCents: number;
}

export interface NeedCostLine {
	id: string;
	name: string;
	cents: number;
	hint: string;
}

export interface RetirementView {
	now: string;
	/** Einstellungen; die Annahmen sind die des gerechneten Szenarios. */
	settings: RetirementSettings;
	persons: PersonView[];
	first: string;
	last: string;
	/** Bis zu diesem Monat reicht das Vermögen beim Verzehr (einschließlich). */
	consumeUntil: string;
	/** Dasselbe für Altersvorsorgekonten. */
	pensionUntil: string;
	planName: string | null;
	lines: NeedLine[];
	extras: RetirementExtra[];
	/** Bedarf aus den Einstellungen: Instandhaltung, Miete, private Krankenversicherung. */
	settingCosts: NeedCostLine[];
	/** Bedarf im ersten Monat, in dem alle in Rente sind. */
	needCents: number;
	incomes: IncomeView[];
	assets: AssetView[];
	/** Frei verfügbares Vermögen bei Rentenbeginn (ohne Altersvorsorge und Notgroschen). */
	assetsCents: number;
	assetsDrawCents: number;
	draws: DrawView[];
	/** Ab diesem Monat wird das Vermögen ausgezahlt (Rente der letzten Person, frühestens heute). */
	drawFrom: string;
	/** Alles Vermögen in diesem Monat: heutige Kaufkraft und Euro des Jahres. */
	wealthCents: number;
	wealthNominalCents: number;
	wealth: WealthPoint[];
	/** Rendite der Depots und Altersvorsorge bis zur Rente, kleinste und größte. */
	returnRange: [number, number];
	loans: LoanEndView[];
	phases: Phase[];
	main: Phase;
	/** Nur beim Ausprobieren von „früher aufhören“ (Stufe 3). */
	gap: GapView | null;
	/** Regelwerte, mit denen die Abzüge gerechnet sind. */
	rules: RuleVersion;
}

/** Schlüssel und Namen aller Posten des geltenden Plans (für die erste Einrichtung). */
export function planCosts(
	db: Db,
	now = new Date(),
	loans: LoanView[] = loadLoanViews(db, now)
): { planName: string | null; costs: PlanCost[] } {
	const versions = listVersions(db, now);
	const version = versions.find((v) => v.state.status === 'current') ?? versions[0];
	if (!version) return { planName: null, costs: [] };
	const month = monthOfDate(now);
	const categories = new Map(listCategories(db).map((c) => [c.id, c]));
	const ends = new Map(
		loans.map((v) => [v.loan.id, v.plan.ok ? (v.plan.rows.at(-1)?.month ?? null) : null])
	);
	const costs = listItems(db, version.id)
		.filter((i) => i.kind !== 'income' && (!i.validTo || i.validTo >= month))
		.sort((a, b) => a.position - b.position)
		.map((i): PlanCost => {
			const category = categories.get(i.categoryId);
			return {
				name: i.name,
				transfer: i.kind === 'transfer',
				category: category?.name ?? '',
				saving: category?.stage === 'saving',
				cents: monthlyShare(itemAmount(i), i.basis),
				validTo: i.validTo,
				...(i.loanId && ends.has(i.loanId) ? { loanEnd: ends.get(i.loanId)! } : {})
			};
		});
	return { planName: version.name, costs };
}

/** Nettogehalt je Person als Vorschlag: Einnahmen im geltenden Plan mit ihrem Namen. */
export function salarySuggestions(
	db: Db,
	names: { id: string; name: string }[],
	now = new Date()
): Map<string, number> {
	const versions = listVersions(db, now);
	const version = versions.find((v) => v.state.status === 'current') ?? versions[0];
	const month = monthOfDate(now);
	const incomes = version
		? listItems(db, version.id).filter((i) => i.kind === 'income' && isActive(i, month))
		: [];
	const words = (s: string) => s.toLocaleLowerCase('de-DE').split(/[^\p{L}\d]+/u);
	return new Map(
		names.map((p) => [
			p.id,
			incomes
				.filter((i) => words(i.name).includes(p.name.toLocaleLowerCase('de-DE')))
				.reduce((s, i) => s + monthlyShare(itemAmount(i), i.basis), 0)
		])
	);
}

/** Personen mit Rentenbeginn; Ausprobiertes gilt nur für alle, die noch nicht in Rente sind. */
function personViews(
	rows: RetirementPersonRow[],
	now: string,
	whatIf: WhatIf,
	rules: RetirementRules,
	reform: boolean
): PersonView[] {
	return rows.map((p) => {
		const planned = monthAtAge(p.birthDate, p.retireAgeMonths);
		const tried =
			planned > now && (whatIf.personId === null || whatIf.personId === p.personId) ? whatIf : null;
		const retireAgeMonths =
			tried && tried.ageYears !== null ? tried.ageYears * 12 : p.retireAgeMonths;
		const start = monthAtAge(p.birthDate, retireAgeMonths);
		const stop =
			tried && tried.stopYears !== null ? monthAtAge(p.birthDate, tried.stopYears * 12) : start;
		const standardMonth = standardMonthOf(p.birthDate, rules, reform);
		return {
			...p,
			retireAgeMonths,
			start,
			stop: stop < start ? stop : start,
			standardMonth,
			adjustment: startAdjustment(
				standardMonth,
				start,
				monthlyAdjustment(p.birthDate, start, rules, reform)
			),
			limits: ageLimits(p.birthDate, rules, reform)
		};
	});
}

/** Zusätzliches Sparen ab nächstem Monat bis `to`, angelegt mit der Rendite ohne Sparplan. */
function extraSavings(rateCents: number, now: string, to: string, returnMilliPct: number) {
	if (rateCents <= 0 || to <= now) return null;
	const section: SavingsSection = {
		fromMonth: now,
		startCents: null,
		rateCents,
		rateMonths: ALL_MONTHS,
		returnMilliPct,
		targetCents: null,
		targetMonth: null
	};
	const curve = projectCurve([section], { month: now, cents: 0 }, to);
	const byMonth = new Map(curve.map((p) => [p.month, p.cents]));
	return {
		cents: curve.at(-1)?.cents ?? 0,
		paidCents: rateCents * curve.length,
		centsAt: (month: string) => byMonth.get(month) ?? 0
	};
}

interface Projection {
	/** Stand am Ende von `to`. */
	cents: number;
	/** Stand am Ende eines Monats bis `to`. */
	centsAt: (month: string) => number;
	rateAt: (month: string) => number;
	returnMilliPct: number;
	/** Eingezahltes Geld am Ende von `to` (Einstand). */
	paidCents: number;
}

/**
 * Vermögen eines Kontos (nominal) am Ende von `to`: ab dem letzten Stand mit den Raten des
 * Sparplans bzw. ohne Sparplan mit den Eingängen laut Plan, dazu erwartete Zulagen. Es gilt die
 * Rendite des Sparplans (wie auf der Kontoseite); Depots und Altersvorsorge ohne Sparplan
 * rechnen mit der aus den Einstellungen, andere Konten ohne Sparplan ohne Zinsen. `shift`
 * verschiebt die Rendite aus Sparplänen von Depots und Altersvorsorge um den Abstand des
 * Szenarios zum mittleren (nicht unter 0); Zinsen auf Sparkonten bleiben gleich.
 *
 * Einstand: Einzahlungen laut Sparplan bis zum letzten Stand, höchstens dieser Stand, dazu alles
 * danach. Ohne Sparplan bis dahin ist der Wertzuwachs unbekannt, dann zählt der ganze Stand.
 */
function projectAccount(
	s: AccountSavings,
	plan: PlanData,
	now: string,
	to: string,
	returnBefore: number,
	shift: number
): Projection {
	const invested = INVESTED_KINDS.includes(s.account.kind);
	// Vermögenswirksame Leistungen: ab der Ruhezeit keine Eingänge mehr (Issue #175).
	const inflow = (months: string[]) =>
		plannedInflow(plan.versions, plan.items, s.account.id, months).perMonth.map((c, k) =>
			s.vl && months[k] >= s.vl.restFrom ? 0 : c
		);
	const hasPlan = s.sections.length > 0;
	const rateAt = (month: string) =>
		hasPlan ? plannedRates(s.sections, [month]).totalCents : inflow([month])[0];
	const shifted = (pct: number) =>
		invested && shift ? Math.max(Math.min(0, pct), pct + shift) : pct;
	const own = s.sections.map((x) => ({ ...x, returnMilliPct: shifted(x.returnMilliPct) }));
	const returnMilliPct = hasPlan
		? (sectionAt(own, now) ?? sortSections(own)[0]).returnMilliPct
		: invested
			? returnBefore
			: 0;
	const done = (
		curve: { month: string; cents: number; rate: number; extra: number }[],
		before: number,
		paidBefore: number
	): Projection => {
		const byMonth = new Map(curve.map((p) => [p.month, p.cents]));
		return {
			cents: curve.at(-1)?.cents ?? before,
			centsAt: (month) => byMonth.get(month) ?? before,
			rateAt,
			returnMilliPct,
			paidCents: paidBefore + curve.reduce((sum, p) => sum + p.rate + p.extra, 0)
		};
	};
	const latest = s.latest
		? { month: s.latest.month, date: s.latest.date, cents: s.latest.balanceCents }
		: null;
	if (hasPlan && !latest) {
		return {
			...done(targetCurve(own, to, s.inflows), 0, 0),
			paidCents: plannedContributions(own, to, s.inflows)
		};
	}
	const from: { month: string; date?: string; cents: number } = latest ?? {
		month: addMonths(now, -1),
		cents: 0
	};
	const planned = hasPlan ? plannedContributions(own, from.month, s.inflows) : 0;
	const paid = planned > 0 ? Math.min(planned, from.cents) : from.cents;
	if (to <= from.month) return done([], from.cents, paid);
	const months = monthRange(addMonths(from.month, 1), to);
	const extras = new Map(s.inflows);
	let sections: SavingsSection[] = own;
	if (!hasPlan) {
		sections = [
			{
				// Ab dem Monat des Stands, damit auch dessen restliche Tage Rendite bringen.
				fromMonth: from.month,
				startCents: null,
				rateCents: 0,
				rateMonths: 0,
				returnMilliPct,
				targetCents: null,
				targetMonth: null
			}
		];
		inflow(months).forEach((c, k) => extras.set(months[k], (extras.get(months[k]) ?? 0) + c));
	}
	return done(projectCurve(sections, from, to, extras), from.cents, paid);
}

/** Wie {@link projectAccount}, aber ab dem Monat `stop` ohne Raten, nur noch mit Rendite. */
function projectUntil(stop: string, to: string, project: (to: string) => Projection): Projection {
	const end = addMonths(stop, -1);
	if (end >= to) return project(to);
	const p = project(end);
	const section: SavingsSection = {
		fromMonth: stop,
		startCents: null,
		rateCents: 0,
		rateMonths: 0,
		returnMilliPct: p.returnMilliPct,
		targetCents: null,
		targetMonth: null
	};
	const curve = projectCurve([section], { month: end, cents: p.cents }, to);
	const byMonth = new Map(curve.map((x) => [x.month, x.cents]));
	return {
		...p,
		cents: curve.at(-1)?.cents ?? p.cents,
		centsAt: (month) => byMonth.get(month) ?? p.centsAt(month),
		rateAt: (month) => (month <= end ? p.rateAt(month) : 0)
	};
}

/** Übliche Besteuerung je Art: private Renten mit dem Ertragsanteil, alles andere ganz. */
export const DEFAULT_TAX: Record<RetirementIncomeRow['kind'], IncomeTax> = {
	statutory: 'cohort',
	company: 'full',
	private: 'yield',
	other: 'full'
};

function taxOf(row: RetirementIncomeRow, birthDate: string, from: string, r: RetirementRules) {
	const tax = row.tax ?? DEFAULT_TAX[row.kind];
	const age = Math.floor(monthsBetween(monthAtAge(birthDate, 0), from) / 12);
	const taxShareMilliPct =
		tax === 'cohort'
			? taxableShare(Number(from.slice(0, 4)), r)
			: tax === 'yield'
				? yieldShare(Math.max(0, age))
				: tax === 'full'
					? 100_000
					: 0;
	return { tax, taxShareMilliPct };
}

function incomeView(
	row: RetirementIncomeRow,
	p: PersonView,
	settings: RetirementSettings,
	now: string,
	rules: RetirementRules
): IncomeView {
	const inflation = settings.inflationMilliPct;
	if (row.kind === 'statutory') {
		const stated = (row.statedOn ?? now).slice(0, 7);
		const r = statutoryPension({
			amountCents: row.amountCents,
			reachedCents: row.reachedCents ?? row.amountCents,
			statedMonth: stated,
			standardMonth: p.standardMonth,
			startMonth: p.start,
			stopMonth: p.stop,
			...monthlyAdjustment(p.birthDate, p.start, rules, settings.reform)
		});
		const nominal =
			r.cents * growth(settings.pensionGrowthMilliPct, monthsBetween(stated, p.start));
		return {
			row,
			from: p.start,
			grossCents: Math.round(toReal(nominal, p.start, now, inflation)),
			adjustment: r.adjustment,
			...taxOf(row, p.birthDate, p.start, rules),
			outdated: monthsBetween(stated, now) > STATEMENT_MAX_MONTHS
		};
	}
	const from = row.fromMonth ?? p.start;
	return {
		row,
		from,
		grossCents: Math.round(
			row.valueBasis === 'today' ? row.amountCents : toReal(row.amountCents, from, now, inflation)
		),
		adjustment: 0,
		...taxOf(row, p.birthDate, from, rules),
		outdated: false
	};
}

/**
 * Einmalige Auszahlung auf einen Monat umgerechnet (Rendite über der Inflation): nach der
 * Auszahlung verzinst wie in der Sparphase, davor mit der Rendite in der Rente abgezinst.
 */
function lumpAt(i: IncomeView, month: string, s: RetirementSettings): number {
	const t = monthsBetween(i.from, month);
	const yearly = t > 0 ? s.returnBeforeMilliPct : s.returnAfterMilliPct;
	return (i.grossCents * growth(yearly, t)) / growth(s.inflationMilliPct, t);
}

/** Alles aus der Datenbank, was für jedes Szenario gleich ist. */
export function loadSource(db: Db, date: Date) {
	const settings = getRetirementSettings(db);
	const persons = listRetirementPersons(db);
	if (!settings || !persons.length) return null;
	const plan = loadPlanData(db, date);
	const loanViews = loadLoanViews(db, date);
	return {
		now: monthOfDate(date),
		settings,
		persons,
		plan,
		loanViews,
		...planCosts(db, date, loanViews),
		rules: listItemRules(db),
		extras: listRetirementExtras(db),
		incomeRows: listRetirementIncomes(db),
		ruleVersion: ruleVersionFor(listRuleVersions(db), Number(monthOfDate(date).slice(0, 4))),
		roles: new Map(listPersons(db).map((p) => [p.id, p])),
		choices: listAccountChoices(db),
		savings: loadSavings(db, date, plan).filter(
			(s) => !s.account.archivedAt && ASSET_KINDS.includes(s.account.kind)
		)
	};
}
export type RetirementSource = NonNullable<ReturnType<typeof loadSource>>;

/** Rente im mittleren Szenario; null, solange Einstellungen oder Personen fehlen. */
export function loadRetirement(db: Db, date = new Date()): RetirementView | null {
	const source = loadSource(db, date);
	return source && calculate(source, 'middle', NO_WHAT_IF);
}

/** Alle Szenarien, auf Wunsch mit ausprobiertem Rentenalter und mehr Sparen (Stufe 2). */
export interface RetirementScenarios extends Record<Scenario, RetirementView> {
	/** Mittleres Szenario wie gespeichert; gleich `middle`, wenn nichts ausprobiert wird. */
	planned: RetirementView;
	options: AgeOptions;
	whatIf: WhatIf;
}

/** Szenarien rechnen, ohne etwas zu speichern; `params` wie in {@link parseWhatIf}. */
export function loadRetirementScenarios(
	db: Db,
	date = new Date(),
	params = new URLSearchParams()
): RetirementScenarios | null {
	const source = loadSource(db, date);
	if (!source) return null;
	const planned = calculate(source, 'middle', NO_WHAT_IF);
	const options = ageOptions(planned.persons, planned.now);
	const whatIf = parseWhatIf(params, options);
	const trying = whatIf.ageYears !== null || whatIf.extraCents > 0;
	return {
		cautious: calculate(source, 'cautious', whatIf),
		middle: trying ? calculate(source, 'middle', whatIf) : planned,
		optimistic: calculate(source, 'optimistic', whatIf),
		planned,
		options,
		whatIf
	};
}

interface GapMonth {
	month: string;
	needCents: number;
	healthCents: number;
	savingCents: number;
	incomeCents: number;
	shortCents: number;
}

/** Monate, in denen jemand nicht mehr arbeitet, aber noch keine Rente bekommt. */
function gapMonths(input: RetirementInput, persons: PersonView[]): GapMonth[] {
	const waiting = persons.filter((p) => p.stop < p.start);
	if (!waiting.length) return [];
	const { now, inflation, rules } = input;
	const from = waiting.map((p) => p.stop).sort()[0];
	const to = addMonths(waiting.map((p) => p.start).sort()[waiting.length - 1], -1);
	return monthRange(from, to).flatMap((month) => {
		const idle = waiting.filter((p) => p.stop <= month && month < p.start);
		if (!idle.length) return [];
		const t = monthsBetween(now, month);
		const needCents = needAt(input.costs, month, now, inflation);
		const healthCents = idle.reduce(
			(s, p) =>
				s +
				(p.insurance === 'private'
					? Math.round(
							(p.insuranceCents * growth(p.insuranceGrowthMilliPct, t)) / growth(inflation, t)
						)
					: selfPaidHealth(rules)),
			0
		);
		const savingCents = Math.round(toReal(input.savingAt(month), month, now, inflation));
		const working = persons.filter((p) => month < p.stop);
		const incomes = sharesAt(
			{
				...input,
				persons: input.persons.map((p) =>
					idle.some((x) => x.personId === p.id) ? { ...p, salaryCents: 0 } : p
				)
			},
			month
		);
		const available =
			incomes.reduce((s, i) => s + i.netCents, 0) +
			working.reduce((s, p) => s + (p.salaryCents ?? 0), 0);
		const costCents = needCents + healthCents + savingCents;
		// Überschüsse einzelner Monate gleichen andere nicht aus: Es zählt nur, was gebraucht wird.
		const incomeCents = Math.min(costCents, Math.max(0, available));
		const shortCents = costCents - incomeCents;
		return [{ month, needCents, healthCents, savingCents, incomeCents, shortCents }];
	});
}

function gapView(months: GapMonth[], uncoveredCents: number, persons: PersonView[]): GapView {
	const sum = (key: Exclude<keyof GapMonth, 'month'>) => months.reduce((s, m) => s + m[key], 0);
	return {
		months: months.length,
		needCents: sum('needCents'),
		healthCents: sum('healthCents'),
		savingCents: sum('savingCents'),
		incomeCents: sum('incomeCents'),
		totalCents: sum('shortCents'),
		uncoveredCents,
		salaryMissing: persons
			.filter((p) => p.salaryCents === null && months.some((m) => m.month < p.stop))
			.map((p) => p.name)
	};
}

/** Eine Rechnung für ein Szenario. */
export function calculate(
	source: RetirementSource,
	scenario: Scenario,
	whatIf: WhatIf
): RetirementView {
	const { now, plan, loanViews, planName, extras } = source;
	const saved = source.settings;
	const { rules } = source.ruleVersion;
	const settings: RetirementSettings =
		scenario === 'middle' ? saved : { ...saved, ...saved.scenarios[scenario] };
	const shift = settings.returnBeforeMilliPct - saved.returnBeforeMilliPct;
	const persons = personViews(source.persons, now, whatIf, rules, saved.reform);
	const inflation = settings.inflationMilliPct;
	const { first, last } = retirementSpan(persons);
	const youngest = persons.map((p) => p.birthDate).sort()[persons.length - 1];
	const untilAge = (years: number) => addMonths(monthAtAge(youngest, years * 12), -1);
	const consumeUntil = untilAge(settings.consumeUntilAge);
	const pensionUntil = untilAge(settings.pensionUntilAge);

	// Bedarf
	const lines = needLines(source.costs, source.rules, last, settings.housing);
	const costs: NeedCost[] = lines
		.filter((l) => l.state === 'keep')
		.map((l) => ({ cents: l.cents, growthMilliPct: null, from: null, until: l.until }));
	extras.forEach((e) =>
		costs.push({ cents: e.amountCents, growthMilliPct: null, from: null, until: null })
	);
	const settingCosts: NeedCostLine[] = [];
	const addCost = (id: string, name: string, hint: string, cost: NeedCost) => {
		if (cost.cents <= 0) return;
		costs.push(cost);
		settingCosts.push({ id, name, hint, cents: needAt([cost], last, now, inflation) });
	};
	if (settings.housing === 'rent') {
		addCost('rent', 'Miete', 'mit eigener Steigerung', {
			cents: settings.rentCents,
			growthMilliPct: settings.rentGrowthMilliPct,
			from: null,
			until: null
		});
	} else {
		addCost('maintenance', 'Instandhaltung', 'aus den Einstellungen', {
			cents: settings.maintenanceCents,
			growthMilliPct: null,
			from: null,
			until: null
		});
	}
	for (const p of persons.filter((x) => x.insurance === 'private')) {
		addCost(
			`insurance-${p.personId}`,
			`Private Krankenversicherung ${p.name}`,
			'mit eigener Steigerung, nach Zuschuss',
			{
				cents: p.insuranceCents - p.insuranceSubsidyCents,
				growthMilliPct: p.insuranceGrowthMilliPct,
				from: p.start,
				until: null
			}
		);
	}

	// Einnahmen
	const byPerson = new Map(persons.map((p) => [p.personId, p]));
	const incomes = source.incomeRows.flatMap((row) => {
		const p = byPerson.get(row.personId);
		return p ? [incomeView(row, p, settings, now, rules)] : [];
	});

	// Vermögen
	const { roles, choices } = source;
	// Sind schon alle in Rente, beginnt die Entnahme heute.
	const drawFrom = last < now ? now : last;
	const end = addMonths(drawFrom, -1);
	const lastStop = persons.map((p) => p.stop).sort()[persons.length - 1];
	const projected = source.savings.map((s) => {
		const owner = s.account.ownerPersonId ? roles.get(s.account.ownerPersonId) : undefined;
		const r = projectUntil(lastStop, end, (to) =>
			projectAccount(s, plan, now, to, settings.returnBeforeMilliPct, shift)
		);
		const view: AssetView = {
			id: s.account.id,
			name: s.account.name,
			kind: s.account.kind,
			ownerName: owner?.name ?? null,
			included: choices.get(s.account.id) ?? owner?.role !== 'child',
			capitalCents: Math.round(Math.max(0, toReal(r.cents, drawFrom, now, inflation))),
			nominalCents: Math.max(0, r.cents),
			returnMilliPct: r.returnMilliPct,
			rateCents: r.rateAt(now) || r.rateAt(addMonths(now, 1)),
			gainShare:
				s.account.kind === 'depot' && r.cents > 0 ? Math.max(0, 1 - r.paidCents / r.cents) : 0
		};
		return {
			view,
			rateAt: r.rateAt,
			centsAt: r.centsAt,
			ownerPersonId: s.account.ownerPersonId,
			exemptionBp: s.account.kind === 'depot' ? s.account.partialExemptionBp : 0
		};
	});
	const counted = projected.filter((p) => p.view.included);
	// Der Notgroschen kommt zuerst von Sparkonten, dann von Depots und Auszahlungen.
	const reserveOrder: AccountKind[] = ['savings', 'fixed', 'building_savings', 'vl', 'depot'];
	const free = counted
		.filter((p) => p.view.kind !== 'pension')
		.map(({ view }) => ({
			id: view.id,
			name: view.name,
			kind: view.kind,
			cents: view.capitalCents,
			returnMilliPct: view.returnMilliPct,
			from: null
		}))
		.sort((a, b) => reserveOrder.indexOf(a.kind) - reserveOrder.indexOf(b.kind));
	const extra = extraSavings(whatIf.extraCents, now, end, settings.returnBeforeMilliPct);
	const potList: (GapPot & { id: string; name: string })[] = [
		...free,
		...(extra
			? [
					{
						id: 'whatif',
						name: `${formatEuro(whatIf.extraCents, { whole: true })} mehr sparen`,
						cents: toReal(extra.cents, drawFrom, now, inflation),
						returnMilliPct: settings.returnBeforeMilliPct,
						from: null
					}
				]
			: []),
		...incomes
			.filter((i) => i.row.payout === 'once')
			.map((i) => ({
				id: i.row.id,
				name: i.row.name,
				cents: lumpAt(i, drawFrom, settings),
				returnMilliPct: settings.returnBeforeMilliPct,
				from: i.from
			}))
	];
	const reserved = reserveShares(
		potList.map((p) => p.cents),
		settings.reserveCents
	);

	const several = persons.length > 1;
	const list: RetirementIncome[] = incomes
		.filter((i) => i.row.payout === 'monthly')
		.map((i) => ({
			id: i.row.id,
			personId: i.row.personId,
			label: several ? `${i.row.name} ${byPerson.get(i.row.personId)!.name}` : i.row.name,
			group: i.row.kind,
			from: i.from,
			grossCents: i.grossCents,
			growthMilliPct:
				i.row.kind === 'statutory' ? settings.pensionGrowthMilliPct : i.row.growthMilliPct,
			tax: i.tax,
			taxShareMilliPct: i.taxShareMilliPct,
			gainShare: 0,
			exemptionBp: 0
		}));
	const input: RetirementInput = {
		now,
		inflation,
		persons: persons.map((p) => ({
			...p,
			id: p.personId,
			premiumCents: p.insuranceCents - p.insuranceSubsidyCents,
			premiumGrowthMilliPct: p.insuranceGrowthMilliPct
		})),
		incomes: list,
		costs,
		rules,
		jointTax: settings.jointTax,
		returnAfterMilliPct: settings.returnAfterMilliPct,
		savingAt: (m) =>
			counted.reduce((s, p) => s + p.rateAt(m), 0) + (m > now ? whatIf.extraCents : 0)
	};

	// Früher aufhören: Fehlbeträge bis zur Rente kommen aus dem frei verfügbaren Vermögen.
	const months = gapMonths(input, persons);
	const covered = coverGap(
		potList.map((p, k) => ({ ...p, cents: p.cents - reserved[k] })),
		months.map((m) => ({ month: m.month, cents: m.shortCents })),
		drawFrom,
		inflation
	);
	const pots = potList.map((p, k) =>
		months.length ? { ...p, cents: covered.rest[k] + reserved[k] } : p
	);
	const gap = months.length ? gapView(months, covered.uncoveredCents, persons) : null;
	const assetsCents = Math.round(pots.reduce((s, p, k) => s + p.cents - reserved[k], 0));
	const monthsOf = (group: DrawView['group']): number | null => {
		const [consume, until] =
			group === 'assets'
				? [settings.consume, consumeUntil]
				: [settings.pensionConsume, pensionUntil];
		return consume ? Math.max(0, monthsBetween(drawFrom, until) + 1) : null;
	};
	const drawOf = (
		pot: { id: string; name: string; cents: number },
		group: DrawView['group'],
		reserveCents: number
	): DrawView => {
		const months = monthsOf(group);
		const at = (rise: number) =>
			withdrawal(pot.cents - reserveCents, settings.returnAfterMilliPct, rise, months);
		return {
			id: pot.id,
			name: pot.name,
			group,
			reserveCents: Math.round(reserveCents),
			drawCents: at(inflation),
			flatCents: at(0)
		};
	};
	const draws = [
		...counted
			.filter((p) => p.view.kind === 'pension')
			.map(({ view }) => drawOf({ ...view, cents: view.capitalCents }, 'pension_account', 0)),
		...pots.map((p, k) => drawOf(p, 'assets', reserved[k]))
	];

	// Vermögensverlauf: bis zur Rente aus den Konten, danach abzüglich der Entnahmen
	const lumps = incomes.filter((i) => i.row.payout === 'once');
	const capitalOf = new Map([
		...counted.map(({ view }): [string, number] => [view.id, view.capitalCents]),
		...pots.map((p): [string, number] => [p.id, p.cents])
	]);
	const wealthAt = (month: string): number => {
		if (month < drawFrom) {
			const before = addMonths(month, -1);
			const accounts = counted.reduce((s, p) => s + Math.max(0, p.centsAt(before)), 0);
			return (
				toReal(accounts + (extra?.centsAt(before) ?? 0), month, now, inflation) +
				lumps.reduce((s, i) => s + (i.from <= month ? lumpAt(i, month, settings) : 0), 0)
			);
		}
		const elapsed = monthsBetween(drawFrom, month);
		const rest = draws.reduce(
			(s, d) =>
				s +
				d.reserveCents +
				remainingCapital(
					capitalOf.get(d.id)! - d.reserveCents,
					d.drawCents,
					settings.returnAfterMilliPct,
					inflation,
					elapsed,
					monthsOf(d.group)
				),
			0
		);
		// Spätere Auszahlungen stecken schon in der Entnahme, sind aber noch nicht da.
		return rest - lumps.reduce((s, i) => s + (i.from > month ? lumpAt(i, month, settings) : 0), 0);
	};
	const planEnds = [
		...(settings.consume ? [consumeUntil] : []),
		...(settings.pensionConsume ? [pensionUntil] : [])
	].sort();
	const lastUntil = addMonths(planEnds.at(-1) ?? untilAge(95), 1);
	const wealthEnd = lastUntil > drawFrom ? lastUntil : addMonths(drawFrom, 120);
	const wealth = wealthMonths(now, drawFrom, wealthEnd).map((month) => ({
		month,
		cents: Math.round(Math.max(0, wealthAt(month)))
	}));
	const wealthCents = Math.round(Math.max(0, wealthAt(drawFrom)));
	const returns = counted
		.filter((p) => INVESTED_KINDS.includes(p.view.kind))
		.map((p) => p.view.returnMilliPct);
	if (!returns.length) returns.push(settings.returnBeforeMilliPct);

	// Ergebnis
	// Reicht ein Teil des Vermögens kürzer als der andere, endet seine Entnahme sichtbar im Zeitplan.
	const ends = {
		assets: settings.consume ? consumeUntil : null,
		pension_account: settings.pensionConsume ? pensionUntil : null
	};
	const paying = new Set(draws.filter((d) => d.drawCents > 0).map((d) => d.group));
	const untilOf = (group: DrawView['group']): string | null => {
		const other = group === 'assets' ? 'pension_account' : 'assets';
		const own = ends[group];
		if (!own || !paying.has(other)) return null;
		return ends[other] === null || own < ends[other] ? own : null;
	};
	const accounts = new Map(projected.map((p) => [p.view.id, p]));
	/** Anteil der Gewinne am Topf bei Beginn der Entnahme; Zinsen auf Sparkonten sind versteuert. */
	const gainOf = (id: string): number => {
		const account = accounts.get(id);
		if (account) return account.view.gainShare;
		if (id === 'whatif' && extra?.cents) return Math.max(0, 1 - extra.paidCents / extra.cents);
		const lump = incomes.find((i) => i.row.id === id);
		const since = lump ? monthsBetween(lump.from, drawFrom) : 0;
		return since > 0 ? Math.max(0, 1 - 1 / growth(settings.returnBeforeMilliPct, since)) : 0;
	};
	for (const d of draws.filter((x) => x.drawCents > 0)) {
		const owner = accounts.get(d.id)?.ownerPersonId ?? null;
		list.push({
			id: d.id,
			personId: owner && byPerson.has(owner) ? owner : null,
			label: d.name,
			group: d.group,
			from: drawFrom,
			until: untilOf(d.group),
			grossCents: d.drawCents,
			growthMilliPct: null,
			// Geförderte Altersvorsorge ist ganz steuerpflichtig, aus Depots nur der Gewinn.
			tax: d.group === 'pension_account' ? 'full' : 'capital',
			taxShareMilliPct: 100_000,
			gainShare: d.group === 'pension_account' ? 0 : gainOf(d.id),
			exemptionBp: accounts.get(d.id)?.exemptionBp ?? 0
		});
	}
	const result = phases(input);
	return {
		now,
		settings,
		persons,
		first,
		last,
		consumeUntil,
		pensionUntil,
		planName,
		lines,
		extras,
		settingCosts,
		needCents: needAt(costs, last, now, inflation),
		incomes,
		assets: projected.map((p) => p.view),
		assetsCents,
		assetsDrawCents: draws.filter((d) => d.group === 'assets').reduce((s, d) => s + d.drawCents, 0),
		draws,
		drawFrom,
		wealthCents,
		wealthNominalCents: Math.round(wealthCents * growth(inflation, monthsBetween(now, drawFrom))),
		wealth,
		returnRange: [Math.min(...returns), Math.max(...returns)],
		loans: loanViews.map((v) => ({
			name: v.loan.name,
			end: v.plan.ok ? (v.plan.rows.at(-1)?.month ?? null) : null,
			residualCents: v.plan.rows.findLast((r) => r.month < last)?.residual ?? 0
		})),
		phases: result,
		main: mainPhase(result),
		gap,
		rules: source.ruleVersion
	};
}

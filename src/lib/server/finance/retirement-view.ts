/**
 * Fertig gerechnete Sicht der Rente (Issue #153, Stufe 1): Bedarf aus dem Jahresplan,
 * Einnahmen aus Renten und Konten, Zeitabschnitte und Saldo. Für Seiten und Export gemeinsam.
 * Alle Beträge in Cent je Monat und heutiger Kaufkraft, wenn nichts anderes dabeisteht.
 */
import type { Db } from '../auth/db-type.ts';
import type { AccountKind } from '../../finance/accounts.ts';
import { addMonths, monthOfDate, monthRange } from '../../finance/months.ts';
import { isActive, itemAmount, monthlyShare, plannedInflow } from '../../finance/plan.ts';
import {
	growth,
	mainPhase,
	monthAtAge,
	monthsBetween,
	needAt,
	needLines,
	phases,
	reserveShares,
	retirementSpan,
	standardAgeMonths,
	statutoryPension,
	toReal,
	withdrawal,
	type NeedCost,
	type NeedLine,
	type Phase,
	type PlanCost,
	type RetirementIncome
} from '../../finance/retirement.ts';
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

/** So alt darf eine Renteninformation sein, bevor die Seite an eine neue erinnert. */
export const STATEMENT_MAX_MONTHS = 18;

export interface PersonView extends RetirementPersonRow {
	start: string;
	standardMonth: string;
}

export interface IncomeView {
	row: RetirementIncomeRow;
	/** Erster Monat der Zahlung. */
	from: string;
	/** Brutto im ersten Monat; bei einmaliger Auszahlung der ganze Betrag. */
	grossCents: number;
	/** Abschlag oder Zuschlag der gesetzlichen Rente, sonst 0. */
	adjustment: number;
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
	loans: LoanEndView[];
	phases: Phase[];
	main: Phase;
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

/** So viel ändert sich am Saldo, wenn alle Renditen 1 % im Jahr niedriger sind. */
export function lowerReturnEffect(db: Db, view: RetirementView, date = new Date()): number {
	const low = loadRetirement(db, date, 1000);
	return (low?.main.saldoCents ?? 0) - (view.main.saldoCents ?? 0);
}

function personViews(rows: RetirementPersonRow[]): PersonView[] {
	return rows.map((p) => ({
		...p,
		start: monthAtAge(p.birthDate, p.retireAgeMonths),
		standardMonth: monthAtAge(p.birthDate, standardAgeMonths(Number(p.birthDate.slice(0, 4))))
	}));
}

/**
 * Vermögen eines Kontos (nominal) am Ende von `to`: ab dem letzten Stand mit den Raten des
 * Sparplans bzw. ohne Sparplan mit den Eingängen laut Plan, dazu erwartete Zulagen. Es gilt die
 * Rendite des Sparplans (wie auf der Kontoseite); Depots und Altersvorsorge ohne Sparplan
 * rechnen mit der aus den Einstellungen, andere Konten ohne Sparplan ohne Zinsen.
 */
function projectAccount(
	s: AccountSavings,
	plan: PlanData,
	now: string,
	to: string,
	returnBefore: number,
	lower: (milliPct: number) => number
): { cents: number; rateAt: (month: string) => number; returnMilliPct: number } {
	const invested = s.account.kind === 'depot' || s.account.kind === 'pension';
	// Vermögenswirksame Leistungen: ab der Ruhezeit keine Eingänge mehr (Issue #175).
	const inflow = (months: string[]) =>
		plannedInflow(plan.versions, plan.items, s.account.id, months).perMonth.map((c, k) =>
			s.vl && months[k] >= s.vl.restFrom ? 0 : c
		);
	const hasPlan = s.sections.length > 0;
	const rateAt = (month: string) =>
		hasPlan ? plannedRates(s.sections, [month]).totalCents : inflow([month])[0];
	const own = s.sections.map((x) => ({ ...x, returnMilliPct: lower(x.returnMilliPct) }));
	const returnMilliPct = hasPlan
		? (sectionAt(own, now) ?? sortSections(own)[0]).returnMilliPct
		: invested
			? returnBefore
			: 0;
	const done = (cents: number) => ({ cents, rateAt, returnMilliPct });
	const latest = s.latest ? { month: s.latest.month, cents: s.latest.balanceCents } : null;
	if (hasPlan && !latest) return done(targetCurve(own, to, s.inflows).at(-1)?.cents ?? 0);
	const from = latest ?? { month: addMonths(now, -1), cents: 0 };
	if (to <= from.month) return done(from.cents);
	const months = monthRange(addMonths(from.month, 1), to);
	const extras = new Map(s.inflows);
	let sections: SavingsSection[] = own;
	if (!hasPlan) {
		sections = [
			{
				fromMonth: months[0],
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
	return done(projectCurve(sections, from, to, extras).at(-1)?.cents ?? from.cents);
}

function incomeView(
	row: RetirementIncomeRow,
	p: PersonView,
	settings: RetirementSettings,
	now: string
): IncomeView {
	const inflation = settings.inflationMilliPct;
	if (row.kind === 'statutory') {
		const stated = (row.statedOn ?? now).slice(0, 7);
		const r = statutoryPension({
			amountCents: row.amountCents,
			reachedCents: row.reachedCents ?? row.amountCents,
			statedMonth: stated,
			standardMonth: p.standardMonth,
			startMonth: p.start
		});
		const nominal =
			r.cents * growth(settings.pensionGrowthMilliPct, monthsBetween(stated, p.start));
		return {
			row,
			from: p.start,
			grossCents: Math.round(toReal(nominal, p.start, now, inflation)),
			adjustment: r.adjustment,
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
		outdated: false
	};
}

/** Einmalige Auszahlung auf den Beginn der Entnahme umgerechnet (Rendite über der Inflation). */
function lumpAt(i: IncomeView, drawFrom: string, s: RetirementSettings): number {
	const t = monthsBetween(i.from, drawFrom);
	const yearly = t > 0 ? s.returnBeforeMilliPct : s.returnAfterMilliPct;
	return (i.grossCents * growth(yearly, t)) / growth(s.inflationMilliPct, t);
}

/**
 * Rente berechnen; null, solange Einstellungen oder Personen fehlen. `lowerMilliPct` rechnet
 * mit entsprechend niedrigeren Renditen (nie unter 0), ohne etwas zu speichern.
 */
export function loadRetirement(
	db: Db,
	date = new Date(),
	lowerMilliPct = 0
): RetirementView | null {
	const saved = getRetirementSettings(db);
	const lower = (pct: number) => (lowerMilliPct ? Math.max(0, pct - lowerMilliPct) : pct);
	const settings = saved && {
		...saved,
		returnBeforeMilliPct: lower(saved.returnBeforeMilliPct),
		returnAfterMilliPct: lower(saved.returnAfterMilliPct)
	};
	const persons = personViews(listRetirementPersons(db));
	if (!settings || !persons.length) return null;
	const now = monthOfDate(date);
	const inflation = settings.inflationMilliPct;
	const { first, last } = retirementSpan(persons);
	const youngest = persons.map((p) => p.birthDate).sort()[persons.length - 1];
	const untilAge = (years: number) => addMonths(monthAtAge(youngest, years * 12), -1);
	const consumeUntil = untilAge(settings.consumeUntilAge);
	const pensionUntil = untilAge(settings.pensionUntilAge);

	// Bedarf
	const loanViews = loadLoanViews(db, date);
	const { planName, costs: planned } = planCosts(db, date, loanViews);
	const lines = needLines(planned, listItemRules(db), last, settings.housing);
	const extras = listRetirementExtras(db);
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
	const incomes = listRetirementIncomes(db).flatMap((row) => {
		const p = byPerson.get(row.personId);
		return p ? [incomeView(row, p, settings, now)] : [];
	});

	// Vermögen
	const plan = loadPlanData(db, date);
	const roles = new Map(listPersons(db).map((p) => [p.id, p]));
	const choices = listAccountChoices(db);
	// Sind schon alle in Rente, beginnt die Entnahme heute.
	const drawFrom = last < now ? now : last;
	const end = addMonths(drawFrom, -1);
	const projected = loadSavings(db, date, plan)
		.filter((s) => !s.account.archivedAt && ASSET_KINDS.includes(s.account.kind))
		.map((s) => {
			const owner = s.account.ownerPersonId ? roles.get(s.account.ownerPersonId) : undefined;
			const r = projectAccount(s, plan, now, end, settings.returnBeforeMilliPct, lower);
			const view: AssetView = {
				id: s.account.id,
				name: s.account.name,
				kind: s.account.kind,
				ownerName: owner?.name ?? null,
				included: choices.get(s.account.id) ?? owner?.role !== 'child',
				capitalCents: Math.round(Math.max(0, toReal(r.cents, drawFrom, now, inflation))),
				nominalCents: Math.max(0, r.cents),
				returnMilliPct: r.returnMilliPct,
				rateCents: r.rateAt(now) || r.rateAt(addMonths(now, 1))
			};
			return { view, rateAt: r.rateAt };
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
			cents: view.capitalCents
		}))
		.sort((a, b) => reserveOrder.indexOf(a.kind) - reserveOrder.indexOf(b.kind));
	const pots = [
		...free,
		...incomes
			.filter((i) => i.row.payout === 'once')
			.map((i) => ({ id: i.row.id, name: i.row.name, cents: lumpAt(i, drawFrom, settings) }))
	];
	const reserved = reserveShares(
		pots.map((p) => p.cents),
		settings.reserveCents
	);
	const assetsCents = Math.round(pots.reduce((s, p, k) => s + p.cents - reserved[k], 0));
	const drawOf = (
		pot: { id: string; name: string; cents: number },
		group: DrawView['group'],
		reserveCents: number
	): DrawView => {
		const [consume, until] =
			group === 'assets'
				? [settings.consume, consumeUntil]
				: [settings.pensionConsume, pensionUntil];
		const months = consume ? Math.max(0, monthsBetween(drawFrom, until) + 1) : null;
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

	// Ergebnis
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
			deductBp: settings.deductions[i.row.kind === 'other' ? 'private' : i.row.kind]
		}));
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
	for (const d of draws.filter((x) => x.drawCents > 0)) {
		list.push({
			id: d.id,
			personId: null,
			label: d.name,
			group: d.group,
			from: drawFrom,
			until: untilOf(d.group),
			grossCents: d.drawCents,
			growthMilliPct: null,
			deductBp: settings.deductions[d.group === 'assets' ? 'assets' : 'pension']
		});
	}
	const result = phases({
		now,
		inflation,
		persons: persons.map((p) => ({ ...p, id: p.personId })),
		incomes: list,
		costs,
		savingAt: (m) => counted.reduce((s, p) => s + p.rateAt(m), 0)
	});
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
		loans: loanViews.map((v) => ({
			name: v.loan.name,
			end: v.plan.ok ? (v.plan.rows.at(-1)?.month ?? null) : null,
			residualCents: v.plan.rows.findLast((r) => r.month < last)?.residual ?? 0
		})),
		phases: result,
		main: mainPhase(result)
	};
}

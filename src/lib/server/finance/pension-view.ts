/**
 * Fertig gerechnete Sicht auf die geförderte Altersvorsorge (Issue #114, Stufe 4, Bild 8):
 * je Vertrag und Beitragsjahr Eigenbeitrag (von Hand oder aus dem Plan), erwartete Zulage
 * nach der Fassung des Jahres, staatliche Einzahlung (Frühstart-Rente), erhaltene Zulage und
 * Differenz. Für Seiten, Übersicht und Export gemeinsam; eine Abfrage je Tabelle (T-252).
 */
import type { Db } from '../auth/db-type.ts';
import { monthOfDate, monthRange } from '../../finance/months.ts';
import { plannedInflow, type PlanItem } from '../../finance/plan.ts';
import {
	ageAtYearStart,
	ruleFor,
	stateForYear,
	stateWindow,
	subsidyForYear,
	type SubsidyResult
} from '../../finance/subsidy.ts';
import { listAccounts, type Account } from './accounts.ts';
import {
	listPensionYears,
	listPensions,
	listSubsidyModels,
	type Pension,
	type PensionYear,
	type SubsidyModel,
	type SubsidyRule
} from './pension.ts';
import { itemsByPlan, listAllItems, listVersions } from './plans.ts';

export interface PensionYearView {
	year: number;
	/** Fassung, die im Jahr gilt (null = keine, dann keine Rechnung). */
	rule: SubsidyRule | null;
	ownCents: number;
	/** Herkunft des Eigenbeitrags: von Hand oder laut Plan. */
	ownSource: 'manual' | 'plan';
	/** Gleicher Monatsbetrag im Plan das ganze Jahr (für „Plan: 150 €/Monat“), sonst null. */
	ownMonthlyCents: number | null;
	/** Zulage nach der Fassung (null ohne Zulage-Regeln, z. B. Frühstart-Rente). */
	subsidy: SubsidyResult | null;
	/** Staatliche Einzahlung im Jahr (Frühstart-Rente), null ohne solche Regel. */
	stateCents: number | null;
	/** Erwartet = Zulage + staatliche Einzahlung; null ohne Fassung. */
	expectedCents: number | null;
	entry: PensionYear | null;
	/** Erhalten − erwartet (nur wenn beides bekannt ist). */
	differenceCents: number | null;
}

export interface PensionView {
	account: Account;
	pension: Pension;
	model: SubsidyModel | null;
	/** Beitragsjahre vom Vertragsbeginn bis zum laufenden Jahr bzw. letzten Eintrag. */
	years: PensionYearView[];
	/** Monate mit staatlicher Einzahlung nach der neuesten Fassung (Frühstart-Rente). */
	stateWindow: { from: string; to: string } | null;
	/** Laufendes Beitragsjahr (bzw. das erste, wenn der Vertrag später beginnt). */
	currentYear: number;
}

export interface PlanData {
	versions: { id: string; validFrom: string }[];
	items: Map<string, PlanItem[]>;
}

function loadPlanData(db: Db, now: Date): PlanData {
	return { versions: listVersions(db, now), items: itemsByPlan(listAllItems(db)) };
}

export function calendarYear(now: Date): number {
	return Number(monthOfDate(now).slice(0, 4));
}

export function buildPensionView(
	account: Account,
	pension: Pension,
	model: SubsidyModel | null,
	entries: PensionYear[],
	plan: PlanData,
	now: Date
): PensionView {
	const thisYear = calendarYear(now);
	const last = Math.max(thisYear, pension.fromYear, ...entries.map((e) => e.year));
	const rules = model?.rules ?? [];
	const birthMonth = pension.birthDate?.slice(0, 7) ?? null;
	const years: PensionYearView[] = [];
	for (let year = pension.fromYear; year <= last; year++) {
		const entry = entries.find((e) => e.year === year) ?? null;
		const rule = ruleFor(rules, year);
		const params = rule?.params ?? null;
		const planned = plannedInflow(
			plan.versions,
			plan.items,
			account.id,
			monthRange(`${year}-01`, `${year}-12`)
		);
		const manual = entry?.ownContributionCents ?? null;
		const ownCents = manual ?? planned.totalCents;
		const first = planned.perMonth[0];
		const ownMonthlyCents =
			manual === null && first > 0 && planned.perMonth.every((c) => c === first) ? first : null;
		const hasSubsidy = !!(params && (params.base || params.child || params.starterBonus));
		const subsidy =
			params && hasSubsidy
				? subsidyForYear(params, {
						year,
						ownCents,
						children: pension.children,
						ageAtStart: pension.birthDate ? ageAtYearStart(pension.birthDate, year) : null,
						firstYear: year === pension.fromYear,
						minOwnCents: entry?.minContributionCents ?? null
					})
				: null;
		let stateCents: number | null = null;
		if (params?.monthlyState) {
			stateCents = birthMonth ? stateForYear(params.monthlyState, birthMonth, year) : 0;
		}
		const expectedCents = rule && params ? (subsidy?.totalCents ?? 0) + (stateCents ?? 0) : null;
		const received = entry?.receivedCents ?? null;
		years.push({
			year,
			rule,
			ownCents,
			ownSource: manual === null ? 'plan' : 'manual',
			ownMonthlyCents,
			subsidy,
			stateCents,
			expectedCents,
			entry,
			differenceCents: received !== null && expectedCents !== null ? received - expectedCents : null
		});
	}
	const latest = rules.at(-1)?.params?.monthlyState;
	return {
		account,
		pension,
		model,
		years,
		stateWindow: latest && birthMonth ? stateWindow(latest, birthMonth) : null,
		currentYear: Math.max(thisYear, pension.fromYear)
	};
}

/** Alle Verträge (auch an archivierten Konten) in Kontenreihenfolge. */
export function loadPensionViews(db: Db, now = new Date(), plan?: PlanData): PensionView[] {
	const accounts = listAccounts(db);
	const pensions = new Map(listPensions(db).map((p) => [p.accountId, p]));
	if (!pensions.size) return [];
	const models = new Map(listSubsidyModels(db).map((m) => [m.id, m]));
	const entries = listPensionYears(db);
	const data = plan ?? loadPlanData(db, now);
	return accounts
		.filter((a) => pensions.has(a.id))
		.map((a) => {
			const p = pensions.get(a.id)!;
			return buildPensionView(
				a,
				p,
				models.get(p.modelId) ?? null,
				entries.filter((e) => e.accountId === a.id),
				data,
				now
			);
		});
}

export function loadPensionView(db: Db, accountId: string, now = new Date()): PensionView | null {
	return loadPensionViews(db, now).find((v) => v.account.id === accountId) ?? null;
}

/** Für die Übersicht (Bild 1): erwartete Zulage im laufenden Jahr, fehlende Gutschriften. */
export function pensionOverview(views: PensionView[], now = new Date()) {
	const thisYear = calendarYear(now);
	return views
		.filter((v) => !v.account.archivedAt)
		.map((v) => {
			const current = v.years.find((y) => y.year === v.currentYear) ?? null;
			return {
				id: v.account.id,
				name: v.account.name,
				model: v.model?.name ?? null,
				year: v.currentYear,
				expectedCents: current?.expectedCents ?? null,
				state: current?.stateCents !== null && current?.stateCents !== undefined,
				/** Vergangene Jahre mit erwarteter Zulage, aber ohne eingetragene Gutschrift. */
				open: v.years
					.filter(
						(y) =>
							y.year < thisYear &&
							(y.expectedCents ?? 0) > 0 &&
							(y.entry?.receivedCents ?? null) === null
					)
					.map((y) => y.year)
			};
		});
}

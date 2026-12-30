/**
 * Excel-Export der Finanzen (Issue #114, US-8, US-19; Stufe 1: Plan, Stufe 2: Stände und
 * Sparpläne, Stufe 3: Kredite, Stufe 4: Fördermodelle und Altersvorsorge; Rente
 * aus Issue #153). Die Datei entsteht im Speicher beim Herunterladen und wird nicht gespeichert. Nur Werte (E-15): Summen
 * kommen aus derselben Rechnung wie die Seiten (`view.ts`, `loan-view.ts`, T-197).
 */
import { bookingDayCell } from '#lib/finance/booking-day.ts';
import type { Db } from '../auth/db-type.ts';
import { TIME_ZONE, berlinDateTime as berlinWall, berlinDay } from '../../dates.ts';
import { ACCOUNT_KIND_LABELS } from '../../finance/accounts.ts';
import {
	ITEM_KIND_LABELS,
	STAGE_LABELS,
	itemAmount,
	monthlyLegs,
	sorted,
	type Category
} from '../../finance/plan.ts';
import {
	dayInMonth,
	monthRange,
	monthShort,
	monthsOfMask,
	MONTH_NAMES,
	ALL_MONTHS
} from '../../finance/months.ts';
import { RHYTHM_LABELS, rhythmOf } from '../../finance/savings.ts';
import { CONVENTION_LABELS, SPECIAL_KIND_LABELS } from '../../finance/loan.ts';
import { describeParams } from '../../finance/subsidy.ts';
import { listSubsidyModels, type SubsidyModel } from './pension.ts';
import {
	INCOME_KIND_LABELS,
	SCENARIO_LABELS,
	SCENARIOS,
	type Assumptions
} from '../../finance/retirement.ts';
import { loadRetirementScenarios, type RetirementScenarios } from './retirement-view.ts';
import { loadPensionViews, type PensionView } from './pension-view.ts';
import { loadLoanViews, type LoanView } from './loan-view.ts';
import { listAccounts, type Account } from './accounts.ts';
import { listAudit, writeAudit, type Actor } from './audit.ts';
import { listCategories } from './categories.ts';
import { itemsByPlan, listAllItems, listVersions, type FinItem } from './plans.ts';
import { balancesByAccount } from './balances.ts';
import { buildAccountSavings, loadInflows, type AccountSavings } from './savings-view.ts';
import { mergeContracts } from '../../finance/contracts.ts';
import { intervalLabel } from '../../finance/deposits.ts';
import { listDeposits, type Deposit } from './deposits.ts';
import { sectionsByAccount } from './savings-plans.ts';
import { buildPlanView, type PlanView } from './view.ts';
import { writeXlsx, type Cell, type Sheet } from './xlsx/xlsx.ts';

export const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** Zustand einer Version wie auf der Seite: „gilt jetzt“, „ab 01/2027“, „abgeschlossen“. */
function statusLabel(status: 'current' | 'future' | 'past', validFrom: string): string {
	if (status === 'current') return 'gilt jetzt';
	return status === 'future' ? `ab ${monthShort(validFrom)}` : 'abgeschlossen';
}

/** Zeitpunkt als echtes Excel-Datum mit Uhrzeit (Ortszeit Berlin, Review F-K8). */
function stamp(date: Date): Cell {
	const wall = berlinWall(date);
	return { dateTime: `${wall.date} ${wall.time}` };
}

function berlinDateTime(date: Date): string {
	return new Intl.DateTimeFormat('de-DE', {
		timeZone: TIME_ZONE,
		dateStyle: 'short',
		timeStyle: 'short'
	}).format(date);
}

const euro = (cents: number | undefined, bold = false): Cell =>
	cents === undefined || cents === 0 ? null : { euro: cents, bold };
const head = (text: string): Cell => ({ text, style: 'header' });
const section = (text: string): Cell => ({ text, style: 'section' });
const bold = (text: string): Cell => ({ text, style: 'bold' });

export interface ExportData {
	now: Date;
	accounts: Account[];
	categories: Category[];
	views: PlanView[];
	audit: ReturnType<typeof listAudit>;
	persons: Map<string, string>;
	/** Monatsstände und Sparpläne je Konto (Stufe 2), in Kontenreihenfolge. */
	savings: AccountSavings[];
	/** Einmalzahlungen in Depots, nach Monat. */
	deposits: Deposit[];
	/** Kredite fertig gerechnet (Stufe 3). */
	loans: LoanView[];
	/** Fördermodelle mit Fassungen und Verträge fertig gerechnet (Stufe 4). */
	models: SubsidyModel[];
	pensions: PensionView[];
	/** Rentenrechnung (Issue #153), null ohne Einstellungen. */
	retirement: RetirementScenarios | null;
}

const ownerLabel = (a: Account, persons: Map<string, string>): string =>
	a.ownerPersonId ? (persons.get(a.ownerPersonId) ?? '') : 'gemeinsam';

/**
 * Blatt „Verträge und Vollmachten“ (Issue #185), gedacht für Hinterbliebene: alle Posten mit
 * Anbieter oder Vertragsnummer aus der geltenden und den künftigen Versionen (ein Vertrag, der
 * in mehreren steht, nur einmal), darunter die aktiven Konten mit Bank und Vollmacht.
 */
function contractsSheet(data: ExportData, names: Map<string, string>): Sheet {
	const versions = data.views
		.filter((v) => v.version.state.status !== 'past')
		.sort((a, b) => a.version.validFrom.localeCompare(b.version.validFrom))
		.map((v) => sorted(v.items, v.categories));
	const categories = new Map(data.categories.map((c) => [c.id, c.name]));
	return {
		name: 'Verträge und Vollmachten',
		widths: [30, 28, 28, 26, 14, 12, 24, 12, 12, 50],
		filter: false,
		rows: [
			[
				'Posten',
				'Anbieter',
				'Vertrags- oder Mitgliedsnummer',
				'Kategorie',
				'Betrag',
				'je',
				'Konto',
				'Gültig ab',
				'Gültig bis',
				'Beschreibung'
			].map(head),
			...mergeContracts(versions).map(({ item, validFrom, validTo }): Cell[] => [
				item.name,
				item.provider,
				item.contractNumber,
				categories.get(item.categoryId) ?? '',
				{ euro: itemAmount(item) },
				item.basis === 'year' ? 'Jahr' : 'Monat',
				// Einnahme: Zielkonto; Ausgabe und Umbuchung: das Konto, von dem abgebucht wird.
				names.get(
					item.legs.find((l) => item.kind === 'income' || l.amountCents < 0)?.accountId ?? ''
				) ?? '',
				validFrom ? monthShort(validFrom) : '',
				validTo ? monthShort(validTo) : '',
				item.description
			]),
			[],
			['Konto', 'Bank', 'Vollmacht', 'Inhaber', 'Art'].map(head),
			...data.accounts
				.filter((a) => !a.archivedAt)
				.map((a): Cell[] => [
					a.name,
					a.bank,
					a.powerOfAttorney,
					ownerLabel(a, data.persons),
					ACCOUNT_KIND_LABELS[a.kind]
				])
		]
	};
}

function accountsSheet(data: ExportData): Sheet {
	const vl = new Map(data.savings.map((s) => [s.account.id, s.vl]));
	return {
		name: 'Konten',
		widths: [24, 16, 20, 16, 24, 12, 12, 12, 14, 18, 14, 18, 16, 14, 18, 16, 14, 50],
		rows: [
			[
				'Konto',
				'Art',
				'Bank',
				'Inhaber',
				'Vollmacht',
				'Hauptkonto',
				'Verlauf',
				'Gehaltstag',
				'Startstand',
				'Startstand aus Monatsstand',
				'Puffer',
				'Freistellungsauftrag',
				'Teilfreistellung',
				'Kirchensteuer',
				'VL-Vertragsbeginn',
				'VL auszahlbar ab',
				'Archiviert am',
				'Beschreibung'
			].map(head),
			...data.accounts.map((a): Cell[] => [
				a.name,
				ACCOUNT_KIND_LABELS[a.kind],
				a.bank,
				ownerLabel(a, data.persons),
				a.powerOfAttorney,
				a.isMain ? 'ja' : '',
				a.liquidity ? 'ja' : '',
				a.cycleStartDay,
				{ euro: a.startBalanceCents },
				a.startFromBalance ? 'ja' : '',
				{ euro: a.bufferCents },
				// Steuern zählen nur bei Depots.
				a.kind === 'depot' ? { euro: a.taxAllowanceCents } : null,
				a.kind === 'depot' ? { pct: a.partialExemptionBp / 10_000 } : null,
				a.kind === 'depot' ? { pct: a.churchTaxBp / 10_000 } : null,
				monthCell(vl.get(a.id)?.start),
				monthCell(vl.get(a.id)?.availableFrom),
				a.archivedAt ? { date: berlinDay(a.archivedAt) } : null,
				a.description
			])
		]
	};
}

function dueLabel(item: FinItem): string {
	if (item.dueMonths === ALL_MONTHS) return '';
	return monthsOfMask(item.dueMonths)
		.map((m) => MONTH_NAMES[m - 1])
		.join(', ');
}

/**
 * Blatt je Version im Aufbau der bisherigen Tabelle (T-199): Spalte A Posten, B pro Jahr,
 * ab C je Konto eine Spalte, dann Blocksumme, Buchungstag, gültig von/bis, Beschreibung.
 * Oben die Kaskade mit Zwischenständen und „Gesamt“, darunter die Blöcke. Bei mehreren
 * Hauptkonten (E-21) steht nach „pro Jahr“ die Spalte „Hauptkonten“ (Summe über die
 * Hauptkonten), und die Zwischenstände stehen je Hauptkonto in dessen Spalte.
 */
function planSheet(view: PlanView): Sheet {
	const cols = view.columns;
	const extra = [
		'Blocksumme',
		'Buchungstag',
		'Fällig',
		'Gültig ab',
		'Gültig bis',
		'Ende unsicher',
		'Beschreibung'
	];
	const mainIds = view.mains.map((a) => a.id);
	const multi = mainIds.length > 1;
	const width = 2 + (multi ? 1 : 0) + cols.length + extra.length;
	/** Spalte „Hauptkonten“: Summe der Zeile über die Hauptkonten (nur bei mehreren). */
	const jointOf = (perAccount: (id: string) => Cell, b = false): Cell[] => {
		if (!multi) return [];
		const sum = mainIds.reduce((s, id) => {
			const cell = perAccount(id);
			return s + (cell && typeof cell === 'object' && 'euro' in cell ? cell.euro : 0);
		}, 0);
		return [euro(sum, b)];
	};
	const row = (
		label: Cell,
		year: Cell,
		perAccount: (id: string) => Cell,
		rest: Cell[] = [],
		joint: Cell[] = jointOf(perAccount)
	): Cell[] => [label, year, ...joint, ...cols.map((a) => perAccount(a.id)), ...rest];
	const rows: Cell[][] = [
		[
			head('Posten'),
			head('pro Jahr'),
			...(multi ? [head('Hauptkonten')] : []),
			...cols.map((a) => head(a.name)),
			...extra.map(head)
		]
	];
	const c = view.cascade;
	const mainLabel = view.mains.map((a) => a.name).join(' + ');
	const sumStage = (stage: Category['stage']) => {
		const map = new Map<string, number>();
		for (const b of view.blocks) {
			if (b.category.stage !== stage) continue;
			for (const [id, cents] of b.perAccount) map.set(id, (map.get(id) ?? 0) + cents);
		}
		return map;
	};
	rows.push([
		section(
			`Kaskade (${mainLabel ? (multi ? `Hauptkonten: ${mainLabel}` : mainLabel) : 'kein Hauptkonto'}) · ${monthShort(view.month)}`
		)
	]);
	if (c) {
		const onlyMain =
			(key: 'afterRunning' | 'afterSaving' | 'free', b = true) =>
			(id: string) => {
				const sums = c.accounts.get(id);
				return sums ? euro(sums[key], b) : null;
			};
		const stageRow = (label: string, stage: Category['stage']) => {
			const map = sumStage(stage);
			return row(label, null, (id) => euro(map.get(id)));
		};
		rows.push(stageRow(STAGE_LABELS.income, 'income'));
		rows.push(stageRow(STAGE_LABELS.running, 'running'));
		rows.push(
			row(
				bold('Nach laufenden Kosten'),
				null,
				onlyMain('afterRunning'),
				[],
				jointOf(onlyMain('afterRunning'), true)
			)
		);
		rows.push(stageRow(STAGE_LABELS.saving, 'saving'));
		rows.push(
			row(
				bold('Nach Sparen'),
				null,
				onlyMain('afterSaving'),
				[],
				jointOf(onlyMain('afterSaving'), true)
			)
		);
		for (const b of view.blocks.filter((x) => x.category.stage === 'other')) {
			rows.push(row(b.category.name, null, (id) => euro(b.perAccount.get(id))));
		}
		rows.push(
			row(bold('Frei verfügbar'), null, onlyMain('free'), [], jointOf(onlyMain('free'), true))
		);
	}
	rows.push(
		row(
			bold('Gesamt'),
			null,
			(id) => ({ euro: view.totals.get(id)?.net ?? 0, bold: true }),
			[],
			jointOf((id) => ({ euro: view.totals.get(id)?.net ?? 0 }), true)
		)
	);
	for (const b of view.blocks) {
		rows.push([]);
		rows.push([section(`${b.category.name} (${STAGE_LABELS[b.category.stage]})`)]);
		for (const r of b.rows) {
			const i = r.item as FinItem; // view.items sind FinItem
			rows.push(
				row(
					r.active ? i.name : `${i.name} (nicht gültig)`,
					r.yearCents === null ? null : { euro: r.yearCents },
					(id) => euro(r.monthly.get(id)),
					[
						null,
						bookingDayCell(i.bookingDay),
						dueLabel(i),
						i.validFrom ? monthShort(i.validFrom) : '',
						i.validTo ? monthShort(i.validTo) : '',
						i.endUncertain ? 'ja' : '',
						i.description
					]
				)
			);
		}
		rows.push(
			row(
				bold(`Summe ${b.category.name}`),
				null,
				(id) => euro(b.perAccount.get(id), true),
				[euro(b.sum, true)],
				jointOf((id) => euro(b.perAccount.get(id)), true)
			)
		);
	}
	return {
		name: `Plan ${view.version.name}`,
		rows,
		widths: [
			32,
			12,
			...(multi ? [14] : []),
			...cols.map(() => 14),
			14,
			12,
			14,
			11,
			11,
			13,
			50
		].slice(0, width),
		freezeRows: 1,
		freezeCols: 1,
		filter: false
	};
}

function liquiditySheet(views: PlanView[]): Sheet {
	const rows: Cell[][] = [
		['Version', 'Konto', 'Datum', 'Posten', 'Betrag', 'Stand', 'Hinweis'].map(head)
	];
	for (const view of views) {
		for (const { account, result } of view.liquidity) {
			rows.push([
				view.version.name,
				account.name,
				{ date: result.start },
				'Startstand',
				null,
				{ euro: result.startCents },
				''
			]);
			for (const day of result.days) {
				day.bookings.forEach((b, i) => {
					const last = i === day.bookings.length - 1;
					const hint =
						last && (day.belowZero ? 'unter 0 €' : day.belowBuffer ? 'unter dem Puffer' : '');
					rows.push([
						view.version.name,
						account.name,
						{ date: day.date },
						b.name,
						{ euro: b.cents },
						last ? { euro: day.balance } : null,
						hint || ''
					]);
				});
			}
			for (const [i, b] of (result.undated?.bookings ?? []).entries()) {
				const last = i === result.undated!.bookings.length - 1;
				rows.push([
					view.version.name,
					account.name,
					'ohne Tag',
					b.name,
					{ euro: b.cents },
					last ? { euro: result.undated!.balance } : null,
					''
				]);
			}
		}
	}
	return { name: 'Liquidität', rows, widths: [14, 20, 12, 32, 14, 14, 18] };
}

function flowsSheet(views: PlanView[], names: Map<string, string>): Sheet {
	const rows: Cell[][] = [['Version', 'Von', 'Nach', 'Betrag je Monat', 'Posten'].map(head)];
	for (const view of views) {
		for (const f of view.flows) {
			for (const t of f.to) {
				rows.push([
					view.version.name,
					names.get(f.from) ?? '',
					names.get(t.accountId) ?? '',
					{ euro: t.amountCents },
					f.items.join(', ')
				]);
			}
		}
	}
	return { name: 'Geldflüsse', rows, widths: [14, 20, 20, 16, 50] };
}

function itemsSheet(views: PlanView[], names: Map<string, string>): Sheet {
	const rows: Cell[][] = [
		[
			'Version',
			'Kategorie',
			'Posten',
			'Art',
			'Basis',
			'Betrag',
			'Monatsanteil',
			'Von Konto',
			'Auf Konto',
			'Buchungstag',
			'Fällig',
			'Gültig ab',
			'Gültig bis',
			'Ende unsicher',
			'Anbieter',
			'Vertrags- oder Mitgliedsnummer',
			'Einkommensteuer',
			'Beschreibung'
		].map(head)
	];
	for (const view of views) {
		const cats = new Map(view.categories.map((c) => [c.id, c.name]));
		for (const item of sorted(view.items, view.categories)) {
			const legs = monthlyLegs(item);
			const from = item.legs
				.filter((l) => l.amountCents < 0)
				.map((l) => names.get(l.accountId) ?? '');
			const to = item.legs
				.filter((l) => l.amountCents > 0)
				.map((l) => names.get(l.accountId) ?? '');
			rows.push([
				view.version.name,
				cats.get(item.categoryId) ?? '',
				item.name,
				ITEM_KIND_LABELS[item.kind],
				item.basis === 'year' ? 'Jahr' : 'Monat',
				{ euro: itemAmount(item) },
				{
					euro: Math.abs(
						legs.find((l) => (item.kind === 'income' ? l.amountCents > 0 : l.amountCents < 0))
							?.amountCents ?? 0
					)
				},
				from.join(', '),
				to.join(', '),
				bookingDayCell(item.bookingDay),
				dueLabel(item),
				item.validFrom ? monthShort(item.validFrom) : '',
				item.validTo ? monthShort(item.validTo) : '',
				item.endUncertain ? 'ja' : '',
				item.provider,
				item.contractNumber,
				item.taxRelevant ? 'ja' : '',
				item.description
			]);
		}
	}
	return {
		name: 'Posten',
		rows,
		widths: [14, 22, 30, 12, 8, 14, 14, 18, 24, 12, 12, 11, 11, 13, 28, 28, 15, 50]
	};
}

const monthEnd = (month: string): Cell => ({ date: dayInMonth(month, 31) });

/** Kontostände als Matrix Monat × Konto (US-19); Lücken bleiben leer, nicht 0. */
function balanceMatrixSheet(savings: AccountSavings[]): Sheet {
	const withData = savings.filter((s) => s.balances.length);
	const months = withData.flatMap((s) => s.balances.map((b) => b.month)).sort();
	const rows: Cell[][] = [[head('Monat'), ...withData.map((s) => head(s.account.name))]];
	if (months.length) {
		const lookup = withData.map((s) => new Map(s.balances.map((b) => [b.month, b.balanceCents])));
		for (const month of monthRange(months[0], months.at(-1)!).reverse()) {
			rows.push([
				monthEnd(month),
				...lookup.map((m): Cell => (m.has(month) ? { euro: m.get(month)! } : null))
			]);
		}
	}
	return {
		name: 'Kontostände',
		rows,
		widths: [14, ...withData.map(() => 16)],
		freezeCols: 1
	};
}

const pct = (tenths: number | null | undefined): Cell =>
	tenths === null || tenths === undefined ? null : { pct: tenths / 1000 };

/** Stände je Konto und Monat mit Soll/Ist und Kommentar als eigener Spalte (US-19). */
function balancesSheet(savings: AccountSavings[]): Sheet {
	const rows: Cell[][] = [
		[
			'Konto',
			'Stichtag',
			'Stand',
			'davon eingezahlt',
			'Veränderung',
			'Wertänderung',
			'Soll',
			'Abweichung',
			'Abweichung %',
			'Kommentar',
			'Geändert von',
			'Geändert am'
		].map(head)
	];
	for (const s of savings) {
		for (const h of [...s.history].reverse()) {
			const e = h.entry;
			if (!e) continue;
			rows.push([
				s.account.name,
				{ date: e.date },
				{ euro: e.balanceCents },
				e.contributionCents === null ? null : { euro: e.contributionCents },
				h.change === null ? null : { euro: h.change },
				h.valueChange === null ? null : { euro: h.valueChange },
				h.soll === null ? null : { euro: h.soll },
				h.deviation ? { euro: h.deviation.cents } : null,
				pct(h.deviation?.tenthsPct),
				e.comment,
				e.updatedByName ?? '',
				stamp(e.updatedAt)
			]);
		}
	}
	return {
		name: 'Stände',
		rows,
		widths: [22, 13, 14, 14, 14, 14, 14, 14, 12, 50, 14, 17]
	};
}

/** Sparpläne mit ihren Abschnitten (US-11, US-19). */
function savingsPlansSheet(savings: AccountSavings[]): Sheet {
	const rows: Cell[][] = [
		[
			'Konto',
			'Ab',
			'Startstand',
			'Rate',
			'Rhythmus',
			'Rendite p. a.',
			'Ziel',
			'Ziel bis',
			'Soll im letzten Monat',
			'Ist im letzten Monat'
		].map(head)
	];
	for (const s of savings) {
		const last = s.sections.at(-1);
		for (const sec of s.sections) {
			const isLast = sec === last;
			rows.push([
				s.account.name,
				{ date: `${sec.fromMonth}-01` },
				sec.startCents === null ? 'läuft weiter' : { euro: sec.startCents },
				{ euro: sec.rateCents },
				RHYTHM_LABELS[rhythmOf(sec.rateMonths, sec.fromMonth)],
				{ pct: sec.returnMilliPct / 100_000 },
				sec.targetCents === null ? null : { euro: sec.targetCents },
				sec.targetMonth ? monthEnd(sec.targetMonth) : null,
				isLast && s.sollAtLatest !== null ? { euro: s.sollAtLatest } : null,
				isLast && s.latest && s.sollAtLatest !== null ? { euro: s.latest.balanceCents } : null
			]);
		}
	}
	return { name: 'Sparpläne', rows, widths: [22, 12, 14, 14, 16, 12, 14, 12, 18, 18] };
}

/** Einmalzahlungen in Depots, je Konto nach Monat. */
function depositsSheet(deposits: Deposit[], accounts: { id: string; name: string }[]): Sheet {
	return {
		name: 'Einmalzahlungen',
		widths: [22, 12, 16, 12, 14, 50],
		rows: [
			['Konto', 'Monat', 'Wie oft', 'Bis', 'Betrag', 'Kommentar'].map(head),
			...accounts.flatMap((a) =>
				deposits
					.filter((d) => d.accountId === a.id)
					.map((d): Cell[] => [
						a.name,
						{ date: `${d.month}-01` },
						intervalLabel(d.everyMonths),
						monthCell(d.toMonth),
						{ euro: d.amountCents },
						d.comment || null
					])
			)
		]
	};
}

const rate = (milli: number): Cell => ({ pct: milli / 100_000, precise: true });
const euroOrNull = (cents: number | null | undefined): Cell =>
	cents === null || cents === undefined ? null : { euro: cents };
const monthCell = (month: string | null | undefined): Cell =>
	month ? { date: `${month}-01` } : null;

/** Je Kredit Eckdaten und Kennzahlen mit und ohne Sondertilgung (US-13, US-14, US-19). */
function loansSheet(loans: LoanView[], names: Map<string, string>): Sheet {
	const rows: Cell[][] = [
		[
			'Kredit',
			'Bank',
			'Rate von Konto',
			'Darlehensbetrag',
			'Auszahlung',
			'Erste Rate',
			'Sollzins',
			'Rate',
			'Zinsbindung bis',
			'Sondertilgungsrecht p. a.',
			'Zinsrechnung',
			'Restschuld nach letzter Rate',
			'Letzte gezahlte Rate',
			'Restschuld Ende Zinsbindung',
			'… ohne Sondertilgung',
			'Schuldenfrei',
			'… ohne Sondertilgung',
			'Zinsen gesamt',
			'… ohne Sondertilgung',
			'Zinsersparnis',
			'Hinweis',
			'Beschreibung'
		].map(head)
	];
	for (const v of loans) {
		const l = v.loan;
		const c = v.comparison;
		rows.push([
			l.name,
			l.bank,
			l.accountId ? (names.get(l.accountId) ?? '') : '',
			{ euro: l.principalCents },
			l.disbursedOn ? { date: l.disbursedOn } : null,
			monthCell(l.firstPaymentMonth),
			rate(l.rateMilliPct),
			{ euro: l.paymentCents },
			monthCell(l.fixedUntilMonth),
			l.specialLimitBp === null ? null : { pct: l.specialLimitBp / 10_000 },
			CONVENTION_LABELS[l.convention],
			euroOrNull(c?.with.currentResidual),
			monthCell(c?.with.paidThrough),
			euroOrNull(c?.with.fixedEndResidual),
			euroOrNull(c?.without?.fixedEndResidual),
			monthCell(c?.with.debtFreeMonth),
			monthCell(c?.without?.debtFreeMonth),
			euroOrNull(c?.with.totalInterest),
			euroOrNull(c?.without?.totalInterest),
			euroOrNull(c?.interestSaved),
			v.plan.ok ? '' : `${v.plan.error} (ab ${monthShort(v.plan.month)})`,
			l.description
		]);
	}
	return {
		name: 'Kredite',
		rows,
		widths: [
			22, 16, 16, 16, 12, 12, 10, 14, 14, 12, 30, 18, 12, 18, 18, 12, 12, 16, 16, 16, 30, 50
		],
		freezeCols: 1
	};
}

/** Blatt „Kreditdetails“: Sondertilgungen, Abschnitte und Restschuld laut Bank aller Kredite (US-14, US-15). */
function loanDetailsSheet(loans: LoanView[]): Sheet {
	const rows: Cell[][] = [
		[
			'Kredit',
			'Was',
			'Ab / am',
			'Bis',
			'Im Monat',
			'Betrag',
			'Sollzins',
			'Berechnet',
			'Abweichung',
			'Kommentar'
		].map(head)
	];
	for (const v of loans) {
		for (const s of v.specials) {
			rows.push([
				v.loan.name,
				`Sondertilgung ${SPECIAL_KIND_LABELS[s.kind]}`,
				monthCell(s.fromMonth),
				monthCell(s.toMonth),
				s.kind === 'yearly' && s.month ? MONTH_NAMES[s.month - 1] : null,
				{ euro: s.amountCents },
				null,
				null,
				null,
				s.comment
			]);
		}
		for (const p of v.periods) {
			rows.push([
				v.loan.name,
				'Abschnitt (Anschlussfinanzierung)',
				monthCell(p.fromMonth),
				null,
				null,
				{ euro: p.paymentCents },
				rate(p.rateMilliPct),
				null,
				null,
				''
			]);
		}
		for (const a of v.actuals) {
			rows.push([
				v.loan.name,
				'Restschuld laut Bank',
				{ date: a.date },
				null,
				null,
				{ euro: a.residualCents },
				null,
				euroOrNull(a.planCents),
				euroOrNull(a.deviation),
				a.comment
			]);
		}
	}
	return { name: 'Kreditdetails', rows, widths: [22, 30, 12, 12, 12, 14, 10, 14, 14, 50] };
}

/**
 * Tilgungsplan eines Kredits (US-13): je Monat mit Sondertilgung, dazu Restschuld ohne
 * Sondertilgung; am Ende die Summen. Werte aus `loan-view.ts`, keine Formeln (T-197).
 */
function scheduleSheet(v: LoanView): Sheet {
	const without = new Map(v.without.rows.map((r) => [r.month, r.residual]));
	const rows: Cell[][] = [
		[
			'Monat',
			'Sollzins',
			'Rate',
			'Zins',
			'Tilgung',
			'Sondertilgung',
			'Restschuld',
			'Restschuld ohne Sondertilgung',
			'Jahr über Sondertilgungsrecht'
		].map(head)
	];
	for (const y of v.years) {
		for (const r of y.rows) {
			rows.push([
				monthCell(r.month),
				rate(r.rateMilliPct),
				{ euro: r.payment },
				{ euro: r.interest },
				{ euro: r.principal },
				r.special ? { euro: r.special } : null,
				{ euro: r.residual },
				euroOrNull(without.get(r.month)),
				y.specialOverLimit ? 'ja' : ''
			]);
		}
	}
	const sum = (key: 'payment' | 'interest' | 'principal' | 'special') =>
		v.plan.rows.reduce((s, r) => s + r[key], 0);
	rows.push(
		[],
		[
			bold('Summe'),
			null,
			{ euro: sum('payment'), bold: true },
			{ euro: sum('interest'), bold: true },
			{ euro: sum('principal'), bold: true },
			{ euro: sum('special'), bold: true }
		]
	);
	if (!v.plan.ok) rows.push([`${v.plan.error} (ab ${monthShort(v.plan.month)})`]);
	return {
		name: `Tilgung ${v.loan.name}`,
		rows,
		widths: [12, 10, 14, 14, 14, 14, 16, 18, 14],
		filter: false
	};
}

/**
 * Blatt „Fördermodelle“ (US-16, US-19): je Fassung eine Zeile je Parameter, dazu Quelle,
 * Prüfdatum und Notiz. Die Parameter stehen als lesbarer Text (wie auf der Seite).
 */
function modelsSheet(models: SubsidyModel[]): Sheet {
	const rows: Cell[][] = [
		['Fördermodell', 'Fassung ab', 'Bereich', 'Regel', 'Wert', 'Quelle', 'Geprüft am', 'Notiz'].map(
			head
		)
	];
	for (const m of models) {
		for (const r of m.rules) {
			const meta: Cell[] = [r.source, r.checkedOn ? { date: r.checkedOn } : null, r.note];
			const lines = r.params ? describeParams(r.params) : [];
			if (!lines.length) {
				rows.push([
					m.name,
					r.fromYear,
					'',
					r.paramsError ? `ungültig: ${r.paramsError}` : 'keine Regeln',
					'',
					...meta
				]);
			}
			for (const l of lines) rows.push([m.name, r.fromYear, l.group, l.label, l.value, ...meta]);
		}
		if (!m.rules.length) rows.push([m.name, null, '', 'noch keine Fassung']);
	}
	return { name: 'Fördermodelle', rows, widths: [24, 10, 20, 34, 30, 50, 12, 60] };
}

/** Blatt „Vorsorgeverträge“ (US-17, US-18): Konto, Modell, Person, Kinder. */
function pensionsSheet(views: PensionView[], persons: Map<string, string>): Sheet {
	const rows: Cell[][] = [
		[
			'Konto',
			'Fördermodell',
			'Zulageberechtigt',
			'Geburtsdatum',
			'Erstes Beitragsjahr',
			'Kinder mit Kinderzulage',
			'Staatliche Einzahlung von',
			'bis'
		].map(head)
	];
	for (const v of views) {
		const p = v.pension;
		rows.push([
			v.account.name,
			v.model?.name ?? '',
			p.beneficiaryPersonId ? (persons.get(p.beneficiaryPersonId) ?? '') : '',
			p.birthDate ? { date: p.birthDate } : null,
			p.fromYear,
			p.children
				.map((c) => `${c.name} (${c.birthYear}${c.untilYear ? ` bis ${c.untilYear}` : ''})`)
				.join(', '),
			monthCell(v.stateWindow?.from),
			monthCell(v.stateWindow?.to)
		]);
	}
	return { name: 'Vorsorgeverträge', rows, widths: [24, 24, 18, 12, 12, 40, 14, 12] };
}

/**
 * Blatt „Zulagen“ (US-17, US-19): je Vertrag und Beitragsjahr Eigenbeitrag, erwartete Zulage
 * aufgeschlüsselt, staatliche Einzahlung, erhalten, Differenz, Hinweise. Werte aus
 * `pension-view.ts` (dieselbe Rechnung wie die Seite, T-197).
 */
function subsidiesSheet(views: PensionView[]): Sheet {
	const rows: Cell[][] = [
		[
			'Konto',
			'Beitragsjahr',
			'Fassung ab',
			'Eigenbeitrag',
			'Herkunft',
			'Grundzulage',
			'Kinderzulage',
			'Einmalbonus',
			'Staatliche Einzahlung',
			'Erwartet',
			'Mindesteigenbeitrag',
			'erreicht',
			'Erhalten',
			'Erhalten am',
			'Differenz',
			'Steuervorteil laut Bescheid',
			'Hinweise',
			'Kommentar'
		].map(head)
	];
	for (const v of views) {
		for (const y of v.years) {
			const s = y.subsidy;
			rows.push([
				v.account.name,
				y.year,
				y.rule?.fromYear ?? null,
				{ euro: y.ownCents },
				y.ownSource === 'manual' ? 'von Hand' : y.ownSource === 'plan' ? 'Plan' : 'Sparplan',
				s ? { euro: s.baseCents } : null,
				s ? { euro: s.childCents } : null,
				s?.starterCents ? { euro: s.starterCents } : null,
				euroOrNull(y.stateCents),
				euroOrNull(y.expectedCents),
				euroOrNull(s?.minOwnCents),
				s?.minOwnReached === null || !s ? '' : s.minOwnReached ? 'ja' : 'nein',
				euroOrNull(y.entry?.receivedCents),
				y.entry?.receivedOn ? { date: y.entry.receivedOn } : null,
				euroOrNull(y.differenceCents),
				euroOrNull(y.entry?.taxBenefitCents),
				[...(s?.hints ?? []), ...(y.rule ? [] : ['keine Fassung für dieses Jahr'])].join(' '),
				y.entry?.comment ?? ''
			]);
		}
	}
	return {
		name: 'Zulagen',
		rows,
		widths: [24, 10, 10, 14, 10, 14, 14, 12, 14, 14, 14, 10, 14, 12, 14, 16, 50, 50],
		freezeCols: 2
	};
}

/** Alle Blätter der Datei (Stufe 1 bis 4). */
/**
 * Blatt „Rente“ (Issue #153): Personen, Zeitabschnitte, Bedarf und Einnahmen im Monat in
 * heutiger Kaufkraft (mittleres Szenario), dazu Annahmen, Saldo und Vermögensverlauf aller
 * Szenarien; dieselbe Rechnung wie die Seite.
 */
function retirementSheet(all: RetirementScenarios): Sheet {
	const v = all.middle;
	const names = new Map(v.persons.map((p) => [p.personId, p.name]));
	const scenarioHead = SCENARIOS.map((k) => SCENARIO_LABELS[k]);
	const rates = (label: string, key: keyof Assumptions): Cell[] => [
		label,
		...SCENARIOS.map((k): Cell => ({ pct: all[k].settings[key] / 100_000 }))
	];
	return {
		name: 'Rente',
		widths: [40, 16, 16, 16, 16, 16, 30],
		freezeCols: 1,
		rows: [
			[section('Alle Beträge im Monat in heutiger Kaufkraft')],
			[],
			['Person', 'Geburtsdatum', 'Rente ab'].map(head),
			...v.persons.map((p): Cell[] => [p.name, { date: p.birthDate }, monthShort(p.start)]),
			[],
			['Annahme im Jahr', ...scenarioHead].map(head),
			rates('Inflation', 'inflationMilliPct'),
			rates('Renten steigen um', 'pensionGrowthMilliPct'),
			rates('Rendite ohne Sparplan', 'returnBeforeMilliPct'),
			rates('Rendite in der Rente', 'returnAfterMilliPct'),
			[
				`Saldo ab ${monthShort(v.main.from)}`,
				...SCENARIOS.map((k): Cell => {
					const cents = all[k].main.saldoCents;
					return cents === null ? null : { euro: cents };
				})
			],
			[],
			['Zeitabschnitt', 'Bedarf', 'Einnahmen', 'Gehalt', 'Sparraten', 'Saldo'].map(head),
			...v.phases.map((p): Cell[] => [
				p.to ? `${monthShort(p.from)} bis ${monthShort(p.to)}` : `ab ${monthShort(p.from)}`,
				{ euro: p.needCents },
				{ euro: p.incomeCents },
				euro(p.salaryCents),
				euro(p.savingCents),
				p.saldoCents === null ? null : { euro: p.saldoCents }
			]),
			[],
			[
				`Einnahmen ab ${monthShort(v.main.from)}`,
				'vor Abzügen',
				'nach Abzügen',
				'Krankenversicherung',
				'Pflegeversicherung',
				'Einkommensteuer',
				`Abgeltungsteuer (Regeln von ${v.rules.fromYear})`
			].map(head),
			...v.main.incomes.map((i): Cell[] => [
				i.label,
				{ euro: i.grossCents },
				{ euro: i.netCents },
				{ euro: i.deduction.healthCents },
				{ euro: i.deduction.careCents },
				{ euro: i.deduction.taxCents },
				{ euro: i.deduction.capitalTaxCents }
			]),
			[],
			[
				'Entnahme vor Abzügen',
				'im Monat',
				'ohne Inflationsausgleich',
				'Vermögen heute wert',
				'Vermögen dann',
				'Rendite'
			].map(head),
			...v.draws.map((d): Cell[] => {
				const a = v.assets.find((x) => x.id === d.id);
				return [
					d.name,
					{ euro: d.drawCents },
					{ euro: d.flatCents },
					a ? { euro: a.capitalCents } : null,
					a ? { euro: a.nominalCents } : null,
					a ? { pct: a.returnMilliPct / 100_000 } : null
				];
			}),
			[],
			['Rente laut Mitteilung', 'Betrag', 'Person', 'Art', 'Stand'].map(head),
			...v.incomes.map(({ row }): Cell[] => [
				row.name,
				{ euro: row.amountCents },
				names.get(row.personId) ?? '',
				INCOME_KIND_LABELS[row.kind],
				row.statedOn ? { date: row.statedOn } : null
			]),
			[],
			['Bedarf', 'heute im Plan', 'in der Rente', 'Kategorie', '', '', 'Grund'].map(head),
			...v.lines.map((l): Cell[] => [
				l.name,
				{ euro: l.todayCents },
				l.state === 'open' ? 'offen' : { euro: l.cents },
				l.category,
				null,
				null,
				l.reason
			]),
			...v.settingCosts.map((c): Cell[] => [c.name, null, { euro: c.cents }]),
			...v.extras.map((e): Cell[] => [e.name, null, { euro: e.amountCents }]),
			[],
			['Vermögen am Monatsanfang', ...scenarioHead].map(head),
			...v.wealth.map((p, i): Cell[] => [
				monthShort(p.month),
				...SCENARIOS.map((k): Cell => ({ euro: all[k].wealth[i].cents }))
			])
		]
	};
}

export function exportSheets(data: ExportData): Sheet[] {
	const names = new Map(data.accounts.map((a) => [a.id, a.name]));
	const views = [...data.views].sort((a, b) =>
		b.version.validFrom.localeCompare(a.version.validFrom)
	);
	// Bei mehreren Hauptkonten (in irgendeiner Version): „Frei“ je Hauptkonto als Spalten
	// (E-21), in Kontenreihenfolge über alle Versionen.
	const splitMains = views.some((v) => v.mains.length > 1)
		? data.accounts.filter((a) => views.some((v) => v.mains.some((m) => m.id === a.id)))
		: [];
	const overview: Sheet = {
		name: 'Übersicht',
		widths: [20, 14, 14, 16, 14, 16, 16, 16, ...splitMains.map(() => 16)],
		rows: [
			[
				'Version',
				'Gilt ab',
				'Gilt bis',
				'Zustand',
				'Posten',
				'Einnahmen',
				'Nach Sparen',
				'Frei verfügbar',
				...splitMains.map((a) => `Frei ${a.name}`)
			].map(head),
			...views.map((v): Cell[] => [
				v.version.name,
				monthShort(v.version.validFrom),
				v.version.state.validTo ? monthShort(v.version.state.validTo) : 'offen',
				statusLabel(v.version.state.status, v.version.validFrom) +
					(v.version.state.locked ? ', gesperrt' : ''),
				v.items.length,
				v.cascade ? { euro: v.cascade.income } : null,
				v.cascade ? { euro: v.cascade.afterSaving } : null,
				v.cascade ? { euro: v.cascade.free } : null,
				...splitMains.map((a): Cell => {
					const free = v.cascade?.accounts.get(a.id)?.free;
					return free === undefined ? null : { euro: free };
				})
			]),
			[],
			[
				`Erstellt am ${berlinDateTime(data.now)}. Beträge je Monat (Jahresbeträge ÷ 12), nur Werte, keine Formeln.`
			]
		]
	};
	const categories: Sheet = {
		name: 'Kategorien',
		widths: [28, 20],
		rows: [
			['Kategorie', 'Kaskadenstufe'].map(head),
			...data.categories.map((c): Cell[] => [c.name, STAGE_LABELS[c.stage]])
		]
	};
	const audit: Sheet = {
		name: 'Protokoll',
		widths: [18, 16, 60],
		rows: [
			['Zeitpunkt', 'Person', 'Was'].map(head),
			...data.audit.map((e): Cell[] => [stamp(e.at), e.personName, e.label])
		]
	};
	return [
		overview,
		contractsSheet(data, names),
		accountsSheet(data),
		categories,
		...views.map(planSheet),
		liquiditySheet(views),
		flowsSheet(views, names),
		itemsSheet(views, names),
		balanceMatrixSheet(data.savings),
		balancesSheet(data.savings),
		savingsPlansSheet(data.savings),
		...(data.deposits.length ? [depositsSheet(data.deposits, data.accounts)] : []),
		...(data.loans.length
			? [
					loansSheet(data.loans, names),
					loanDetailsSheet(data.loans),
					...data.loans.map(scheduleSheet)
				]
			: []),
		...(data.models.length ? [modelsSheet(data.models)] : []),
		...(data.retirement ? [retirementSheet(data.retirement)] : []),
		...(data.pensions.length
			? [pensionsSheet(data.pensions, data.persons), subsidiesSheet(data.pensions)]
			: []),
		audit
	];
}

/** Daten für den Export aus der Datenbank laden (eine Abfrage je Tabelle). */
export function loadExportData(db: Db, persons: Map<string, string>, now = new Date()): ExportData {
	const accounts = listAccounts(db);
	const categories = listCategories(db);
	const byPlan = itemsByPlan(listAllItems(db));
	const balances = balancesByAccount(db);
	const sections = sectionsByAccount(db);
	const views = listVersions(db, now).map((v) =>
		buildPlanView(v, byPlan.get(v.id) ?? [], accounts, categories, now, balances)
	);
	const plan = { versions: views.map((v) => v.version), items: byPlan };
	const inflows = loadInflows(db, now, plan);
	const savings = accounts.map((a) =>
		buildAccountSavings(
			a,
			balances.get(a.id) ?? [],
			sections.get(a.id) ?? [],
			now,
			inflows.get(a.id)
		)
	);
	// Protokoll vollständig (SQLite: LIMIT -1 = ohne Grenze).
	return {
		now,
		accounts,
		categories,
		views,
		audit: listAudit(db, -1),
		persons,
		savings,
		deposits: listDeposits(db),
		loans: loadLoanViews(db, now),
		models: listSubsidyModels(db),
		pensions: loadPensionViews(db, now, plan),
		retirement: loadRetirementScenarios(db, now)
	};
}

/**
 * Erzeugt die Datei und protokolliert den Export (wer, wann; US-8). Der Protokolleintrag
 * des aktuellen Exports steht schon in der Datei.
 */
export function exportFinance(
	db: Db,
	actor: Actor,
	persons: Map<string, string>,
	now = new Date()
): { filename: string; data: Buffer } {
	writeAudit(db, {
		actor,
		action: 'export',
		entity: 'export',
		entityId: null,
		label: 'Finanzen als Excel exportiert',
		at: now
	});
	const data = writeXlsx(exportSheets(loadExportData(db, persons, now)));
	return { filename: `Familienfinanzen-${berlinDay(now)}.xlsx`, data };
}

/**
 * Export nur bei Aufruf aus der App selbst (Review S-K5): Browser schicken `Sec-Fetch-Site`;
 * erlaubt sind `same-origin` (Knopf auf der Exportseite) und `none` (Adresse eingetippt).
 * Fehlt der Header (ältere Browser, Werkzeuge), ist der Export erlaubt – die Anmeldung und
 * `sameSite=lax` schützen dann wie überall.
 */
export function exportAllowed(headers: Headers): boolean {
	const site = headers.get('sec-fetch-site');
	return site === null || site === 'same-origin' || site === 'none';
}

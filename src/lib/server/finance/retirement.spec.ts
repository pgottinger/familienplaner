import { beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { finRetirement, finRetirementRule, person } from '../db/schema.ts';
import { createTestDb } from '../db/test-db.ts';
import type { Db } from '../auth/db-type.ts';
import { ALL_MONTHS } from '../../finance/months.ts';
import { itemKey, NO_WHAT_IF, withdrawal } from '../../finance/retirement.ts';
import { BUILT_IN_RULES, type RetirementRules } from '../../finance/retirement-rules.ts';
import { projectCurve } from '../../finance/savings.ts';
import { createSection } from './savings-plans.ts';
import { accountWithdrawal, loadAccountSavings, withdrawalAssumptions } from './savings-view.ts';
import { createAccount, deleteAccount, getAccount } from './accounts.ts';
import { listAudit } from './audit.ts';
import { saveBalances } from './balances.ts';
import { listCategories } from './categories.ts';
import { exportSheets, loadExportData } from './export.ts';
import {
	seedFinanceFixture,
	seedLoanFixture,
	seedPensionFixture,
	seedRetirementFixture,
	seedSavingsFixture
} from './fixture.ts';
import type { AccountFields } from './parse.ts';
import { createItem, createVersion } from './plans.ts';
import {
	assignItems,
	DEFAULT_SETTINGS,
	deletedRetirementLabel,
	deleteRetirementExtra,
	deleteRetirementIncome,
	getRetirementIncome,
	getRetirementSettings,
	listAccountChoices,
	listItemRules,
	listRetirementExtras,
	listRetirementIncomes,
	listRetirementPersons,
	restoreRetirementExtra,
	restoreRetirementIncome,
	saveRetirementExtra,
	saveRetirementIncome,
	saveRetirementSettings,
	setRetirementAccount
} from './retirement.ts';
import {
	parseItemRule,
	parseRetirementExtra,
	parseRetirementIncome,
	parseRetirementSettings,
	RETIREMENT_LIMITS,
	type RetirementIncomeFields,
	type RetirementPersonFields,
	type RetirementSettingsFields
} from './retirement-parse.ts';
import { loadEarlyRetirement } from './early-retirement.ts';
import {
	deleteRuleVersion,
	listRuleVersions,
	markRulesChecked,
	parseRuleVersion,
	restoreRuleVersion,
	ruleFormValues,
	ruleVersionFor,
	saveRuleVersion,
	setReform,
	type RuleVersionFields
} from './retirement-rules.ts';
import {
	calculate,
	loadRetirement,
	loadRetirementScenarios,
	loadSource,
	planCosts,
	salarySuggestions
} from './retirement-view.ts';

/** Issue #153: Rentenrechnung. Nur erfundene Daten. */
const NOW = new Date('2026-12-18T10:00:00Z');
const LATER = new Date('2026-12-18T10:05:00Z');
const T = NOW.getTime();
let db: Db;
let anna: { id: string; name: string };
let ben: { id: string; name: string };
let tom: { id: string; name: string };

function addPerson(name: string, role: 'parent' | 'child' = 'parent') {
	return db
		.insert(person)
		.values({ name, kuerzel: name.slice(0, 2), farbe: '#2563eb', pinHash: 'x', role })
		.returning({ id: person.id, name: person.name })
		.get();
}

const personFields = (
	personId: string,
	birthDate: string,
	extra: Partial<RetirementPersonFields> = {}
): RetirementPersonFields => ({
	personId,
	birthDate,
	retireAgeMonths: 804,
	insurance: 'statutory',
	insuranceCents: 0,
	insuranceSubsidyCents: 0,
	insuranceGrowthMilliPct: 4000,
	salaryCents: null,
	...extra
});

/** Ohne Inflation und Rendite lässt sich alles von Hand nachrechnen. */
const FLAT: RetirementSettingsFields = {
	...DEFAULT_SETTINGS,
	inflationMilliPct: 0,
	pensionGrowthMilliPct: 0,
	returnBeforeMilliPct: 0,
	returnAfterMilliPct: 0,
	rentGrowthMilliPct: 0
};

const incomeFields = (extra: Partial<RetirementIncomeFields> = {}): RetirementIncomeFields => ({
	personId: anna.id,
	kind: 'company',
	name: 'Betriebsrente',
	amountCents: 40_000,
	reachedCents: null,
	statedOn: null,
	valueBasis: 'today',
	payout: 'monthly',
	fromMonth: null,
	growthMilliPct: 0,
	tax: null,
	note: '',
	...extra
});

function setup(
	settings: Partial<RetirementSettingsFields> = {},
	persons = [personFields(anna.id, '1984-08-14')]
) {
	const keys = planCosts(db, NOW).costs.map((c) => itemKey(c.name));
	const r = saveRetirementSettings(
		db,
		{ settings: { ...FLAT, ...settings }, persons },
		null,
		keys,
		anna,
		NOW
	);
	expect(r.ok).toBe(true);
}

function account(name: string, extra: Partial<AccountFields> = {}) {
	const r = createAccount(
		db,
		{
			name,
			kind: 'depot',
			bank: '',
			ownerPersonId: null,
			description: '',
			isMain: false,
			liquidity: false,
			cycleStartDay: 1,
			startBalanceCents: 0,
			startFromBalance: false,
			bufferCents: 0,
			...extra
		},
		anna,
		NOW
	);
	if (!r.ok) throw new Error(r.error);
	return r.id;
}

function balance(accountId: string, balanceCents: number) {
	const row = { accountId, balanceCents, contributionCents: null, comment: '', loadedAt: null };
	const r = saveBalances(db, '2026-11', [row], anna, NOW);
	if (!r.ok) throw new Error(r.error);
}

function form(values: Record<string, string>) {
	const f = new FormData();
	for (const [k, v] of Object.entries(values)) f.set(k, v);
	return f;
}

beforeEach(() => {
	db = createTestDb();
	anna = addPerson('Anna');
	ben = addPerson('Ben');
	tom = addPerson('Tom', 'child');
});

describe('Einstellungen speichern', () => {
	it('legt Einstellungen und Personen an und ordnet vorhandene Posten automatisch zu', () => {
		const r = saveRetirementSettings(
			db,
			{ settings: FLAT, persons: [personFields(anna.id, '1984-08-14')] },
			null,
			['strom', 'strom', 'essen'],
			anna,
			NOW
		);
		expect(r).toEqual({ ok: true, id: 'main' });
		expect(getRetirementSettings(db)).toMatchObject({
			...FLAT,
			jointTax: true,
			reform: false
		});
		expect([...listItemRules(db)].map(([k, v]) => [k, v.mode])).toEqual([
			['strom', 'auto'],
			['essen', 'auto']
		]);
	});

	it('spätere Änderungen ordnen neue Posten nicht zu und ersetzen die Personen', () => {
		setup({}, [personFields(anna.id, '1984-08-14'), personFields(ben.id, '1982-03-03')]);
		const r = saveRetirementSettings(
			db,
			{
				settings: { ...FLAT, consume: false },
				persons: [personFields(ben.id, '1982-03-04', { insurance: 'voluntary' })]
			},
			T,
			['neu'],
			anna,
			LATER
		);
		expect(r.ok).toBe(true);
		expect(listItemRules(db).has('neu')).toBe(false);
		expect(listRetirementPersons(db)).toMatchObject([
			{ name: 'Ben', birthDate: '1982-03-04', insurance: 'voluntary' }
		]);
	});

	it('lehnt einen veralteten Stand ab', () => {
		setup();
		const again = { settings: FLAT, persons: [personFields(anna.id, '1984-08-14')] };
		expect(saveRetirementSettings(db, again, null, [], anna, LATER)).toMatchObject({
			ok: false,
			field: 'form'
		});
		expect(saveRetirementSettings(db, again, T - 1, [], anna, LATER).ok).toBe(false);
	});

	it('beim Löschen einer Person verschwinden ihre Angaben und Einnahmen', () => {
		setup();
		saveRetirementIncome(db, null, incomeFields(), null, ben, NOW);
		db.delete(person).where(eq(person.id, anna.id)).run();
		expect(listRetirementPersons(db)).toEqual([]);
		expect(listRetirementIncomes(db)).toEqual([]);
		expect(loadRetirement(db, NOW)).toBeNull();
	});
});

describe('Einnahmen speichern', () => {
	it('anlegen, ändern, löschen und zurückholen', () => {
		const c = saveRetirementIncome(db, null, incomeFields(), null, anna, NOW);
		if (!c.ok) throw new Error(c.error);
		const change = incomeFields({ name: 'Pensionskasse' });
		expect(saveRetirementIncome(db, c.id, change, T - 1, anna, LATER)).toMatchObject({
			ok: false,
			field: 'form'
		});
		expect(saveRetirementIncome(db, c.id, change, T, anna, LATER).ok).toBe(true);
		expect(getRetirementIncome(db, c.id)?.name).toBe('Pensionskasse');
		const d = deleteRetirementIncome(db, c.id, anna, LATER);
		if (!d.ok) throw new Error(d.error);
		expect(listRetirementIncomes(db)).toEqual([]);
		const label = (who: typeof anna) =>
			deletedRetirementLabel(db, 'retirement_income', d.token, who, LATER);
		expect(label(anna)).toBe('Pensionskasse');
		expect(label(ben)).toBeNull();
		expect(restoreRetirementIncome(db, d.token, ben, LATER).ok).toBe(false);
		expect(restoreRetirementIncome(db, d.token, anna, LATER)).toEqual({ ok: true, id: c.id });
		expect(restoreRetirementIncome(db, d.token, anna, LATER).ok).toBe(false);
		expect(getRetirementIncome(db, c.id)?.amountCents).toBe(40_000);
	});

	it('je Person gibt es höchstens eine gesetzliche Rente, auch beim Zurückholen', () => {
		const s = incomeFields({ kind: 'statutory', name: 'Gesetzliche Rente', reachedCents: 1 });
		const first = saveRetirementIncome(db, null, s, null, anna, NOW);
		if (!first.ok) throw new Error(first.error);
		expect(saveRetirementIncome(db, null, s, null, anna, NOW)).toMatchObject({
			ok: false,
			error: 'Für Anna gibt es schon eine gesetzliche Rente.'
		});
		const other = saveRetirementIncome(db, null, { ...s, personId: ben.id }, null, anna, NOW);
		if (!other.ok) throw new Error(other.error);
		expect(saveRetirementIncome(db, other.id, s, T, anna, NOW).ok).toBe(false);
		const d = deleteRetirementIncome(db, first.id, anna, NOW);
		if (!d.ok) throw new Error(d.error);
		saveRetirementIncome(db, null, s, null, anna, NOW);
		expect(restoreRetirementIncome(db, d.token, anna, NOW).ok).toBe(false);
	});

	it('hält die Grenze für Einnahmen ein', () => {
		for (let i = 0; i < RETIREMENT_LIMITS.incomes; i++) {
			expect(saveRetirementIncome(db, null, incomeFields(), null, anna, NOW).ok).toBe(true);
		}
		expect(saveRetirementIncome(db, null, incomeFields(), null, anna, NOW).ok).toBe(false);
	});

	it('unbekannte Einträge ergeben einen Fehler', () => {
		expect(saveRetirementIncome(db, 'x', incomeFields(), T, anna, NOW).ok).toBe(false);
		expect(deleteRetirementIncome(db, 'x', anna, NOW).ok).toBe(false);
	});
});

describe('Bedarf und Konten speichern', () => {
	it('zusätzlicher Bedarf: anlegen, ändern, löschen, zurückholen', () => {
		const a = saveRetirementExtra(db, null, { name: 'Reisen', amountCents: 1 }, anna, NOW);
		if (!a.ok) throw new Error(a.error);
		saveRetirementExtra(db, null, { name: 'Gesundheit', amountCents: 2 }, anna, NOW);
		saveRetirementExtra(db, a.id, { name: 'Urlaub', amountCents: 3 }, anna, NOW);
		const d = deleteRetirementExtra(db, a.id, anna, NOW);
		if (!d.ok) throw new Error(d.error);
		expect(listRetirementExtras(db).map((e) => e.name)).toEqual(['Gesundheit']);
		expect(restoreRetirementExtra(db, d.token, anna, NOW).ok).toBe(true);
		expect(restoreRetirementExtra(db, d.token, anna, NOW).ok).toBe(false);
		// Gleiche Stelle wie vorher.
		expect(listRetirementExtras(db).map((e) => e.name)).toEqual(['Urlaub', 'Gesundheit']);
		expect(saveRetirementExtra(db, 'x', { name: 'A', amountCents: 1 }, anna, NOW).ok).toBe(false);
		expect(deleteRetirementExtra(db, 'x', anna, NOW).ok).toBe(false);
	});

	it('hält die Grenze für zusätzlichen Bedarf ein, auch beim Zurückholen', () => {
		const add = () => saveRetirementExtra(db, null, { name: 'A', amountCents: 1 }, anna, NOW);
		const first = add();
		if (!first.ok) throw new Error(first.error);
		const d = deleteRetirementExtra(db, first.id, anna, NOW);
		if (!d.ok) throw new Error(d.error);
		for (let i = 0; i < RETIREMENT_LIMITS.extras; i++) expect(add().ok).toBe(true);
		expect(add().ok).toBe(false);
		expect(restoreRetirementExtra(db, d.token, anna, NOW).ok).toBe(false);
	});

	it('Posten zuordnen überschreibt die alte Zuordnung', () => {
		const item = [{ key: 'strom', name: 'Strom' }];
		expect(assignItems(db, [], { mode: 'keep', amountCents: null }, anna, NOW).ok).toBe(false);
		assignItems(db, item, { mode: 'keep', amountCents: null }, anna, NOW);
		assignItems(db, item, { mode: 'amount', amountCents: 500 }, anna, NOW);
		expect(listItemRules(db).get('strom')).toEqual({ mode: 'amount', amountCents: 500 });
	});

	it('Konten zählen mit oder nicht; beim Löschen des Kontos geht die Auswahl mit', () => {
		account('Giro', { kind: 'giro' }); // das erste Konto ist Hauptkonto
		const id = account('ETF');
		expect(setRetirementAccount(db, 'x', false, anna, NOW).ok).toBe(false);
		setRetirementAccount(db, id, false, anna, NOW);
		expect(listAccountChoices(db).get(id)).toBe(false);
		expect(deleteAccount(db, id, anna, NOW).ok).toBe(true);
		expect(listAccountChoices(db).size).toBe(0);
	});

	it('das Protokoll nennt weder Beträge noch Geburtsdaten', () => {
		setup();
		saveRetirementIncome(db, null, incomeFields({ amountCents: 98_765 }), null, anna, NOW);
		saveRetirementExtra(db, null, { name: 'Reisen', amountCents: 98_765 }, anna, NOW);
		assignItems(
			db,
			[{ key: 'strom', name: 'Strom' }],
			{ mode: 'amount', amountCents: 98_765 },
			anna,
			NOW
		);
		const labels = listAudit(db).filter((a) => a.entity === 'retirement');
		expect(labels).toHaveLength(4);
		expect(labels.map((l) => l.label).join('\n')).not.toMatch(/987|1984|€/);
	});
});

describe('Rente berechnen', () => {
	/** Plan mit Strom 100 €, Kita (Kinder) 50 €, Sparrate 200 € ins ETF-Depot. */
	function plan() {
		const giro = account('Giro', { kind: 'giro', isMain: true });
		const etf = account('ETF-Depot');
		const v = createVersion(db, { name: '2026', validFrom: '2026-01', copyFrom: null }, anna, NOW);
		if (!v.ok) throw new Error(v.error);
		const cat = new Map(listCategories(db).map((c) => [c.name, c.id]));
		const item = (
			name: string,
			category: string,
			cents: number,
			kind: 'expense' | 'transfer' = 'expense'
		) => {
			const r = createItem(
				db,
				v.id,
				{
					kind,
					name,
					categoryId: cat.get(category)!,
					basis: 'month',
					legs: [
						{ accountId: giro, amountCents: -cents },
						...(kind === 'transfer' ? [{ accountId: etf, amountCents: cents }] : [])
					],
					bookingDay: null,
					dueMonths: ALL_MONTHS,
					validFrom: null,
					validTo: null,
					endUncertain: false,
					provider: '',
					contractNumber: '',
					taxRelevant: false,
					description: '',
					loanId: null,
					loanPart: null
				},
				anna,
				NOW
			);
			if (!r.ok) throw new Error(r.error);
		};
		item('Strom', 'Haus', 10_000);
		item('Kita', 'Kinder', 5_000);
		item('ETF Eltern', 'Sparen', 20_000, 'transfer');
		return { giro, etf, item };
	}

	it('ohne Einstellungen gibt es kein Ergebnis und kein Blatt im Export', () => {
		expect(loadRetirement(db, NOW)).toBeNull();
		const sheets = exportSheets(loadExportData(db, new Map(), NOW));
		expect(sheets.some((s) => s.name === 'Rente')).toBe(false);
	});

	it('ohne Plan, Renten und Konten ist alles 0', () => {
		setup();
		const v = loadRetirement(db, NOW)!;
		expect(v).toMatchObject({ planName: null, needCents: 0, last: '2051-09' });
		expect(v.main).toMatchObject({ incomeCents: 0, saldoCents: 0, from: '2051-09', to: null });
	});

	it('von Hand nachgerechnet: Bedarf, Vermögen aus Sparraten, Entnahme und Saldo', () => {
		const { etf } = plan();
		balance(etf, 1_000_000);
		setup({ reserveCents: 100_000, maintenanceCents: 30_000 });
		saveRetirementExtra(db, null, { name: 'Reisen', amountCents: 20_000 }, anna, NOW);
		saveRetirementIncome(db, null, incomeFields(), null, anna, NOW);
		const v = loadRetirement(db, NOW)!;
		// Strom 100 + Reisen 200 + Instandhaltung 300; Kita und Sparrate fallen weg.
		expect(v.needCents).toBe(60_000);
		expect(v.lines.map((l) => [l.name, l.state])).toEqual([
			['Strom', 'keep'],
			['Kita', 'drop'],
			['ETF Eltern', 'drop']
		]);
		// 10.000 € + 297 Raten zu 200 € (12/2026 bis 08/2051) − 1.000 € Notgroschen
		expect(v.assets).toMatchObject([
			{ name: 'ETF-Depot', capitalCents: 1_000_000 + 297 * 20_000, rateCents: 20_000 }
		]);
		expect(v.assetsCents).toBe(6_840_000);
		// Bis Anna 95 ist: 09/2051 bis 08/2079 = 336 Monate
		expect(v.consumeUntil).toBe('2079-08');
		expect(v.assetsDrawCents).toBe(Math.round(6_840_000 / 336));
		// Betriebsrente 400 €: 17,5 % auf 202,25 € über dem Freibetrag (2026: 197,75 €) und 3,6 %
		// Pflege auf alles. Steuern fallen nicht an: Alles bleibt unter dem Grundfreibetrag, und
		// ohne Rendite gibt es keine Gewinne.
		const health = Math.round((40_000 - 19_775) * 0.175);
		const net = 40_000 - health - 1_440 + Math.round(6_840_000 / 336);
		expect(v.rules.fromYear).toBe(2026);
		expect(v.main.incomeCents).toBe(net);
		expect(v.main.saldoCents).toBe(net - 60_000);
	});

	it('ohne Verzehr und ohne Ertrag über der Inflation gibt es keine Entnahme', () => {
		const { etf } = plan();
		balance(etf, 1_000_000);
		setup({ consume: false });
		const v = loadRetirement(db, NOW)!;
		expect(v.assetsCents).toBeGreaterThan(0);
		expect(v.assetsDrawCents).toBe(0);
	});

	/** Zwei Konten mit bekanntem Stand; Sparplan nur mit Rendite, ohne Rate. */
	function pots() {
		account('Giro', { kind: 'giro' });
		const etf = account('ETF');
		const tg = account('Tagesgeld', { kind: 'savings' });
		const av = account('AV-Depot', { kind: 'pension' });
		balance(etf, 3_360_000);
		balance(tg, 672_000);
		balance(av, 6_720_000);
		return { etf, tg, av };
	}

	it('jedes Konto hat eine eigene Entnahme, der Notgroschen kommt zuerst vom Sparkonto', () => {
		pots();
		setup({ reserveCents: 1_008_000 });
		const v = loadRetirement(db, NOW)!;
		expect(
			new Map(v.draws.map((d) => [d.name, [d.reserveCents, d.drawCents, d.flatCents]]))
		).toEqual(
			new Map([
				['AV-Depot', [0, 20_000, 20_000]],
				['Tagesgeld', [672_000, 0, 0]],
				['ETF', [336_000, 9_000, 9_000]]
			])
		);
		expect(v.assetsDrawCents).toBe(9_000);
		expect(v.main.incomes.map((i) => i.label).sort()).toEqual(['AV-Depot', 'ETF']);
	});

	it('Altersvorsorge ist getrennt einstellbar und endet sichtbar, wenn sie kürzer reicht', () => {
		pots();
		setup({ consume: false, returnAfterMilliPct: 3000, pensionUntilAge: 85 });
		const v = loadRetirement(db, NOW)!;
		// ETF ohne Verzehr, ohne Inflation: nur der Ertrag; AV-Depot 18 Jahre aufgebraucht
		const draw = new Map(v.draws.map((d) => [d.name, d.drawCents]));
		expect(draw.get('ETF')).toBe(withdrawal(3_360_000, 3000, 0, null));
		expect(draw.get('AV-Depot')).toBe(withdrawal(6_720_000, 3000, 0, 216));
		expect(v.phases.map((p) => [p.from, p.to])).toEqual([
			['2051-09', '2069-08'],
			['2069-09', null]
		]);
		expect(v.phases[1].incomes.some((i) => i.label === 'AV-Depot')).toBe(false);
	});

	it('beide ohne Verzehr: kein Ende im Zeitplan', () => {
		pots();
		setup({ consume: false, pensionConsume: false, returnAfterMilliPct: 3000 });
		const v = loadRetirement(db, NOW)!;
		expect(v.phases).toHaveLength(1);
		expect(v.draws.find((d) => d.name === 'AV-Depot')?.drawCents).toBe(
			withdrawal(6_720_000, 3000, 0, null)
		);
	});

	it.each([
		['mit Verzehr', true],
		['ohne Verzehr', false]
	])(
		'Depot und Rente nennen bei gleichem Beginn und gleicher Dauer dieselbe Entnahme: %s',
		(_, consume) => {
			const { etf } = pots();
			const rate = {
				fromMonth: '2026-01',
				startBalanceCents: null,
				rateCents: 30_000,
				rateMonths: ALL_MONTHS,
				returnMilliPct: 6000,
				targetCents: null,
				targetMonth: null,
				comment: ''
			};
			const end = { ...rate, fromMonth: '2051-09', rateCents: 0 };
			for (const x of [rate, end]) expect(createSection(db, etf, x, anna, NOW).ok).toBe(true);
			// Anna ist 67 bei Rentenbeginn: Verzehr bis 92 sind 25 Jahre.
			const rates = { inflationMilliPct: 2500, returnAfterMilliPct: 4000 };
			setup({ ...rates, consume, consumeUntilAge: 92 });
			const s = loadAccountSavings(db, getAccount(db, etf)!, NOW);
			const plan = accountWithdrawal(s, NOW, withdrawalAssumptions(db))!.plan!;
			const v = loadRetirement(db, NOW)!;
			expect(plan.start.month).toBe(v.drawFrom);
			const asset = v.assets.find((a) => a.id === etf)!;
			expect(plan).toMatchObject({
				nominalCents: asset.nominalCents,
				capitalCents: asset.capitalCents
			});
			const { drawCents, flatCents } = v.draws.find((d) => d.id === etf)!;
			expect(drawCents).toBeGreaterThan(0);
			expect(plan.variants.find((x) => x.years === (consume ? 25 : null))).toMatchObject({
				drawCents,
				flatCents
			});
		}
	);

	it('ohne Inflationsausgleich ist die Entnahme am Anfang höher, der Saldo bleibt gleich', () => {
		pots();
		setup({ consume: false, returnAfterMilliPct: 3000, inflationMilliPct: 2000 });
		const v = loadRetirement(db, NOW)!;
		const etf = v.draws.find((d) => d.name === 'ETF')!;
		const asset = v.assets.find((a) => a.name === 'ETF')!;
		expect(etf.drawCents).toBe(withdrawal(asset.capitalCents, 3000, 2000, null));
		expect(etf.flatCents).toBe(withdrawal(asset.capitalCents, 3000, 0, null));
		expect(etf.flatCents).toBeGreaterThan(etf.drawCents * 2);
		expect(asset.nominalCents).toBeGreaterThan(asset.capitalCents);
		expect(v.main.incomes.find((i) => i.label === 'ETF')?.grossCents).toBe(etf.drawCents);
	});

	it('mit Sparplan gilt dessen Rendite, sonst die aus den Einstellungen', () => {
		const { etf } = pots();
		const section = {
			fromMonth: '2026-01',
			startCents: null,
			rateCents: 0,
			rateMonths: ALL_MONTHS,
			returnMilliPct: 7000,
			targetCents: null,
			targetMonth: null
		};
		expect(createSection(db, etf, { ...section, startBalanceCents: null }, anna, NOW).ok).toBe(
			true
		);
		setup({ returnBeforeMilliPct: 5000 });
		const v = loadRetirement(db, NOW)!;
		expect(new Map(v.assets.map((a) => [a.name, a.returnMilliPct]))).toEqual(
			new Map([
				['ETF', 7000],
				['Tagesgeld', 0],
				['AV-Depot', 5000]
			])
		);
		const curve = projectCurve([section], { month: '2026-11', cents: 3_360_000 }, '2051-08');
		expect(v.assets.find((a) => a.name === 'ETF')?.nominalCents).toBe(curve.at(-1)?.cents);
	});

	it('Konten von Kindern zählen nicht, abgewählte auch nicht, Giro nie', () => {
		account('ETF Tom', { ownerPersonId: tom.id });
		const etf = account('ETF Eltern');
		account('Giro', { kind: 'giro' });
		setup();
		const included = () => loadRetirement(db, NOW)!.assets.map((a) => [a.name, a.included]);
		expect(new Map(included() as [string, boolean][])).toEqual(
			new Map([
				['ETF Tom', false],
				['ETF Eltern', true]
			])
		);
		setRetirementAccount(db, etf, false, anna, NOW);
		expect(included().every(([, on]) => on === false)).toBe(true);
	});

	it('ein später angelegter Posten ist offen und zählt noch nicht', () => {
		const { item } = plan();
		setup();
		item('Fitnessstudio', 'Haus', 2_990);
		const v = loadRetirement(db, NOW)!;
		expect(v.lines.find((l) => l.name === 'Fitnessstudio')?.state).toBe('open');
		expect(v.needCents).toBe(10_000);
	});

	it('gesetzliche Rente mit Abschlag und Hinweis auf eine alte Renteninformation', () => {
		setup({}, [personFields(anna.id, '1984-08-14', { retireAgeMonths: 65 * 12 })]);
		saveRetirementIncome(
			db,
			null,
			incomeFields({
				kind: 'statutory',
				amountCents: 148_000,
				reachedCents: 69_000,
				statedOn: '2024-05-12'
			}),
			null,
			anna,
			NOW
		);
		const [i] = loadRetirement(db, NOW)!.incomes;
		expect(i).toMatchObject({ from: '2049-09', outdated: true });
		expect(i.adjustment).toBeCloseTo(-0.072);
		// 328 Monate vom Brief bis zur Regelaltersgrenze, davon 304 mit Beiträgen
		expect(i.grossCents).toBe(Math.round((69_000 + (79_000 * 304) / 328) * 0.928));
	});

	it('eine einmalige Auszahlung geht ins Vermögen statt in die Einnahmen', () => {
		setup();
		saveRetirementIncome(
			db,
			null,
			incomeFields({ kind: 'private', payout: 'once', amountCents: 3_360_000 }),
			null,
			anna,
			NOW
		);
		const v = loadRetirement(db, NOW)!;
		expect(v.assetsCents).toBe(3_360_000);
		expect(v.main.incomes).toMatchObject([
			{ label: 'Betriebsrente', group: 'assets', grossCents: 10_000 }
		]);
	});

	it('Miete und private Krankenversicherung nach Zuschuss kommen aus den Einstellungen', () => {
		setup({ housing: 'rent', rentCents: 115_000, maintenanceCents: 35_000 }, [
			personFields(anna.id, '1984-08-14', {
				insurance: 'private',
				insuranceCents: 62_000,
				insuranceSubsidyCents: 12_000,
				insuranceGrowthMilliPct: 0
			})
		]);
		const v = loadRetirement(db, NOW)!;
		expect(v.settingCosts.map((c) => [c.name, c.cents])).toEqual([
			['Miete', 115_000],
			['Private Krankenversicherung Anna', 50_000]
		]);
		expect(v.needCents).toBe(165_000);
	});

	it('Fixture: Kredit endet vor der Rente, Übergangszeit mit Gehalt, Altersvorsorge zählt', () => {
		const persons = new Map([
			['Anna', anna.id],
			['Ben', ben.id],
			['Tom', tom.id]
		]);
		const seeded = seedFinanceFixture(db, anna, persons, NOW);
		seedSavingsFixture(db, anna, seeded);
		seedLoanFixture(db, anna, seeded);
		seedPensionFixture(db, anna, seeded, persons, NOW);
		seedRetirementFixture(db, anna, persons, NOW);
		const v = loadRetirement(db, NOW)!;
		expect([v.first, v.last]).toEqual(['2053-04', '2055-05']);
		expect(v.phases.map((p) => p.kind)).toEqual(['transition', 'retired']);
		expect(v.phases[0]).toMatchObject({ salaryCents: 250_000, working: ['Anna'] });
		expect(v.phases[0].savingCents).toBeGreaterThan(0);
		expect(v.loans[0].end! < v.last).toBe(true);
		expect(v.lines.some((l) => l.reason.startsWith('Kredit endet'))).toBe(true);
		expect(v.lines.some((l) => l.state === 'open')).toBe(false);
		expect(v.main.incomes.map((i) => i.group)).toEqual(
			expect.arrayContaining(['statutory', 'company', 'pension_account', 'assets'])
		);
		expect(v.incomes.filter((i) => i.outdated)).toHaveLength(1);
		// Der Export nutzt dieselbe Rechnung.
		const sheet = exportSheets(loadExportData(db, persons, NOW)).find((s) => s.name === 'Rente')!;
		expect(sheet.rows).toContainEqual(
			expect.arrayContaining([
				'ab 05/2055',
				{ euro: v.main.needCents },
				{ euro: v.main.incomeCents },
				{ euro: v.main.saldoCents }
			])
		);
		// Die Szenarien liegen in der erwarteten Reihenfolge, das Vermögen endet beim Notgroschen.
		const all = loadRetirementScenarios(db, NOW)!;
		expect(all.middle).toEqual(v);
		expect(all.cautious.main.saldoCents!).toBeLessThan(v.main.saldoCents! - 1_000);
		expect(all.optimistic.main.saldoCents!).toBeGreaterThan(v.main.saldoCents! + 1_000);
		expect(all.optimistic.wealth.map((w) => w.month)).toEqual(v.wealth.map((w) => w.month));
		expect(v.wealth.at(-1)!.cents).toBe(1_000_000);
		expect(Math.max(...v.wealth.map((w) => w.cents))).toBe(v.wealthCents);
		const wealthRow = ['05/2055', all.cautious, v, all.optimistic].map((x) =>
			typeof x === 'string' ? x : { euro: x.wealthCents }
		);
		expect(sheet.rows).toContainEqual(wealthRow);
		// Gehälter aus dem Plan als Vorschlag, Personen ohne eigene Einnahme bekommen 0.
		const salaries = salarySuggestions(db, [anna, ben, tom], NOW);
		expect(salaries.get(ben.id)).toBeGreaterThan(0);
		expect(salaries.get(tom.id)).toBe(0);
	});
});

describe('Szenarien und Ausprobieren', () => {
	const tryOut = (q: string) => loadRetirementScenarios(db, NOW, new URLSearchParams(q))!;

	it('ohne Einstellungen gibt es keine Szenarien', () => {
		expect(loadRetirementScenarios(db, NOW)).toBeNull();
	});

	it('eigene Szenarien werden gespeichert, vorher gilt der Vorschlag aus „mittel“', () => {
		const cautious = {
			inflationMilliPct: 3000,
			pensionGrowthMilliPct: 1000,
			returnBeforeMilliPct: 2000,
			returnAfterMilliPct: 1000
		};
		const scenarios = { ...DEFAULT_SETTINGS.scenarios, cautious };
		setup({ ...DEFAULT_SETTINGS, scenarios });
		expect(getRetirementSettings(db)?.scenarios).toEqual(scenarios);
		expect(loadRetirementScenarios(db, NOW)!.cautious.settings).toMatchObject(cautious);
		// Bestand vor Stufe 2: Die Spalten sind leer.
		db.update(finRetirement)
			.set({
				returnBeforeMilliPct: 4000,
				cautiousInflationMilliPct: null,
				cautiousPensionGrowthMilliPct: null,
				cautiousReturnBeforeMilliPct: null,
				cautiousReturnAfterMilliPct: null
			})
			.run();
		expect(getRetirementSettings(db)?.scenarios.cautious).toEqual({
			inflationMilliPct: 2500,
			pensionGrowthMilliPct: 2000,
			returnBeforeMilliPct: 2000,
			returnAfterMilliPct: 2000
		});
	});

	it('das Szenario verschiebt die Rendite aus dem Sparplan eines Depots, nicht die Zinsen', () => {
		const etf = account('ETF');
		const tg = account('Tagesgeld', { kind: 'savings' });
		const section = {
			fromMonth: '2026-01',
			startCents: null,
			rateCents: 0,
			rateMonths: ALL_MONTHS,
			targetCents: null,
			targetMonth: null,
			startBalanceCents: null
		};
		createSection(db, etf, { ...section, returnMilliPct: 7000 }, anna, NOW);
		createSection(db, tg, { ...section, returnMilliPct: 2000 }, anna, NOW);
		setup({ ...DEFAULT_SETTINGS });
		const all = loadRetirementScenarios(db, NOW)!;
		const returns = (v: typeof all.middle) => v.assets.map((a) => [a.name, a.returnMilliPct]);
		expect(new Map(returns(all.cautious) as [string, number][])).toEqual(
			new Map([
				['ETF', 5000],
				['Tagesgeld', 2000]
			])
		);
		expect(all.optimistic.returnRange).toEqual([8500, 8500]);
	});

	it('200 € mehr im Monat, von Hand nachgerechnet; gespeichert wird nichts', () => {
		setup();
		const before = getRetirementSettings(db);
		const all = tryOut('sparen=200');
		// 01/2027 bis 08/2051 = 296 Raten, Entnahme über 336 Monate, keine Gewinne
		expect(all.middle.wealthCents).toBe(296 * 20_000);
		const draw = Math.round((296 * 20_000) / 336);
		expect(all.middle.main.incomes).toMatchObject([
			{ id: 'whatif', label: '200 € mehr sparen', grossCents: draw }
		]);
		expect(all.middle.main.saldoCents).toBe(draw);
		expect(all.planned.main.saldoCents).toBe(0);
		expect(getRetirementSettings(db)).toEqual(before);
		expect(loadRetirement(db, NOW)!.main.saldoCents).toBe(0);
	});

	it('mehr sparen zählt in der Übergangszeit als Sparrate', () => {
		setup({}, [
			personFields(anna.id, '1984-08-14', { salaryCents: 100_000 }),
			personFields(ben.id, '1982-03-03')
		]);
		expect(tryOut('sparen=100').middle.phases[0]).toMatchObject({
			savingCents: 10_000,
			saldoCents: 90_000
		});
	});

	it('ein anderes Rentenalter gilt nur für Personen, die noch arbeiten', () => {
		setup({}, [
			personFields(anna.id, '1984-08-14'),
			personFields(ben.id, '1955-03-03', { retireAgeMonths: 792 })
		]);
		const all = tryOut('alter=65');
		expect(all.whatIf.ageYears).toBe(65);
		expect(all.middle.persons.map((p) => [p.name, p.start])).toEqual([
			['Anna', '2049-09'],
			['Ben', '2021-04']
		]);
		expect(all.planned.last).toBe('2051-09');
	});

	it('Vermögensverlauf: steigt mit den Raten, sinkt mit der Entnahme bis zum Notgroschen', () => {
		const etf = account('ETF');
		balance(etf, 3_460_000);
		setup({ reserveCents: 100_000 });
		const v = loadRetirement(db, NOW)!;
		const at = (month: string) => v.wealth.find((p) => p.month === month)?.cents;
		expect(v.wealth[0]).toEqual({ month: '2026-12', cents: 3_460_000 });
		expect(at('2051-09')).toBe(3_460_000);
		// 33.600 € über 336 Monate = 100 € im Monat; bis 01/2060 sind es 100 Entnahmen.
		expect(at('2060-01')).toBe(3_460_000 - 100 * 10_000);
		expect(v.wealth.at(-1)).toEqual({ month: '2079-09', cents: 100_000 });
	});

	it('eine Auszahlung zählt im Verlauf erst, wenn sie da ist', () => {
		const once = (name: string, fromMonth: string) =>
			saveRetirementIncome(
				db,
				null,
				incomeFields({ kind: 'private', name, payout: 'once', amountCents: 3_360_000, fromMonth }),
				null,
				anna,
				NOW
			);
		setup();
		once('Früh', '2040-06');
		once('Spät', '2055-06');
		const v = loadRetirement(db, NOW)!;
		const at = (month: string) => v.wealth.find((p) => p.month === month)?.cents;
		expect([at('2040-01'), at('2041-01')]).toEqual([0, 3_360_000]);
		// Beide zusammen 200 € im Monat; „Spät“ fehlt noch.
		expect(at('2051-09')).toBe(3_360_000);
		expect(at('2055-01')).toBe(3_360_000 - 40 * 20_000);
		expect(at('2056-01')).toBe(6_720_000 - 52 * 20_000);
	});

	it('wer schon in Rente ist: Der Verlauf beginnt heute mit der Entnahme', () => {
		balance(account('ETF'), 1_000_000);
		setup({ consume: false, pensionConsume: false }, [personFields(anna.id, '1955-08-14')]);
		const all = loadRetirementScenarios(db, NOW)!;
		expect(all.options.names).toEqual([]);
		expect(all.middle).toMatchObject({ drawFrom: '2026-12', wealthCents: 1_000_000 });
		expect(all.middle.wealth.at(-1)).toEqual({ month: '2050-09', cents: 1_000_000 });
	});
});

describe('Formulare', () => {
	const settingsForm = (extra: Record<string, string> = {}) =>
		form({
			consume: 'yes',
			consumeUntilAge: '95',
			pensionConsume: 'no',
			reserve: '10.000',
			housing: 'owned',
			inflation: '2,0',
			returnBefore: '5',
			'birthDate-a': '1984-08-14',
			'retireYears-a': '67',
			'insurance-a': 'statutory',
			...extra
		});

	it('Einstellungen: Personen ohne Geburtsdatum zählen nicht mit', () => {
		const r = parseRetirementSettings(settingsForm({ loaded: '5' }), ['a', 'b']);
		expect(r.errors).toEqual({});
		expect(r.loaded).toBe(5);
		expect(r.fields?.settings).toMatchObject({
			consume: true,
			pensionConsume: false,
			pensionUntilAge: 95,
			reserveCents: 1_000_000,
			inflationMilliPct: 2000,
			returnBeforeMilliPct: 5000
		});
		expect(r.fields?.persons).toMatchObject([
			{ personId: 'a', retireAgeMonths: 804, salaryCents: null, insuranceCents: 0 }
		]);
	});

	it('Einstellungen: leere Szenarien übernehmen den Vorschlag, Renditen folgen der Reihenfolge', () => {
		const r = parseRetirementSettings(
			settingsForm({ returnAfter: '3', returnBeforeCautious: '4', inflationCautious: '0' }),
			['a']
		);
		expect(r.fields?.settings.scenarios).toMatchObject({
			cautious: { inflationMilliPct: 0, returnBeforeMilliPct: 4000, returnAfterMilliPct: 2000 },
			optimistic: { returnBeforeMilliPct: 6500 }
		});
		const wrong = parseRetirementSettings(
			settingsForm({
				returnBeforeCautious: '6',
				returnBeforeOptimistic: '4',
				returnAfterOptimistic: '20'
			}),
			['a']
		);
		expect(wrong.fields).toBeNull();
		expect(wrong.errors.returnBeforeCautious).toMatch(/nicht über „mittel“/);
		expect(wrong.errors.returnBeforeOptimistic).toMatch(/nicht unter „mittel“/);
		expect(wrong.errors.returnAfterOptimistic).toBeTruthy();
	});

	it('Einstellungen: private Krankenversicherung braucht einen Beitrag', () => {
		const base = { 'insurance-a': 'private', 'salary-a': '2.500' };
		expect(parseRetirementSettings(settingsForm(base), ['a']).errors).toHaveProperty([
			'insuranceAmount-a'
		]);
		const r = parseRetirementSettings(
			settingsForm({ ...base, 'insuranceAmount-a': '620', 'insuranceSubsidy-a': '120' }),
			['a']
		);
		expect(r.fields?.persons[0]).toMatchObject({
			insuranceCents: 62_000,
			insuranceSubsidyCents: 12_000,
			salaryCents: 250_000
		});
	});

	it('Einstellungen: Fehler stehen am Feld', () => {
		const r = parseRetirementSettings(
			settingsForm({
				consume: 'yes',
				consumeUntilAge: '40',
				pensionConsume: 'x',
				reserve: '-5',
				maintenance: 'viel',
				inflation: '99',
				'birthDate-a': '2020-01-01',
				'retireYears-a': '30',
				loaded: 'abc'
			}),
			['a']
		);
		expect(r.fields).toBeNull();
		expect(Object.keys(r.errors).sort()).toEqual([
			'birthDate-a',
			'consumeUntilAge',
			'form',
			'inflation',
			'maintenance',
			'pensionConsume',
			'reserve',
			'retireYears-a'
		]);
		expect(parseRetirementSettings(settingsForm(), ['b']).errors.form).toMatch(/mindestens/);
	});

	it('gesetzliche Rente: beide Beträge und das Datum des Briefs sind nötig', () => {
		const base = { kind: 'statutory', personId: 'a', amount: '1.480', reached: '690' };
		const ok = parseRetirementIncome(form({ ...base, statedOn: '2026-05-12' }), ['a']);
		expect(ok.fields).toMatchObject({
			name: 'Gesetzliche Rente',
			amountCents: 148_000,
			reachedCents: 69_000,
			valueBasis: 'today',
			payout: 'monthly'
		});
		expect(parseRetirementIncome(form(base), ['a']).errors).toHaveProperty('statedOn');
		expect(
			parseRetirementIncome(form({ ...base, reached: '1.500', statedOn: '2026-05-12' }), ['a'])
				.errors
		).toHaveProperty('reached');
	});

	it('andere Einnahme: Name ergänzt sich aus der Art, Fehler stehen am Feld', () => {
		const ok = parseRetirementIncome(
			form({
				kind: 'company',
				personId: 'a',
				amount: '420',
				valueBasis: 'start',
				payout: 'monthly',
				growth: '1'
			}),
			['a']
		);
		expect(ok.fields).toMatchObject({ name: 'Betriebsrente', growthMilliPct: 1000 });
		const bad = parseRetirementIncome(
			form({
				kind: 'other',
				personId: 'z',
				name: 'x'.repeat(61),
				note: 'x'.repeat(501),
				amount: '0',
				fromMonth: '2049',
				statedOn: 'gestern'
			}),
			['a']
		);
		expect(Object.keys(bad.errors).sort()).toEqual([
			'amount',
			'fromMonth',
			'name',
			'note',
			'payout',
			'personId',
			'statedOn',
			'valueBasis'
		]);
	});

	it('Zuordnung eines Postens: der Betrag ist nur bei „anderer Betrag“ nötig', () => {
		expect(parseItemRule(form({ key: ' Strom ', mode: 'keep', amount: 'x' }))).toMatchObject({
			key: 'strom',
			fields: { mode: 'keep', amountCents: null }
		});
		expect(parseItemRule(form({ key: 'strom', mode: 'amount' })).error).not.toBe('');
		expect(parseItemRule(form({ key: 'strom', mode: 'amount', amount: '80' })).fields).toEqual({
			mode: 'amount',
			amountCents: 8_000
		});
		expect(parseItemRule(form({ key: 'strom', mode: 'x' })).fields).toBeNull();
	});

	it('zusätzlicher Bedarf braucht Namen und Betrag', () => {
		expect(parseRetirementExtra(form({ name: 'Reisen', amount: '200' })).fields).toEqual({
			name: 'Reisen',
			amountCents: 20_000
		});
		expect(Object.keys(parseRetirementExtra(form({})).errors)).toEqual(['name', 'amount']);
		expect(parseRetirementExtra(form({ name: 'x'.repeat(61), amount: '1' })).errors).toHaveProperty(
			'name'
		);
	});
});

describe('Vermögenswirksame Leistungen in der Rente (Issue #175)', () => {
	it('zählen als Vermögen, aber nur mit den Raten der Sparphase', () => {
		setup();
		const vl = account('VL', { kind: 'vl' });
		const fields = {
			fromMonth: '2027-01',
			startBalanceCents: 0,
			rateCents: 4000,
			rateMonths: ALL_MONTHS,
			returnMilliPct: 0,
			targetCents: null,
			targetMonth: null
		};
		expect(createSection(db, vl, fields, anna, NOW).ok).toBe(true);
		const asset = loadRetirement(db, NOW)!.assets.find((a) => a.id === vl)!;
		expect(asset).toMatchObject({ kind: 'vl', included: true, capitalCents: 72 * 4000 });
	});
	it('der Notgroschen kommt zuerst vom Tagesgeld, dann erst von den VL', () => {
		const vl = account('VL', { kind: 'vl' });
		const savings = account('Tagesgeld', { kind: 'savings' });
		balance(vl, 100_000);
		balance(savings, 100_000);
		setup({ reserveCents: 100_000 });
		const reserved = new Map(loadRetirement(db, NOW)!.draws.map((d) => [d.name, d.reserveCents]));
		expect(reserved.get('Tagesgeld')).toBe(100_000);
		expect(reserved.get('VL')).toBe(0);
	});
});

describe('Abzüge in der Gesamtrechnung (Stufe 3)', () => {
	const section = {
		fromMonth: '2026-01',
		startCents: null,
		startBalanceCents: null,
		rateCents: 0,
		rateMonths: ALL_MONTHS,
		returnMilliPct: 0,
		targetCents: null,
		targetMonth: null
	};

	it('aus einem Depot ist nur der Gewinn steuerpflichtig, mit dem Einstand aus dem Sparplan', () => {
		const etf = account('ETF');
		balance(etf, 100_000_000);
		// Laut Sparplan sind 11/2026 erst 11 × 10.000 € eingezahlt: 89 % sind Gewinn.
		createSection(db, etf, { ...section, rateCents: 1_000_000 }, anna, NOW);
		setup();
		const v = loadRetirement(db, NOW)!;
		const asset = v.assets.find((a) => a.id === etf)!;
		expect(asset.gainShare).toBeCloseTo(1 - (11 + 297) / (100 + 297), 5);
		const draw = v.main.incomes.find((i) => i.id === etf)!;
		const gain = draw.grossCents * asset.gainShare * 0.7; // Aktienfonds: 30 % frei
		const liable = gain - 100_000 / 12;
		expect(draw.deduction.capitalTaxCents).toBeCloseTo(liable * 0.26375, -1);
		expect(draw.deduction.taxCents).toBe(0);
	});

	it('ohne Sparplan zählt nur der Zuwachs ab heute als Gewinn, Sparkonten haben keinen', () => {
		const etf = account('ETF');
		const tg = account('Tagesgeld', { kind: 'savings' });
		balance(etf, 1_000_000);
		balance(tg, 1_000_000);
		createSection(db, tg, { ...section, returnMilliPct: 2000 }, anna, NOW);
		setup({ returnBeforeMilliPct: 5000 });
		const v = loadRetirement(db, NOW)!;
		const share = new Map(v.assets.map((a) => [a.name, a.gainShare]));
		expect(share.get('Tagesgeld')).toBe(0);
		const { nominalCents } = v.assets.find((a) => a.id === etf)!;
		expect(share.get('ETF')).toBeCloseTo(1 - 1_000_000 / nominalCents, 6);
	});

	it('ein Sparplan vor dem ersten Stand rechnet mit seinen Einzahlungen', () => {
		const etf = account('ETF');
		createSection(db, etf, { ...section, rateCents: 10_000, returnMilliPct: 5000 }, anna, NOW);
		setup();
		const a = loadRetirement(db, NOW)!.assets.find((x) => x.id === etf)!;
		expect(a.gainShare).toBeCloseTo(1 - (308 * 10_000) / a.nominalCents, 6);
	});

	it('eine einmalige Auszahlung hat erst Gewinne, wenn sie bis zur Rente angelegt bleibt', () => {
		setup({ returnBeforeMilliPct: 5000 });
		const once = (name: string, fromMonth: string | null) =>
			saveRetirementIncome(
				db,
				null,
				incomeFields({ name, payout: 'once', amountCents: 50_000_000, fromMonth }),
				null,
				anna,
				NOW
			);
		once('Früh', '2041-09');
		once('Rentenbeginn', null);
		const tax = new Map(
			loadRetirement(db, NOW)!.main.incomes.map((i) => [i.label, i.deduction.capitalTaxCents])
		);
		expect(tax.get('Früh')).toBeGreaterThan(0);
		expect(tax.get('Rentenbeginn')).toBe(0);
	});

	it('mehr sparen beim Ausprobieren: Rendite darauf ist Gewinn', () => {
		setup({ returnBeforeMilliPct: 6000 });
		const v = loadRetirementScenarios(db, NOW, new URLSearchParams('sparen=200'))!.middle;
		expect(v.main.incomes[0].deduction.capitalTaxCents).toBeGreaterThan(0);
	});

	it('jede Rente hat eine übliche Besteuerung, die sich ändern lässt', () => {
		setup();
		const add = (extra: Partial<RetirementIncomeFields>) =>
			saveRetirementIncome(db, null, incomeFields(extra), null, anna, NOW);
		add({ kind: 'statutory', name: 'Rente', reachedCents: 40_000, statedOn: '2026-05-12' });
		add({ kind: 'private', name: 'Privat' });
		add({ kind: 'private', name: 'Basisrente', tax: 'cohort' });
		add({ kind: 'company', name: 'Betrieb' });
		add({ kind: 'other', name: 'Frei', tax: 'free' });
		const taxes = loadRetirement(db, NOW)!.incomes.map((i) => [
			i.row.name,
			i.tax,
			i.taxShareMilliPct
		]);
		// Beginn 2051 mit 67: 96,5 % steuerpflichtig, Ertragsanteil 17 %
		expect(taxes).toEqual([
			['Rente', 'cohort', 96_500],
			['Betrieb', 'full', 100_000],
			['Basisrente', 'cohort', 96_500],
			['Privat', 'yield', 17_000],
			['Frei', 'free', 0]
		]);
	});

	it('getrennte Steuererklärungen kosten bei ungleichen Renten mehr als eine gemeinsame', () => {
		const both = [personFields(anna.id, '1984-08-14'), personFields(ben.id, '1984-08-14')];
		setup({ jointTax: false }, both);
		saveRetirementIncome(db, null, incomeFields({ amountCents: 400_000 }), null, anna, NOW);
		const tax = () => loadRetirement(db, NOW)!.main.incomes[0].deduction.taxCents;
		const separate = tax();
		const loaded = getRetirementSettings(db)!.updatedAt.getTime();
		saveRetirementSettings(db, { settings: FLAT, persons: both }, loaded, [], anna, LATER);
		expect(tax()).toBeLessThan(separate);
	});
});

describe('Regelwerte (Stufe 3)', () => {
	const version = (year: number) => listRuleVersions(db).find((v) => v.fromYear === year)!;
	const fields = (change: Partial<RetirementRules> = {}): RuleVersionFields => {
		const v = version(2027);
		return { ...v, rules: { ...v.rules, ...change } };
	};

	it('ohne eigene Fassung gelten die mitgelieferten des laufenden Jahres', () => {
		const list = listRuleVersions(db);
		expect(list.map((v) => [v.fromYear, v.updatedAt, v.builtIn])).toEqual([
			[2026, null, true],
			[2027, null, true]
		]);
		expect([2020, 2026, 2027, 2030].map((y) => ruleVersionFor(list, y).fromYear)).toEqual([
			2026, 2026, 2027, 2027
		]);
	});

	it('eigene Werte ersetzen die mitgelieferten, Löschen und Rückgängig stellen um', () => {
		expect(saveRuleVersion(db, 2027, fields({ care: 4_000 }), null, anna, NOW).ok).toBe(true);
		expect(version(2027)).toMatchObject({ rules: { care: 4_000 }, updatedAt: NOW });
		expect(saveRuleVersion(db, 2027, fields(), null, anna, LATER)).toMatchObject({
			ok: false,
			field: 'form'
		});
		expect(saveRuleVersion(db, 2027, fields({ care: 4_100 }), T, anna, LATER).ok).toBe(true);
		const d = deleteRuleVersion(db, 2027, anna, LATER);
		if (!d.ok) throw new Error(d.error);
		expect(version(2027).rules.care).toBe(3_600);
		expect(restoreRuleVersion(db, d.token, ben, LATER).ok).toBe(false);
		expect(restoreRuleVersion(db, d.token, anna, LATER).ok).toBe(true);
		expect(version(2027).rules.care).toBe(4_100);
		expect(deleteRuleVersion(db, 2026, anna, NOW).ok).toBe(false);
	});

	it('Rückgängig überschreibt keine neu angelegte Fassung', () => {
		saveRuleVersion(db, 2027, fields({ care: 4_000 }), null, anna, NOW);
		const d = deleteRuleVersion(db, 2027, anna, NOW);
		if (!d.ok) throw new Error(d.error);
		saveRuleVersion(db, 2027, fields({ care: 5_000 }), null, anna, NOW);
		expect(restoreRuleVersion(db, d.token, anna, NOW).ok).toBe(false);
		expect(version(2027).rules.care).toBe(5_000);
	});

	it('neue Fassungen gibt es nur für das Jahr nach der neuesten', () => {
		expect(saveRuleVersion(db, 2030, fields(), null, anna, NOW).ok).toBe(false);
		expect(saveRuleVersion(db, 2028, fields(), null, anna, NOW).ok).toBe(true);
		expect(version(2028).builtIn).toBe(false);
	});

	it('als geprüft vermerken nennt Tag und Person und ändert keine Werte', () => {
		expect(markRulesChecked(db, 2026, null, anna, NOW).ok).toBe(true);
		expect(version(2026)).toMatchObject({ checkedOn: '2026-12-18', checkedBy: 'Anna' });
		expect(version(2026).rules).toEqual(BUILT_IN_RULES[0].rules);
		expect(markRulesChecked(db, 2040, null, anna, NOW).ok).toBe(false);
	});

	it('beschädigte Werte rechnen nicht, stattdessen die mitgelieferte Fassung', () => {
		saveRuleVersion(db, 2027, fields({ care: 4_000 }), null, anna, NOW);
		db.update(finRetirementRule).set({ params: '{"care":1}' }).run();
		expect(version(2027)).toMatchObject({ broken: true, rules: { care: 3_600 } });
		expect(markRulesChecked(db, 2027, T, anna, NOW).ok).toBe(false);
	});

	it('das Formular liest seine eigenen Werte unverändert wieder ein', () => {
		const r = parseRuleVersion(form(ruleFormValues(version(2027))));
		expect(r.errors).toEqual({});
		expect(r.fields).toMatchObject({
			rules: BUILT_IN_RULES[1].rules,
			sources: BUILT_IN_RULES[1].sources,
			checkedOn: null
		});
	});

	it('das Formular meldet Fehler am Feld', () => {
		const bad = (extra: Record<string, string>) =>
			parseRuleVersion(form({ ...ruleFormValues(version(2027)), ...extra }));
		const r = bad({
			care: 'viel',
			ceiling: '1',
			minBase: 'x',
			taxableYear: '27,5',
			sourceTax: 'javascript:alert(1)',
			sourceHealth: `https://${'x'.repeat(500)}`,
			checkedOn: 'gestern',
			note: 'x'.repeat(1001)
		});
		expect(r.fields).toBeNull();
		expect(Object.keys(r.errors).sort()).toEqual([
			'care',
			'ceiling',
			'checkedOn',
			'minBase',
			'note',
			'sourceHealth',
			'sourceTax',
			'taxableYear'
		]);
		expect(bad({ zone2End: '12.000' }).errors).toHaveProperty('zone2End');
	});

	it('der Reformentwurf verschiebt die Altersgrenze und lässt sich wieder ausschalten', () => {
		expect(setReform(db, true, anna, NOW).ok).toBe(false);
		setup();
		const income = incomeFields({
			kind: 'statutory',
			amountCents: 100_000,
			reachedCents: 100_000,
			statedOn: '2026-05-12'
		});
		saveRetirementIncome(db, null, income, null, anna, NOW);
		expect(loadRetirement(db, NOW)!.incomes[0].adjustment).toBeCloseTo(0);
		setReform(db, true, anna, NOW);
		const v = loadRetirement(db, NOW)!;
		// Jahrgang 1984: 19 × 0,6 = 11 Monate später, je Monat 0,4 % Abschlag
		expect(v.persons[0].standardMonth).toBe('2052-08');
		expect(v.incomes[0].adjustment).toBeCloseTo(-0.044);
		setReform(db, false, anna, NOW);
		expect(loadRetirement(db, NOW)!.persons[0].standardMonth).toBe('2051-09');
	});
});

describe('Früher in Rente (Stufe 3)', () => {
	const load = (query = '') => loadEarlyRetirement(db, NOW, new URLSearchParams(query))!;
	const statutory = (cents: number, reachedCents = cents) =>
		saveRetirementIncome(
			db,
			null,
			incomeFields({
				kind: 'statutory',
				amountCents: cents,
				reachedCents,
				statedOn: '2026-05-12'
			}),
			null,
			anna,
			NOW
		);
	const need = (amountCents: number) =>
		saveRetirementExtra(db, null, { name: 'Leben', amountCents }, anna, NOW);
	const both = (ben67: Parameters<typeof personFields>[2] = {}) => [
		personFields(anna.id, '1984-08-14'),
		personFields(ben.id, '1984-08-14', ben67)
	];
	const kv = Math.round(131_833 * 0.205);

	it('ohne Einstellungen gibt es keinen Vergleich', () => {
		expect(loadEarlyRetirement(db, NOW)).toBeNull();
	});

	it('vergleicht 63 bis 68 mit Abschlag und Zuschlag und markiert den Plan', () => {
		setup();
		statutory(100_000);
		const r = load();
		expect(r.rows.map((x) => [x.age, x.planned, x.adjustments[0].value.toFixed(3)])).toEqual([
			[63, false, '-0.144'],
			[64, false, '-0.108'],
			[65, false, '-0.072'],
			[66, false, '-0.036'],
			[67, true, '0.000'],
			[68, false, '0.060']
		]);
		const saldos = r.rows.map((x) => x.middleCents);
		expect(saldos).toEqual([...saldos].sort((a, b) => a - b));
		expect(saldos[4]).toBe(loadRetirement(db, NOW)!.main.saldoCents);
		// Der Entwurf gilt nicht, der Hinweis steht trotzdem da.
		expect(r.rows[0].tooEarly).toEqual([{ name: 'Anna', earliestYears: 64, draft: true }]);
		expect(r.rows[1].tooEarly).toEqual([]);
		expect(r).toMatchObject({ cuts: [0.003], standardMonths: [804], working: [{ name: 'Anna' }] });
	});

	it('mit Reformentwurf gelten höherer Abschlag und spätere Grenze', () => {
		setup();
		setReform(db, true, anna, NOW);
		const r = load();
		expect(r).toMatchObject({ cuts: [0.004], standardMonths: [815], reform: true });
		expect(r.rows[0].tooEarly).toEqual([{ name: 'Anna', earliestYears: 64, draft: true }]);
	});

	it('nur eine Person früher: Die andere bleibt beim Plan', () => {
		setup({}, both({ retireAgeMonths: 66 * 12 }));
		statutory(100_000);
		const all = load();
		expect(all.rows[0]).toMatchObject({ age: null, planned: true });
		expect(all.rows).toHaveLength(7);
		const one = load(`wer=${ben.id}`);
		expect(one.personId).toBe(ben.id);
		expect(one.rows.find((x) => x.planned)?.age).toBe(66);
		expect(one.rows[0].adjustments.map((a) => a.name)).toEqual(['Ben']);
		// Anna bekommt ihre Rente unverändert, Ben hat keine.
		expect(new Set(one.rows.slice(0, 5).map((x) => x.middleCents)).size).toBe(1);
		expect(load('wer=unbekannt').personId).toBeNull();
	});

	it('früher aufhören: Bedarf und eigene Krankenversicherung kommen aus dem Vermögen', () => {
		const tg = account('Tagesgeld', { kind: 'savings' });
		balance(tg, 20_000_000);
		setup();
		statutory(200_000, 100_000);
		need(200_000);
		const r = load('aufhoeren=65&rente=67');
		const total = 24 * (200_000 + kv);
		expect(r).toMatchObject({ stop: 65, pension: 67 });
		expect(r.gap).toMatchObject({
			months: 24,
			needCents: 24 * 200_000,
			healthCents: 24 * kv,
			savingCents: 0,
			incomeCents: 0,
			totalCents: total,
			uncoveredCents: 0,
			salaryMissing: []
		});
		// Weniger Beitragsjahre und weniger Vermögen als geplant
		const planned = loadRetirement(db, NOW)!.main.saldoCents!;
		expect(r.gap!.saldoCents).toBeLessThan(planned - total / 336);
	});

	it('Sparraten enden mit der Arbeit, das Geld wächst bis zur Rente weiter', () => {
		const etf = account('ETF');
		balance(etf, 10_000_000);
		createSection(
			db,
			etf,
			{
				fromMonth: '2026-01',
				startBalanceCents: null,
				rateCents: 10_000,
				rateMonths: ALL_MONTHS,
				returnMilliPct: 5000,
				targetCents: null,
				targetMonth: null
			},
			anna,
			NOW
		);
		setup();
		const run = (stopYears: number | null) =>
			calculate(loadSource(db, NOW)!, 'middle', { ...NO_WHAT_IF, stopYears });
		const [plan, early] = [run(null), run(65)];
		const lost = plan.assets[0].nominalCents - early.assets[0].nominalCents;
		// 24 Raten zu 100 € samt Zinsen
		expect(lost).toBeGreaterThan(240_000);
		expect(lost).toBeLessThan(260_000);
		expect(early.wealth.every((p) => p.cents >= 0)).toBe(true);
		expect(plan.gap).toBeNull();
	});

	it('reicht das Vermögen nicht, steht dabei, wie viel fehlt; der Notgroschen bleibt', () => {
		const tg = account('Tagesgeld', { kind: 'savings' });
		balance(tg, 1_500_000);
		setup({ reserveCents: 1_000_000 });
		need(200_000);
		const { gap } = load('aufhoeren=66&rente=67');
		expect(gap!.uncoveredCents).toBe(12 * (200_000 + kv) - 500_000);
	});

	it('arbeitet die andere Person weiter, zählt ihr Gehalt; fehlt es, steht das dabei', () => {
		setup({}, both({ salaryCents: 250_000 }));
		need(200_000);
		const query = `wer=${anna.id}&aufhoeren=65&rente=67`;
		expect(load(query).gap).toMatchObject({
			// Nur was gebraucht wird: Der Rest des Gehalts gleicht andere Monate nicht aus.
			incomeCents: 24 * (200_000 + kv),
			totalCents: 0,
			salaryMissing: []
		});
		const loaded = getRetirementSettings(db)!.updatedAt.getTime();
		saveRetirementSettings(db, { settings: FLAT, persons: both() }, loaded, [], anna, LATER);
		expect(load(query).gap).toMatchObject({ incomeCents: 0, salaryMissing: ['Ben'] });
	});

	it('privat Versicherte zahlen ihren Beitrag ohne Zuschuss', () => {
		setup({}, [
			personFields(anna.id, '1984-08-14', {
				insurance: 'private',
				insuranceCents: 80_000,
				insuranceSubsidyCents: 10_000,
				insuranceGrowthMilliPct: 0
			})
		]);
		expect(load('aufhoeren=66&rente=67').gap!.healthCents).toBe(12 * 80_000);
	});

	it('Aufhören nach dem Rentenbeginn wird nicht gerechnet, Unsinn fällt auf den Plan zurück', () => {
		setup();
		expect(load('aufhoeren=68&rente=65').gap).toBeNull();
		expect(load('aufhoeren=x&rente=200')).toMatchObject({ stop: 65, pension: 67 });
	});

	it('sind alle in Rente, bleibt die Auswahl leer', () => {
		setup({}, [personFields(anna.id, '1950-01-02')]);
		expect(load()).toMatchObject({ working: [], rows: [], stop: null, pension: null, gap: null });
	});
});

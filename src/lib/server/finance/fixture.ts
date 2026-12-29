/**
 * Legt die erfundenen Beispieldaten (`src/lib/finance/fixture.ts`) über die Fachfunktionen
 * in einer Datenbank an: Konten, Version 2026 und Version 2027 als geänderte Kopie, Stände
 * und Sparpläne (Stufe 2), das Baudarlehen (Stufe 3) und die Altersvorsorge (Stufe 4).
 * Für Modultests und `scripts/finance-fixture.mjs` (Test-DB der Oberflächenprüfung).
 * **Nie gegen die echte Datenbank ausführen.**
 */
import type { Db } from '../auth/db-type.ts';
import {
	FIXTURE_BALANCES,
	FIXTURE_SECTIONS,
	FIXTURE_ACCOUNTS,
	FIXTURE_ACCOUNTS_TWO_MAIN,
	FIXTURE_ITEMS_2026,
	FIXTURE_ITEMS_2027,
	FIXTURE_LOAN,
	withSecondMain,
	type FixtureItem
} from '../../finance/fixture.ts';
import { ALL_MONTHS } from '../../finance/months.ts';
import type { Actor } from './audit.ts';
import { createAccount, getAccount, listAccounts, updateAccount } from './accounts.ts';
import { saveBalances } from './balances.ts';
import { createSection } from './savings-plans.ts';
import { createActual, createLoan, createSpecial } from './loans.ts';
import { listCategories } from './categories.ts';
import { createItem, createVersion, getItem, itemValues, listItems, updateItem } from './plans.ts';
import { parseItemForm, type ItemFields } from './parse.ts';
import { applyTemplate, listSubsidyModels, savePension, savePensionYear } from './pension.ts';
import { itemKey } from '../../finance/retirement.ts';
import {
	assignItems,
	DEFAULT_SETTINGS,
	saveRetirementExtra,
	saveRetirementIncome,
	saveRetirementSettings
} from './retirement.ts';
import { planCosts } from './retirement-view.ts';

export interface SeededFinance {
	accounts: Map<string, string>;
	categories: Map<string, string>;
	plan2026: string;
	plan2027: string;
}

function itemFields(
	i: FixtureItem,
	accounts: Map<string, string>,
	categories: Map<string, string>
): ItemFields {
	return {
		kind: i.kind,
		name: i.name,
		categoryId: categories.get(i.category)!,
		basis: i.basis ?? 'month',
		legs: i.legs.map(([key, amountCents]) => ({ accountId: accounts.get(key)!, amountCents })),
		bookingDay: i.day ?? null,
		dueMonths: ALL_MONTHS,
		validFrom: i.validFrom ?? null,
		validTo: i.validTo ?? null,
		endUncertain: i.endUncertain ?? false,
		provider: i.provider ?? '',
		contractNumber: i.contractNumber ?? '',
		description: i.description ?? '',
		loanId: null,
		loanPart: null
	};
}

const CATEGORY_KEYS: Record<string, string> = {
	Einnahmen: 'income',
	'Laufende Kosten': 'running',
	Sparen: 'saving',
	'Lebensmittel und Einkäufe': 'food',
	Haus: 'house',
	Versicherungen: 'insurance',
	Kinder: 'kids',
	Sonstiges: 'misc',
	Streaming: 'streaming'
};

/**
 * `persons`: Name → Person-ID für Inhaber (fehlende Namen = gemeinsam). `secondMain`: mit
 * zweitem Gehaltskonto „Giro Ben“ als weiterem Hauptkonto (E-21).
 */
export function seedFinanceFixture(
	db: Db,
	actor: Actor,
	persons: Map<string, string> = new Map(),
	now = new Date('2026-12-18T10:00:00Z'),
	options: { secondMain?: boolean } = {}
): SeededFinance {
	const fixtureAccounts = options.secondMain ? FIXTURE_ACCOUNTS_TWO_MAIN : FIXTURE_ACCOUNTS;
	const variant = (items: FixtureItem[]) => (options.secondMain ? withSecondMain(items) : items);
	for (const a of fixtureAccounts) {
		createAccount(
			db,
			{
				name: a.name,
				kind: a.kind,
				bank: a.bank,
				ownerPersonId: a.owner ? (persons.get(a.owner) ?? null) : null,
				powerOfAttorney: a.powerOfAttorney ?? '',
				description: a.description ?? '',
				isMain: a.isMain ?? false,
				liquidity: a.liquidity ?? false,
				cycleStartDay: a.cycleStartDay ?? 1,
				startBalanceCents: a.startBalanceCents ?? 0,
				startFromBalance: false,
				bufferCents: a.bufferCents ?? 0
			},
			actor,
			new Date('2025-01-01T10:00:00Z')
		);
	}
	const byName = new Map(listAccounts(db).map((a) => [a.name, a.id]));
	const accounts = new Map(fixtureAccounts.map((a) => [a.key, byName.get(a.name)!]));
	const categories = new Map(
		listCategories(db).map((c) => [CATEGORY_KEYS[c.name] ?? c.name, c.id])
	);

	const plan = (name: string, validFrom: string, items: FixtureItem[]) => {
		const result = createVersion(db, { name, validFrom, copyFrom: null }, actor, now);
		if (!result.ok) throw new Error(result.error);
		for (const i of items) {
			const r = createItem(db, result.id, itemFields(i, accounts, categories), actor, now);
			if (!r.ok) throw new Error(r.error);
		}
		return result.id;
	};
	const plan2026 = plan('2026', '2026-01', variant(FIXTURE_ITEMS_2026));
	const plan2027 = plan('2027', '2027-01', variant(FIXTURE_ITEMS_2027));
	return { accounts, categories, plan2026, plan2027 };
}

/**
 * Stufe 2: Monatsstände und Sparpläne (`FIXTURE_BALANCES`, `FIXTURE_SECTIONS`) zu den Konten
 * aus `seedFinanceFixture`. Das Hauptgiro nimmt danach den Startstand des Verlaufs aus dem
 * letzten Monatsstand.
 */
export function seedSavingsFixture(
	db: Db,
	actor: Actor,
	seeded: SeededFinance,
	now = new Date('2026-12-18T10:00:00Z')
): void {
	for (const s of FIXTURE_SECTIONS) {
		const r = createSection(
			db,
			seeded.accounts.get(s.account)!,
			{
				fromMonth: s.fromMonth,
				startBalanceCents: s.startCents,
				rateCents: s.rateCents,
				rateMonths: ALL_MONTHS,
				returnMilliPct: s.returnMilliPct,
				targetCents: s.targetCents ?? null,
				targetMonth: s.targetMonth ?? null
			},
			actor,
			now
		);
		if (!r.ok) throw new Error(r.error);
	}
	const months = [...new Set(FIXTURE_BALANCES.map((b) => b.month))].sort();
	for (const month of months) {
		const rows = FIXTURE_BALANCES.filter((b) => b.month === month).map((b) => ({
			accountId: seeded.accounts.get(b.account)!,
			balanceCents: b.cents,
			contributionCents: b.contribution ?? null,
			comment: b.comment ?? '',
			loadedAt: null
		}));
		const r = saveBalances(db, month, rows, actor, now);
		if (!r.ok) throw new Error(r.error);
	}
	const main = getAccount(db, seeded.accounts.get('main')!)!;
	const fields = {
		name: main.name,
		kind: main.kind,
		bank: main.bank,
		ownerPersonId: main.ownerPersonId,
		description: main.description,
		isMain: main.isMain,
		liquidity: main.liquidity,
		cycleStartDay: main.cycleStartDay,
		startBalanceCents: main.startBalanceCents,
		startFromBalance: true,
		bufferCents: main.bufferCents
	};
	updateAccount(db, main.id, fields, actor, now, { liquidityChosen: true });
}

/**
 * Stufe 3: das Baudarlehen (`FIXTURE_LOAN`) mit monatlicher Sondertilgung, Restschuld laut
 * Bank und den Verweisen der Plan-Posten (Rate, Sondertilgung) in allen Versionen.
 */
export function seedLoanFixture(
	db: Db,
	actor: Actor,
	seeded: SeededFinance,
	now = new Date('2026-12-18T10:00:00Z')
): string {
	const l = FIXTURE_LOAN;
	const loan = createLoan(
		db,
		{
			name: l.name,
			bank: l.bank,
			accountId: seeded.accounts.get(l.account) ?? null,
			principalCents: l.principalCents,
			disbursedOn: l.disbursedOn,
			firstPaymentMonth: l.firstPaymentMonth,
			rateMilliPct: l.rateMilliPct,
			paymentCents: l.paymentCents,
			fixedUntilMonth: l.fixedUntilMonth,
			specialLimitBp: l.specialLimitBp,
			convention: 'monthly_30_360',
			description: ''
		},
		actor,
		now
	);
	if (!loan.ok) throw new Error(loan.error);
	const special = createSpecial(
		db,
		loan.id,
		{ ...l.special, toMonth: null, month: null, comment: 'wie im Plan' },
		actor,
		now
	);
	if (!special.ok) throw new Error(special.error);
	const actual = createActual(db, loan.id, l.actual, actor, now);
	if (!actual.ok) throw new Error(actual.error);
	const parts = new Map<string, 'payment' | 'special'>([
		[l.items.payment, 'payment'],
		[l.items.special, 'special']
	]);
	for (const planId of [seeded.plan2026, seeded.plan2027]) {
		for (const item of listItems(db, planId)) {
			const part = parts.get(item.name);
			if (!part) continue;
			const own = getItem(db, item.id)!;
			const { fields } = parseItemForm(
				{ ...itemValues(own), loan: loan.id, loanPart: part },
				[own.categoryId],
				own.legs.map((g) => g.accountId),
				[loan.id]
			);
			if (!fields) throw new Error('Posten mit Kredit ungültig');
			const r = updateItem(db, item.id, fields, actor, now);
			if (!r.ok) throw new Error(r.error);
		}
	}
	return loan.id;
}

/**
 * Stufe 4 (Bild 8): Vorlagen „Altersvorsorgedepot“ und „Frühstart-Rente“ übernommen,
 * „Altersvorsorgedepot Anna“ ab 2027 mit Kinderzulage für Tom (2014) und Mia (2020) und einem
 * Dauerauftrag von 150 € im Monat in der Version 2027, dazu „Frühstart Mia“ (geboren 05/2020)
 * mit eigener Zuzahlung von Hand. Personen ohne Eintrag in `persons` fehlen als Kind.
 */
export function seedPensionFixture(
	db: Db,
	actor: Actor,
	seeded: SeededFinance,
	persons: Map<string, string> = new Map(),
	now = new Date('2026-12-18T10:00:00Z')
): { avd: string; fruehstart: string } {
	for (const key of ['avd', 'fruehstart']) {
		const r = applyTemplate(db, key, actor, now);
		if (!r.ok) throw new Error(r.error);
	}
	const models = new Map(listSubsidyModels(db).map((m) => [m.key, m.id]));
	const account = (name: string, owner: string, bank: string, powerOfAttorney: string) => {
		const r = createAccount(
			db,
			{
				name,
				kind: 'pension',
				bank,
				ownerPersonId: persons.get(owner) ?? null,
				powerOfAttorney,
				description: '',
				isMain: false,
				liquidity: false,
				cycleStartDay: 1,
				startBalanceCents: 0,
				startFromBalance: false,
				bufferCents: 0
			},
			actor,
			now
		);
		if (!r.ok) throw new Error(r.error);
		return r.id;
	};
	const kid = (name: string, birthYear: number) => {
		const id = persons.get(name);
		return id ? [{ personId: id, name, birthYear, untilYear: null }] : [];
	};
	const avd = account('Altersvorsorgedepot Anna', 'Anna', 'Fondsbank', 'Ben');
	const categories = seeded.categories;
	const item = createItem(
		db,
		seeded.plan2027,
		{
			kind: 'transfer',
			name: 'Altersvorsorgedepot Anna',
			categoryId: categories.get('saving')!,
			basis: 'month',
			legs: [
				{ accountId: seeded.accounts.get('main')!, amountCents: -15_000 },
				{ accountId: avd, amountCents: 15_000 }
			],
			bookingDay: 1,
			dueMonths: ALL_MONTHS,
			validFrom: null,
			validTo: null,
			endUncertain: false,
			provider: '',
			contractNumber: '',
			description: '',
			loanId: null,
			loanPart: null
		},
		actor,
		now
	);
	if (!item.ok) throw new Error(item.error);
	const contract = savePension(
		db,
		avd,
		{
			modelId: models.get('avd')!,
			beneficiaryPersonId: persons.get('Anna') ?? null,
			birthDate: '1988-04-12',
			fromYear: 2027,
			children: [...kid('Tom', 2014), ...kid('Mia', 2020)]
		},
		null,
		actor,
		now
	);
	if (!contract.ok) throw new Error(contract.error);

	const fruehstart = account('Frühstart Mia', 'Mia', 'Depotbank', 'Anna, Ben');
	const child = savePension(
		db,
		fruehstart,
		{
			modelId: models.get('fruehstart')!,
			beneficiaryPersonId: persons.get('Mia') ?? null,
			birthDate: '2020-05-20',
			fromYear: 2026,
			children: []
		},
		null,
		actor,
		now
	);
	if (!child.ok) throw new Error(child.error);
	const year = savePensionYear(
		db,
		fruehstart,
		2026,
		{
			ownContributionCents: 30_000,
			minContributionCents: null,
			receivedCents: 8_000,
			receivedOn: '2026-12-01',
			taxBenefitCents: null,
			comment: 'Zuzahlung von Oma'
		},
		null,
		actor,
		now
	);
	if (!year.ok) throw new Error(year.error);
	return { avd, fruehstart };
}

/**
 * Rentenrechnung (Issue #153): Anna und Ben mit gesetzlicher Rente, Betriebsrente von Ben,
 * zusätzlichem Bedarf und einem Posten mit anderem Betrag. Alle Werte sind erfunden.
 */
export function seedRetirementFixture(
	db: Db,
	actor: Actor,
	persons: Map<string, string>,
	now = new Date('2026-12-18T10:00:00Z')
): void {
	const check = (r: { ok: boolean; error?: string }) => {
		if (!r.ok) throw new Error(r.error);
	};
	const anna = persons.get('Anna')!;
	const ben = persons.get('Ben')!;
	const { costs } = planCosts(db, now);
	const person = {
		retireAgeMonths: 67 * 12,
		insurance: 'statutory' as const,
		insuranceCents: 0,
		insuranceSubsidyCents: 0,
		insuranceGrowthMilliPct: 4000
	};
	check(
		saveRetirementSettings(
			db,
			{
				settings: { ...DEFAULT_SETTINGS, reserveCents: 1_000_000, maintenanceCents: 35_000 },
				persons: [
					{ ...person, personId: anna, birthDate: '1988-04-12', salaryCents: 250_000 },
					{ ...person, personId: ben, birthDate: '1986-03-03', salaryCents: 310_000 }
				]
			},
			null,
			costs.map((c) => itemKey(c.name)),
			actor,
			now
		)
	);
	const income = {
		reachedCents: null,
		statedOn: null,
		valueBasis: 'today' as const,
		payout: 'monthly' as const,
		fromMonth: null,
		growthMilliPct: 0,
		tax: null,
		note: ''
	};
	const statutory = { ...income, kind: 'statutory' as const, name: 'Gesetzliche Rente' };
	const add = (f: Parameters<typeof saveRetirementIncome>[2]) =>
		check(saveRetirementIncome(db, null, f, null, actor, now));
	add({
		...statutory,
		personId: anna,
		amountCents: 148_000,
		reachedCents: 69_000,
		statedOn: '2026-05-12'
	});
	add({
		...statutory,
		personId: ben,
		amountCents: 130_000,
		reachedCents: 72_000,
		statedOn: '2024-06-10'
	});
	add({
		...income,
		personId: ben,
		kind: 'company',
		name: 'Betriebsrente',
		amountCents: 42_000,
		valueBasis: 'start',
		growthMilliPct: 1000
	});
	check(saveRetirementExtra(db, null, { name: 'Reisen', amountCents: 20_000 }, actor, now));
	check(saveRetirementExtra(db, null, { name: 'Gesundheit', amountCents: 8_000 }, actor, now));
	const first = costs.find((c) => !c.transfer && c.loanEnd === undefined);
	if (first) {
		check(
			assignItems(
				db,
				[{ key: itemKey(first.name), name: first.name }],
				{ mode: 'amount', amountCents: Math.round((first.cents * 3) / 4) },
				actor,
				now
			)
		);
	}
}

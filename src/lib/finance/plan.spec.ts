import { describe, expect, it } from 'vitest';
import {
	FIXTURE_ITEMS_2026,
	FIXTURE_ITEMS_2027,
	planFixture,
	toPlanItem,
	withSecondMain,
	type FixtureItem
} from './fixture.ts';
import {
	accountTotals,
	blocks,
	cascade,
	changesByKind,
	compare,
	endsBeforeVersion,
	extendedValidTo,
	flows,
	isActive,
	itemAmount,
	legsError,
	monthlyLegs,
	newItemPeriod,
	monthlyShare,
	planColumns,
	planFor,
	referenceMonth,
	sorted,
	spending,
	uncertainItems,
	versionState,
	type PlanItem
} from './plan.ts';

const MONTH = '2026-12';
const fx = planFixture();

function item(overrides: Partial<FixtureItem> & Pick<FixtureItem, 'legs'>): PlanItem {
	return toPlanItem({ kind: 'expense', name: 'Test', category: 'misc', ...overrides }, 0);
}

describe('Kaskade (US-5)', () => {
	const c = cascade(fx.items, fx.categories, 'main', MONTH)!;

	it('T-110: Einnahmen 6.088,00 → nach laufenden Kosten 2.358,00 → nach Sparen 1.333,00 → frei 975,00', () => {
		expect(c.income).toBe(608800);
		expect(c.running).toBe(-373000);
		expect(c.afterRunning).toBe(235800);
		expect(c.saving).toBe(-102500);
		expect(c.afterSaving).toBe(133300);
		expect(c.other).toBe(-35800);
		expect(c.free).toBe(97500);
	});

	it('T-111: frei verfügbar = Netto des Hauptkontos; Summe aller Konten-Netto = Einnahmen − Ausgaben', () => {
		const totals = accountTotals(fx.items, fx.accountIds, MONTH);
		expect(totals.get('main')!.net).toBe(c.free);
		const sumNet = [...totals.values()].reduce((s, t) => s + t.net, 0);
		const incomeMinusExpense = fx.items
			.filter((i) => i.kind !== 'transfer' && isActive(i, MONTH))
			.flatMap(monthlyLegs)
			.reduce((s, l) => s + l.amountCents, 0);
		expect(sumNet).toBe(incomeMinusExpense);
	});

	it('T-112: die Umbuchung auf die Kinderkonten im Block Kinder zählt zu den sonstigen Ausgaben', () => {
		const line = c.lines.other.find((l) => l.item.name === 'Taschengeld')!;
		expect(line.cents).toBe(-5000);
		expect(line.others).toEqual([
			{ accountId: 'tom', amountCents: 3000 },
			{ accountId: 'mia', amountCents: 2000 }
		]);
		expect(c.lines.saving.map((l) => l.item.name)).not.toContain('Taschengeld');
		expect(c.lines.other).toHaveLength(6);
	});

	it('T-113: Ausgaben anderer Konten ändern die Kaskade nicht', () => {
		const more = [
			...fx.items,
			item({ name: 'Mehr Lebensmittel', category: 'food', legs: [['joint', -10000]] })
		];
		expect(cascade(more, fx.categories, 'main', MONTH)!.free).toBe(97500);
		expect(accountTotals(more, fx.accountIds, MONTH).get('joint')!.net).toBe(833 - 10000);
	});

	it('T-122: eine jährliche Einnahme zählt mit dem Monatsanteil', () => {
		const bonus = item({
			kind: 'income',
			name: 'Bonus',
			category: 'income',
			basis: 'year',
			legs: [['main', 240000]]
		});
		expect(cascade([...fx.items, bonus], fx.categories, 'main', MONTH)!.income).toBe(
			608800 + 20000
		);
	});

	it('T-125: ohne Hauptkonto keine Kaskade, „Gesamt“ wird trotzdem gerechnet', () => {
		expect(cascade(fx.items, fx.categories, null, MONTH)).toBeNull();
		expect(accountTotals(fx.items, fx.accountIds, MONTH).get('fixed')!.net).toBe(-245);
	});

	it('T-126: leerer Plan, nur Einnahmen, Betrag an der Obergrenze', () => {
		const empty = cascade([], fx.categories, 'main', MONTH)!;
		expect([empty.income, empty.free]).toEqual([0, 0]);
		expect(blocks([], fx.categories, MONTH)).toEqual([]);
		expect(flows([], MONTH)).toEqual([]);
		const onlyIncome = fx.items.filter((i) => i.kind === 'income');
		expect(cascade(onlyIncome, fx.categories, 'main', MONTH)!.free).toBe(608800);
		const max = item({ kind: 'income', category: 'income', legs: [['main', 1_000_000_000]] });
		expect(cascade([max], fx.categories, 'main', MONTH)!.free).toBe(1_000_000_000);
	});

	it('eine Kategorie, die es nicht gibt, zählt zu den sonstigen Ausgaben', () => {
		const lost = item({ category: 'weg', legs: [['main', -100]] });
		expect(cascade([lost], fx.categories, 'main', MONTH)!.other).toBe(-100);
	});
});

describe('Kaskade über mehrere Hauptkonten (E-21)', () => {
	const two = planFixture(withSecondMain(FIXTURE_ITEMS_2026));
	const MAINS = ['main', 'ben'];
	const KEYS = [
		'income',
		'running',
		'afterRunning',
		'saving',
		'afterSaving',
		'other',
		'free'
	] as const;

	/** Prüft alle Invarianten: Spalten summieren sich je Stufe zur gemeinsamen Kaskade, Rest = Netto. */
	function expectInvariants(items: PlanItem[], mains: string[]) {
		const c = cascade(items, two.categories, mains, MONTH)!;
		const totals = accountTotals(items, [...two.accountIds, 'ben'], MONTH);
		for (const key of KEYS) {
			const sum = mains.reduce((s, id) => s + c.accounts.get(id)![key], 0);
			expect(sum, key).toBe(c[key]);
		}
		for (const id of mains) expect(c.accounts.get(id)!.free, id).toBe(totals.get(id)!.net);
		expect(c.free).toBe(mains.reduce((s, id) => s + totals.get(id)!.net, 0));
		return c;
	}

	it('zwei Gehaltskonten: gemeinsam wie mit einem Hauptkonto (T-110), je Konto 325,00 und 650,00', () => {
		const c = expectInvariants(two.items, MAINS);
		expect([c.income, c.running, c.saving, c.other, c.free]).toEqual([
			608800, -373000, -102500, -35800, 97500
		]);
		expect(c.accounts.get('main')).toEqual({
			income: 543800,
			running: -373000,
			afterRunning: 170800,
			saving: -102500,
			afterSaving: 68300,
			other: -35800,
			free: 32500
		});
		expect(c.accounts.get('ben')!.income).toBe(65000);
		expect(c.accounts.get('ben')!.free).toBe(65000);
		expect(c.mainAccountIds).toEqual(MAINS);
	});

	it('eine Umbuchung nur zwischen Hauptkonten hebt sich auf und fehlt in den gemeinsamen Posten', () => {
		const c = cascade(two.items, two.categories, MAINS, MONTH)!;
		const names = Object.values(c.lines).flatMap((lines) => lines.map((l) => l.item.name));
		expect(names).not.toContain('Haushaltsbeitrag Ben');
		expect(c.lines.income.find((l) => l.item.name === 'Gehalt Ben')!.perAccount).toEqual(
			new Map([['ben', 215000]])
		);
	});

	it('der Eingang beim Zielkonto steht in derselben Stufe wie der Abgang (Stufe der Kategorie)', () => {
		const rent = item({
			kind: 'transfer',
			name: 'Beitrag Miete',
			category: 'running',
			legs: [
				['ben', -80000],
				['main', 50000],
				['joint', 30000]
			]
		});
		const c = expectInvariants([...two.items, rent], MAINS);
		expect(c.accounts.get('ben')!.running).toBe(-80000);
		expect(c.accounts.get('main')!.running).toBe(-373000 + 50000);
		// Gemeinsam zählt nur der Teil, der die Hauptkonten verlässt.
		expect(c.running).toBe(-373000 - 30000);
		const line = c.lines.running.find((l) => l.item.name === 'Beitrag Miete')!;
		expect(line.cents).toBe(-30000);
		expect(line.others).toEqual([{ accountId: 'joint', amountCents: 30000 }]);
	});

	it('Hamilton-Rundung: jährliche Umbuchung zwischen Hauptkonten und auf ein Nebenkonto bleibt exakt', () => {
		// 1.000,01 € im Jahr von Ben auf Hauptgiro (333,34) und Tagesgeld (666,67).
		const yearly = item({
			kind: 'transfer',
			name: 'Rücklage',
			category: 'saving',
			basis: 'year',
			legs: [
				['ben', -100001],
				['main', 33334],
				['savings', 66667]
			]
		});
		const legs = monthlyLegs(yearly);
		expect(legs.reduce((s, l) => s + l.amountCents, 0)).toBe(0);
		const c = expectInvariants([...two.items, yearly], MAINS);
		const share = legs.find((l) => l.accountId === 'savings')!.amountCents;
		expect(c.saving).toBe(-102500 - share);
		expect(c.accounts.get('ben')!.saving).toBe(legs[0].amountCents);
	});

	it('Blocksumme: Umbuchungen zwischen Hauptkonten zählen nicht, gemischte nur mit dem Anteil ans Nebenkonto', () => {
		const sumOf = (items: PlanItem[], name: string) =>
			blocks(items, two.categories, MONTH, MAINS).find((b) => b.category.name === name)!.sum;
		// Haushaltsbeitrag liegt in Einnahmen: Blocksumme = gemeinsame Einnahmen.
		expect(sumOf(two.items, 'Einnahmen')).toBe(608800);
		// Ohne Hauptkonten (Stand vorher) zählte der Eingang mit.
		expect(
			blocks(two.items, two.categories, MONTH).find((b) => b.category.name === 'Einnahmen')!.sum
		).toBe(758800);
		const internal = item({
			kind: 'transfer',
			name: 'Beitrag',
			category: 'running',
			legs: [
				['ben', -50000],
				['main', 50000]
			]
		});
		const mixed = item({
			kind: 'transfer',
			name: 'Beitrag Miete',
			category: 'saving',
			legs: [
				['ben', -80000],
				['main', 50000],
				['savings', 30000]
			]
		});
		const items = [...two.items, internal, mixed];
		expect(sumOf(items, 'Laufende Kosten')).toBe(373000);
		expect(sumOf(items, 'Sparen')).toBe(102500 + 30000);
		// Die Zellen je Konto bleiben vollständig.
		const saving = blocks(items, two.categories, MONTH, MAINS).find(
			(b) => b.category.name === 'Sparen'
		)!;
		expect(saving.perAccount.get('ben')).toBe(-80000);
		// Mit einem Hauptkonto ändert sich nichts.
		expect(blocks(fx.items, fx.categories, MONTH, ['main'])).toEqual(
			blocks(fx.items, fx.categories, MONTH)
		);
	});

	it('mit einem Hauptkonto sind Liste und einzelnes Konto gleich, der Anteil ist die Kaskade', () => {
		const one = cascade(fx.items, fx.categories, ['main'], MONTH)!;
		const legacy = cascade(fx.items, fx.categories, 'main', MONTH)!;
		expect(one).toEqual(legacy);
		const { accounts, mainAccountIds, lines, ...sums } = one;
		expect(mainAccountIds).toEqual(['main']);
		expect(lines.other).toHaveLength(6);
		expect(accounts.get('main')).toEqual(sums);
		expect(cascade(fx.items, fx.categories, [], MONTH)).toBeNull();
		expect(cascade(fx.items, fx.categories, ['main', 'main'], MONTH)!.mainAccountIds).toEqual([
			'main'
		]);
	});
});

describe('Zeile „Gesamt“ und Blöcke (US-6)', () => {
	it('T-114: Gesamt je Konto wie in der Tabelle', () => {
		const totals = accountTotals(fx.items, fx.accountIds, MONTH);
		const net = Object.fromEntries([...totals].map(([id, t]) => [id, t.net]));
		expect(net).toEqual({
			main: 97500,
			joint: 833,
			fixed: -245,
			savings: 55000,
			etf: 47500,
			tom: 3000,
			mia: 2000
		});
		expect(totals.get('fixed')).toEqual({ in: 88000, out: 88245, net: -245 });
		expect(totals.get('main')).toEqual({ in: 608800, out: 511300, net: 97500 });
	});

	it('legt Konten ohne Buchungen mit 0 an und nimmt unbekannte Konten auf', () => {
		const totals = accountTotals([item({ legs: [['neu', -5]] })], ['leer'], MONTH);
		expect(totals.get('leer')).toEqual({ in: 0, out: 0, net: 0 });
		expect(totals.get('neu')!.net).toBe(-5);
	});

	it('T-115: Haus 2.119,92 je Konto; Kinder 378,00 ohne die Eingänge der Kinderkonten (AN-12)', () => {
		const all = blocks(fx.items, fx.categories, MONTH);
		const house = all.find((b) => b.category.name === 'Haus')!;
		expect(house.sum).toBe(211992);
		expect(Object.fromEntries(house.perAccount)).toEqual({
			joint: -154667,
			main: -20000,
			fixed: -37325
		});
		expect(house.rows).toHaveLength(8);
		expect(house.yearlyCount).toBe(5);
		const kids = all.find((b) => b.category.name === 'Kinder')!;
		expect(kids.sum).toBe(37800);
		expect(kids.perAccount.get('tom')).toBe(3000);
		expect(all.find((b) => b.category.name === 'Versicherungen')!.sum).toBe(34460);
		expect(all.find((b) => b.category.name === 'Sonstiges')!.sum).toBe(10160);
		expect(all.find((b) => b.category.name === 'Streaming')!.sum).toBe(3800);
		expect(all.find((b) => b.category.name === 'Einnahmen')!.sum).toBe(608800);
		expect(all.map((b) => b.category.name)).toEqual(fx.categories.map((c) => c.name));
	});

	it('T-116: Umlage ÷ 12 rundet kaufmännisch auf Cent', () => {
		expect([42000, 76200, 31000, 9500, 6].map((c) => monthlyShare(c, 'year'))).toEqual([
			3500, 6350, 2583, 792, 1
		]);
		expect(monthlyShare(9500, 'month')).toBe(9500);
	});

	it('T-117: Summen bestehen aus gerundeten Monatsanteilen und werden nicht ausgeglichen', () => {
		const fixed = accountTotals(fx.items, fx.accountIds, MONTH).get('fixed')!;
		expect(fixed.out).toBe(88245);
		expect(12 * monthlyShare(9500, 'year')).toBe(9504);
		const house = blocks(fx.items, fx.categories, MONTH).find((b) => b.category.name === 'Haus')!;
		expect(house.rows.find((r) => r.item.name === 'Schornsteinfeger')!.yearCents).toBe(9500);
		expect(house.rows.find((r) => r.item.name === 'Strom')!.yearCents).toBeNull();
	});

	it('T-118: drei Jahresposten, deren ungerundete Summe auf ,xx5 endet: App = Konvention T-6, Abweichung zur Excel-Rechnung ≤ 1 Cent je Posten', () => {
		// 42,06 € / 12 = 350,5 Cent; 76,26 € / 12 = 635,5 Cent; 9,54 € / 12 = 79,5 Cent.
		// Excel rechnet ungerundet: 1.065,5 Cent = 10,655 € (endet auf ,xx5) und zeigt 10,66 €.
		// Die App rundet jeden Monatsanteil (351 + 636 + 80) und zeigt 10,67 €.
		const amounts = [4206, 7626, 954];
		const items = amounts.map((c, i) =>
			item({ name: `J${i}`, basis: 'year', legs: [['fixed', -c]] })
		);
		const app = accountTotals(items, ['fixed'], MONTH).get('fixed')!.out;
		expect(app).toBe(351 + 636 + 80);
		const sum = amounts.reduce((s, c) => s + c, 0);
		expect((sum * 10) / 12).toBe(10655); // ungerundet in Zehntel-Cent: endet auf 5
		const excelShown = monthlyShare(sum, 'year');
		expect(excelShown).toBe(1066);
		expect(app - excelShown).toBe(1);
		expect(app - excelShown).toBeLessThanOrEqual(items.length);
		for (const c of amounts)
			expect(Math.abs(monthlyShare(c, 'year') - c / 12)).toBeLessThanOrEqual(1);
	});

	it('abgelaufene Posten bleiben sichtbar, zählen aber nicht', () => {
		const old = item({ legs: [['main', -1000]], validTo: '2026-06' });
		const [block] = blocks([old], fx.categories, MONTH);
		expect(block.rows[0].active).toBe(false);
		expect(block.sum).toBe(0);
		expect(block.perAccount.size).toBe(0);
	});
});

describe('Buchungen (US-4, F-3)', () => {
	const legs = (...pairs: [string, number][]) =>
		pairs.map(([accountId, amountCents]) => ({ accountId, amountCents }));

	it('T-119: gültige Umbuchung −50 / +30 / +20', () => {
		expect(legsError('transfer', legs(['a', -5000], ['b', 3000], ['c', 2000]))).toBeNull();
		expect(legsError('income', legs(['a', 100]))).toBeNull();
		expect(legsError('expense', legs(['a', -100]))).toBeNull();
	});

	it.each([
		[
			'transfer',
			[
				['a', -5000],
				['b', 3000],
				['c', 3000]
			],
			'ergeben nicht'
		],
		['income', [['a', -100]], 'Einnahme'],
		[
			'expense',
			[
				['a', -100],
				['b', -100]
			],
			'Ausgabe'
		],
		[
			'transfer',
			[
				['a', -100],
				['a', 100]
			],
			'nur einmal'
		],
		[
			'transfer',
			[
				['a', -100],
				['b', -100],
				['c', 200]
			],
			'Umbuchung'
		],
		['transfer', [['a', 100]], 'Umbuchung'],
		['expense', [], 'Konto'],
		['expense', [['a', 0]], 'Betrag'],
		['expense', [['a', 1.5]], 'Betrag']
	] as const)('T-119: %s mit %j → Fehler', (kind, pairs, text) => {
		expect(legsError(kind, legs(...(pairs as unknown as [string, number][])))).toContain(text);
	});

	it('T-120: Jahresbetrag auf zwei Konten: bei gleichem Rest bekommt das erste Ziel den Cent', () => {
		const six = item({
			kind: 'transfer',
			basis: 'year',
			legs: [
				['a', -60000],
				['b', 30000],
				['c', 30000]
			]
		});
		expect(monthlyLegs(six).map((l) => l.amountCents)).toEqual([-5000, 2500, 2500]);
		const hundred = item({
			kind: 'transfer',
			basis: 'year',
			legs: [
				['a', -10000],
				['b', 5000],
				['c', 5000]
			]
		});
		const m = monthlyLegs(hundred).map((l) => l.amountCents);
		expect(m).toEqual([-833, 417, 416]);
		expect(m.reduce((s, c) => s + c, 0)).toBe(0);
	});

	it('K-3: fehlende Cent gehen nach dem größten Rest (Hamilton), kein Ziel unter 0', () => {
		// 0,70 € / 12 = 5,83 Cent (Rest 10), 0,30 € / 12 = 2,5 Cent (Rest 6); Abgang 8 Cent.
		const uneven = item({
			kind: 'transfer',
			basis: 'year',
			legs: [
				['a', -100],
				['b', 30],
				['c', 70]
			]
		});
		expect(monthlyLegs(uneven).map((l) => l.amountCents)).toEqual([-8, 2, 6]);
		// Sechs Ziele mit je 1 Cent im Jahr: Abgang rundet auf 1 Cent, nur ein Ziel bekommt ihn.
		const tiny = item({
			kind: 'transfer',
			basis: 'year',
			legs: [['a', -6], ...['b', 'c', 'd', 'e', 'f', 'g'].map((k) => [k, 1] as [string, number])]
		});
		const t = monthlyLegs(tiny).map((l) => l.amountCents);
		expect(t).toEqual([-1, 1, 0, 0, 0, 0, 0]);
		expect(Math.min(...t.slice(1))).toBe(0);
	});

	it('Betrag eines Postens: Eingang bzw. Abgang', () => {
		expect(itemAmount(item({ kind: 'income', legs: [['a', 500]] }))).toBe(500);
		expect(
			itemAmount(
				item({
					kind: 'transfer',
					legs: [
						['a', -500],
						['b', 500]
					]
				})
			)
		).toBe(500);
		expect(itemAmount({ kind: 'income', legs: [] })).toBe(0);
		expect(itemAmount({ kind: 'expense', legs: [] })).toBe(0);
	});
});

describe('Gültigkeit (US-4, E-22)', () => {
	it('T-121: bis 2026-06 zählt im Juni, nicht im Juli; ab 2026-03 nicht im Februar', () => {
		const until = { validFrom: null, validTo: '2026-06' };
		expect(isActive(until, '2026-06')).toBe(true);
		expect(isActive(until, '2026-07')).toBe(false);
		const from = { validFrom: '2026-03', validTo: null };
		expect(isActive(from, '2026-02')).toBe(false);
		expect(isActive(from, '2026-03')).toBe(true);
	});

	it('T-121: unsicheres Ende ändert die Rechnung nicht, erscheint aber als Hinweis', () => {
		expect(uncertainItems(fx.items, MONTH).map((i) => i.name)).toEqual(['Zeitung']);
		expect(uncertainItems(fx.items, '2027-07')).toEqual([]);
		const certain = fx.items.map((i) => ({ ...i, endUncertain: false }));
		expect(cascade(certain, fx.categories, 'main', MONTH)!.free).toBe(
			cascade(fx.items, fx.categories, 'main', MONTH)!.free
		);
		expect(accountTotals(certain, fx.accountIds, MONTH)).toEqual(
			accountTotals(fx.items, fx.accountIds, MONTH)
		);
	});

	it('#154: ein Posten bis 12/2026 endet vor der Version ab 01/2027, bis 01/2027 oder offen nicht', () => {
		expect(endsBeforeVersion({ validTo: '2026-12' }, '2027-01')).toBe(true);
		expect(endsBeforeVersion({ validTo: '2027-01' }, '2027-01')).toBe(false);
		expect(endsBeforeVersion({ validTo: null }, '2027-01')).toBe(false);
	});

	it('#154: übernommen gilt bis zum Ende der Version, bei offenem Ende bis zu ihrem zwölften Monat', () => {
		expect(extendedValidTo({ validFrom: '2026-01' }, { validTo: '2026-12' })).toBe('2026-12');
		expect(extendedValidTo({ validFrom: '2027-01' }, { validTo: null })).toBe('2027-12');
		expect(extendedValidTo({ validFrom: '2027-07' }, { validTo: null })).toBe('2028-06');
	});

	it('#221: ein neuer Posten gilt von Beginn bis Ende der Version, bei offenem Ende bis zu ihrem zwölften Monat', () => {
		expect(newItemPeriod({ validFrom: '2026-01' }, { validTo: '2026-06' }, '2026-03')).toEqual({
			validFrom: '2026-01',
			validTo: '2026-06'
		});
		expect(newItemPeriod({ validFrom: '2027-01' }, { validTo: null }, '2026-12')).toEqual({
			validFrom: '2027-01',
			validTo: '2027-12'
		});
		// Entsperrte alte Version: Ihr Ende steht fest, auch wenn es vorbei ist.
		expect(newItemPeriod({ validFrom: '2025-01' }, { validTo: '2025-12' }, '2026-12')).toEqual({
			validFrom: '2025-01',
			validTo: '2025-12'
		});
	});

	it('#221: gilt eine offene Version länger als zwölf Monate, bleibt das Ende eines neuen Postens leer', () => {
		const period = (today: string) =>
			newItemPeriod({ validFrom: '2026-01' }, { validTo: null }, today).validTo;
		expect(period('2026-12')).toBe('2026-12');
		expect(period('2027-01')).toBe('');
	});
});

describe('Geldflüsse (US-6)', () => {
	it('fasst je Quellkonto und Zielkonten zusammen, größte zuerst, zwei Ziele bleiben eine Zeile', () => {
		const f = flows(fx.items, MONTH);
		expect(
			f.map((x) => [x.from, x.to.map((t) => `${t.accountId}:${t.amountCents}`).join(' '), x.total])
		).toEqual([
			['main', 'joint:285000', 285000],
			['main', 'fixed:88000', 88000],
			['main', 'savings:55000', 55000],
			['main', 'etf:47500', 47500],
			['main', 'tom:3000 mia:2000', 5000]
		]);
		expect(f[3].items).toEqual(['ETF-Sparplan', 'ETF Kinder']);
	});

	it('übergeht inaktive Umbuchungen und Umbuchungen ohne Quelle', () => {
		const odd = item({ kind: 'transfer', legs: [['a', 100]] });
		const old = item({
			kind: 'transfer',
			legs: [
				['a', -100],
				['b', 100]
			],
			validTo: '2020-01'
		});
		expect(flows([odd, old], MONTH)).toEqual([]);
	});
});

describe('Versionen (US-7, E-4)', () => {
	const v = (
		validFrom: string,
		lockMode: 'auto' | 'locked' | 'unlocked' = 'auto',
		lockedAt: Date | null = null
	) => ({
		id: validFrom,
		validFrom,
		lockMode,
		lockedAt
	});
	const plans = [v('2026-01'), v('2027-01'), v('2027-07')];

	it('T-123: Dezember nimmt 2026, Januar 2027, ab Juli die unterjährige Version; davor keine', () => {
		expect(planFor(plans, '2026-12')!.validFrom).toBe('2026-01');
		expect(planFor(plans, '2027-01')!.validFrom).toBe('2027-01');
		expect(planFor(plans, '2027-06')!.validFrom).toBe('2027-01');
		expect(planFor(plans, '2027-07')!.validFrom).toBe('2027-07');
		expect(planFor(plans, '2025-12')).toBeNull();
	});

	it('Zustand: gilt jetzt, Zukunft, abgeschlossen und automatisch gesperrt', () => {
		const cur = versionState(plans, plans[0], '2026-12');
		expect(cur).toMatchObject({
			validTo: '2026-12',
			status: 'current',
			locked: false,
			superseded: false
		});
		const fut = versionState(plans, plans[1], '2026-12');
		expect(fut).toMatchObject({ validTo: '2027-06', status: 'future', locked: false });
		const past = versionState(plans, plans[0], '2027-02');
		expect(past).toMatchObject({ status: 'past', locked: true, superseded: true });
		expect(past.lockedSince!.toISOString()).toBe('2027-01-01T00:00:00.000Z');
		expect(versionState(plans, plans[2], '2027-08')).toMatchObject({
			validTo: null,
			status: 'current'
		});
	});

	it('Entsperren hebt die automatische Sperre auf, Sperren von Hand gilt sofort', () => {
		expect(versionState(plans, v('2026-01', 'unlocked'), '2027-02').locked).toBe(false);
		const at = new Date('2026-12-18T10:00:00Z');
		expect(versionState(plans, v('2026-01', 'locked', at), '2026-12')).toMatchObject({
			locked: true,
			lockedSince: at
		});
		expect(versionState(plans, v('2026-01', 'locked'), '2026-12').lockedSince!.toISOString()).toBe(
			'2026-01-01T00:00:00.000Z'
		);
	});

	it('Bezugsmonat: aktueller Monat, sonst erster bzw. letzter Monat der Version', () => {
		expect(referenceMonth({ validTo: '2026-12' }, '2026-01', '2026-12')).toBe('2026-12');
		expect(referenceMonth({ validTo: null }, '2027-01', '2026-12')).toBe('2027-01');
		expect(referenceMonth({ validTo: '2025-12' }, '2025-01', '2026-12')).toBe('2025-12');
	});

	it('T-124: Vergleich 2026 → 2027: neu, entfallen, geändert; frei 975,00 → 928,00', () => {
		const before = planFixture(FIXTURE_ITEMS_2026);
		const after = planFixture(FIXTURE_ITEMS_2027);
		const diff = compare(before.items, after.items);
		expect(diff.added.map((c) => [c.name, c.delta])).toEqual([['Altersvorsorgedepot Anna', 15000]]);
		expect(diff.removed.map((c) => [c.name, c.delta])).toEqual([['Streaming Video', -2200]]);
		expect(diff.changed.map((c) => [c.name, c.fields, c.delta, c.basis])).toEqual([
			['Gehalt Anna', ['amount'], 10000, 'month'],
			['Kfz-Versicherung', ['amount'], 4800, 'year'],
			['Musikschule', ['amount'], 1900, 'month'],
			['Hort Mia', ['amount'], 1500, 'month']
		]);
		expect(cascade(after.items, after.categories, 'main', '2027-01')!.free).toBe(92800);
	});

	it('T-124: Vergleich erkennt Basis, Konto, Buchungstag, Gültigkeit, Kategorie und Art', () => {
		const a = item({ name: 'X', legs: [['a', -1200]], day: 1 });
		const changes: [Partial<FixtureItem>, string[], number][] = [
			[{ basis: 'year', legs: [['a', -1200]] }, ['basis'], 100 - 1200],
			[{ legs: [['b', -1200]] }, ['accounts'], 0],
			[{ legs: [['b', -1300]] }, ['amount', 'accounts'], 100],
			[{ day: 5 }, ['bookingDay'], 0],
			[{ validTo: '2027-06' }, ['validity'], 0],
			[{ category: 'kids' }, ['category'], 0],
			[{ kind: 'income', legs: [['a', 1200]] }, ['kind'], 0],
			[{ kind: 'income', legs: [['b', 1200]] }, ['kind', 'accounts'], 0]
		];
		for (const [change, fields, delta] of changes) {
			const b = item({ name: 'x ', legs: [['a', -1200]], day: 1, ...change });
			const [c] = compare([a], [b]).changed;
			expect(c.fields).toEqual(fields);
			expect(c.delta).toBe(delta);
		}
		expect(compare([a], [a]).changed).toEqual([]);
	});

	it('Vergleich: nur fortgeführte Posten (Übernehmen, Nachfolger) gelten als unverändert', () => {
		const periods = {
			before: { validFrom: '2026-01', validTo: '2026-12' },
			after: { validFrom: '2027-01', validTo: null }
		};
		const fields = (
			a: Partial<FixtureItem>,
			b: Partial<FixtureItem>,
			p: Parameters<typeof compare>[2] = periods
		) =>
			compare(
				[item({ legs: [['a', -1200]], ...a })],
				[item({ legs: [['a', -1200]], ...b })],
				p
			).changed.map((c) => c.fields);
		const old = { validTo: '2026-12' };
		// Übernommen bis 12/2027, Nachfolger ab 01/2027, Befristung entfernt
		expect(fields(old, { validTo: '2027-12' })).toEqual([]);
		expect(fields(old, { validFrom: '2027-01', validTo: '2027-12' })).toEqual([]);
		expect(fields({ validFrom: '2026-04' }, { validFrom: '2027-01' })).toEqual([]);
		expect(fields(old, {})).toEqual([]);
		// Neue Version schon ab 07/2026: Der alte Posten war bis zum zwölften Monat befristet.
		expect(
			fields(
				old,
				{ validTo: '2027-06' },
				{
					before: { validFrom: '2026-01', validTo: '2026-06' },
					after: { validFrom: '2026-07', validTo: null }
				}
			)
		).toEqual([]);
		// Anderer Betrag: nur der Betrag zählt als Änderung.
		expect(fields(old, { validTo: '2027-12', legs: [['a', -1300]] })).toEqual([['amount']]);
		// Echte Änderungen der Gültigkeit bleiben sichtbar.
		expect(fields(old, { validTo: '2027-06' })).toEqual([['validity']]);
		expect(fields(old, { validFrom: '2027-03', validTo: '2027-12' })).toEqual([['validity']]);
		expect(fields({ validTo: '2026-06' }, { validTo: '2027-12' })).toEqual([['validity']]);
		expect(fields({ validTo: '2030-12' }, { validTo: '2029-12' })).toEqual([['validity']]);
	});

	it('Vergleich nach Art: Einnahmen, Ausgaben, Umbuchungen; je Art geändert, neu, entfallen', () => {
		const diff = compare(
			planFixture(FIXTURE_ITEMS_2026).items,
			planFixture(FIXTURE_ITEMS_2027).items
		);
		expect(
			changesByKind(diff).map((g) => [g.kind, g.changes.map((c) => [c.name, c.status])])
		).toEqual([
			['income', [['Gehalt Anna', 'changed']]],
			[
				'expense',
				[
					['Kfz-Versicherung', 'changed'],
					['Musikschule', 'changed'],
					['Hort Mia', 'changed'],
					['Streaming Video', 'removed']
				]
			],
			['transfer', [['Altersvorsorgedepot Anna', 'added']]]
		]);
	});

	it('Vergleich nach Art: ein Posten mit neuer Art steht bei der neuen, ohne Unterschied leer', () => {
		const a = item({ name: 'X', legs: [['a', -1200]] });
		const b = item({ name: 'X', kind: 'income', legs: [['a', 1200]] });
		const groups = changesByKind(compare([a], [b]));
		expect(groups.map((g) => g.kind)).toEqual(['income']);
		expect(groups[0].changes[0].before?.kind).toBe('expense');
		expect(changesByKind(compare([a], [a]))).toEqual([]);
	});

	it('gleiche Namen werden in ihrer Reihenfolge zugeordnet', () => {
		const one = { ...item({ name: 'Abo', legs: [['a', -100]] }), id: '1', position: 1 };
		const two = { ...item({ name: 'Abo', legs: [['a', -200]] }), id: '2', position: 2 };
		const diff = compare([one, two], [one]);
		expect(diff.removed.map((c) => c.delta)).toEqual([-200]);
		expect(diff.changed).toEqual([]);
	});
});

describe('Spalten = Konten (T-127, US-3, E-23)', () => {
	const created = new Date('2025-01-01T00:00:00Z');
	const acc = (
		id: string,
		position: number,
		extra: Partial<{ createdAt: Date; archivedAt: Date | null }> = {}
	) => ({
		id,
		position,
		createdAt: created,
		archivedAt: null,
		...extra
	});
	const items = [item({ legs: [['a', -100]] })];

	it('alle Konten in ihrer Reihenfolge, auch ohne Buchungen', () => {
		const cols = planColumns(
			[acc('b', 2), acc('a', 1), acc('c', 3)],
			{ validFrom: '2026-01', lockedSince: null },
			items
		);
		expect(cols.map((c) => c.id)).toEqual(['a', 'b', 'c']);
	});

	it('ein neues Konto erscheint in offenen Versionen, in gesperrten nicht', () => {
		const late = acc('neu', 4, { createdAt: new Date('2026-12-18T10:00:00Z') });
		const open = planColumns(
			[acc('a', 1), late],
			{ validFrom: '2026-01', lockedSince: null },
			items
		);
		expect(open.map((c) => c.id)).toEqual(['a', 'neu']);
		const locked = planColumns(
			[acc('a', 1), late],
			{ validFrom: '2025-01', lockedSince: new Date('2026-01-01T00:00:00Z') },
			items
		);
		expect(locked.map((c) => c.id)).toEqual(['a']);
	});

	it('ein archiviertes Konto bleibt in alten Versionen und mit Buchungen, fehlt in neuen', () => {
		const archived = acc('alt', 2, { archivedAt: new Date('2026-06-15T10:00:00Z') });
		const cols = (validFrom: string, list = [] as PlanItem[]) =>
			planColumns([acc('a', 1), archived], { validFrom, lockedSince: null }, list).map((c) => c.id);
		expect(cols('2026-01')).toEqual(['a', 'alt']);
		expect(cols('2027-01')).toEqual(['a']);
		expect(cols('2027-01', [item({ legs: [['alt', -5]] })])).toEqual(['a', 'alt']);
	});
});

describe('Reihenfolge', () => {
	it('sortiert nach Kategorie und Position, unbekannte Kategorien ans Ende', () => {
		const lost = { ...item({ category: 'weg', legs: [['a', -1]] }), id: 'lost' };
		const out = sorted([lost, ...fx.items], fx.categories);
		expect(out[0].name).toBe('Gehalt Anna');
		expect(out.at(-1)!.id).toBe('lost');
	});
});

describe('spending: Wohin das Geld geht (#184)', () => {
	const c = cascade(fx.items, fx.categories, 'main', MONTH)!;
	const list = blocks(fx.items, fx.categories, MONTH, ['main']);

	it('zählt Umbuchungen auf Kostenkonten nicht und ergibt zusammen die Einnahmen', () => {
		const { lines, rest } = spending(list, c);
		expect(lines.map((l) => l.id)).not.toContain('running');
		expect(lines.map((l) => l.cents)).toEqual([...lines.map((l) => l.cents)].sort((a, b) => b - a));
		expect(lines.reduce((s, l) => s + l.cents, 0) + rest + c.free).toBe(c.income);
		// Gemeinschaft 8,33 bleibt, Fixkosten fehlen 2,45.
		expect(rest).toBe(588);
	});

	it('zählt Ausgaben, die direkt unter „Laufende Kosten“ stehen, mit', () => {
		const running = fx.categories.find((x) => x.stage === 'running')!;
		const rent = item({ legs: [['main', -900_00]] });
		const items = [{ ...rent, categoryId: running.id }];
		const { lines, rest } = spending(
			blocks(items, fx.categories, MONTH, ['main']),
			cascade(items, fx.categories, 'main', MONTH)!
		);
		expect(lines).toEqual([{ id: running.id, name: running.name, cents: 900_00 }]);
		expect(rest).toBe(0);
	});
});

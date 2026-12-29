import { describe, expect, it } from 'vitest';
import {
	accountFlows,
	dayText,
	flowGraph,
	flowSections,
	groupAmount,
	itemSub,
	mainSource,
	type FlowAccount
} from './flow-graph.ts';
import {
	FIXTURE_ACCOUNTS,
	FIXTURE_ACCOUNTS_TWO_MAIN,
	FIXTURE_ITEMS_2027,
	planFixture,
	withSecondMain,
	type FixtureItem
} from './fixture.ts';
import { blocks } from './plan.ts';

const MONTH = '2027-03';

/** Blöcke wie auf der Seite aus den Beispieldaten. */
function flowBlocks(items: FixtureItem[], mains = ['main'], month = MONTH) {
	const p = planFixture(items);
	return blocks(p.items, p.categories, month, mains).map((b) => ({
		id: b.category.id,
		name: b.category.name,
		stage: b.category.stage,
		sum: b.sum,
		rows: b.rows.map((r) => ({
			id: r.item.id,
			name: r.item.name,
			kind: r.item.kind,
			active: r.active,
			yearCents: r.yearCents,
			monthly: Object.fromEntries(r.monthly),
			bookingDay: r.item.bookingDay
		}))
	}));
}
const accounts = (list = FIXTURE_ACCOUNTS): FlowAccount[] =>
	list.map((a) => ({ id: a.key, name: a.name, description: '', isMain: !!a.isMain }));
const transfer = (name: string, from: string, to: string, cents: number): FixtureItem => ({
	kind: 'transfer',
	name,
	category: 'misc',
	legs: [
		[from, -cents],
		[to, cents]
	]
});

describe('Kanten des Geldflusses', () => {
	const graph = flowGraph(flowBlocks(FIXTURE_ITEMS_2027), accounts());

	it('zeigt jede Einnahme einzeln mit Konto und Buchungstag', () => {
		expect(graph.incomes.map((e) => [e.name, e.accountId, e.cents, e.bookingDay])).toEqual([
			['Gehalt Anna', 'main', 352000, 28],
			['Gehalt Ben', 'main', 215000, 15],
			['Kindergeld', 'main', 51800, 5]
		]);
	});

	it('fasst Ausgaben je Konto und Kategorie zusammen, größte zuerst', () => {
		const joint = graph.expenses.filter((e) => e.accountId === 'joint');
		expect(joint.map((e) => [e.name, e.cents, e.count])).toEqual([
			['Haus', 154667, 1],
			['Lebensmittel und Einkäufe', 110000, 1],
			['Kinder', 21000, 2]
		]);
	});

	it('fasst Umbuchungen zwischen denselben Konten zusammen und teilt mehrere Ziele auf', () => {
		const to = (id: string) => graph.transfers.find((t) => t.to === id);
		expect(to('etf')).toEqual({ from: 'main', to: 'etf', cents: 62500, count: 3 });
		expect(to('tom')?.cents).toBe(3000);
		expect(to('mia')?.cents).toBe(2000);
	});

	it('geht je Konto auf: Eingang minus Ausgang ist, was im Plan bleibt', () => {
		const net = (id: string) =>
			graph.incomes.filter((e) => e.accountId === id).reduce((s, e) => s + e.cents, 0) +
			graph.transfers.reduce(
				(s, t) => s + (t.to === id ? t.cents : t.from === id ? -t.cents : 0),
				0
			) -
			graph.expenses.filter((e) => e.accountId === id).reduce((s, e) => s + e.cents, 0);
		expect(net('main')).toBe(92800);
		expect(net('joint')).toBe(-667);
		expect(net('fixed')).toBe(-645);
	});

	it('lässt nicht mehr gültige Posten und Konten ohne Buchung weg', () => {
		const items = FIXTURE_ITEMS_2027.filter((i) => i.name === 'Zeitung');
		const later = flowGraph(flowBlocks(items, ['main'], '2027-08'), accounts());
		expect(later.expenses).toEqual([]);
		// Hauptkonten bleiben auch ohne Buchung stehen.
		expect(later.accounts.map((a) => a.id)).toEqual(['main']);
	});
});

describe('Geldfluss eines Kontos', () => {
	it('zeigt beim Kostenkonto die Quelle und jeden Posten je Kategorie', () => {
		const f = accountFlows(flowBlocks(FIXTURE_ITEMS_2027), 'fixed');
		expect(f.incomes).toEqual([]);
		expect(f.sources.map((s) => [s.accountId, s.items.map((i) => i.name)])).toEqual([
			['main', ['Dauerauftrag Fixkosten']]
		]);
		expect(f.groups.map((g) => [g.name, g.cents, g.items.length])).toEqual([
			['Haus', 37325, 6],
			['Versicherungen', 34860, 6],
			['Kinder', 8800, 2],
			['Sonstiges', 7660, 3]
		]);
		expect([f.inCents, f.outCents]).toEqual([88000, 88645]);
	});

	it('zeigt beim Hauptkonto Umbuchungen auf mehrere Konten je Ziel', () => {
		const f = accountFlows(flowBlocks(FIXTURE_ITEMS_2027), 'main');
		const kids = f.groups.find((g) => g.name === 'Kinder');
		expect(kids?.items.map((i) => [i.name, i.otherId, i.cents])).toEqual([
			['Musikschule', null, 6400],
			['Taschengeld', 'tom', 3000],
			['Taschengeld', 'mia', 2000]
		]);
		expect(f.inCents - f.outCents).toBe(92800);
	});

	it('setzt vor eine Kategorie nur ein Minus, wenn dort Geld ausgegeben wird', () => {
		const f = accountFlows(flowBlocks(FIXTURE_ITEMS_2027), 'main');
		const amount = (name: string) => groupAmount(f.groups.find((g) => g.name === name)!);
		expect(amount('Laufende Kosten')).toBe('3.730,00');
		expect(amount('Kinder')).toBe('−114,00');
	});

	it('nennt unter dem Posten Gegenkonto, Jahresbetrag oder Buchungstag', () => {
		const items = accountFlows(flowBlocks(FIXTURE_ITEMS_2027), 'main').groups.flatMap(
			(g) => g.items
		);
		const sub = (name: string) =>
			itemSub(
				items.find((i) => i.name === name)!,
				() => 'Tagesgeld'
			);
		expect(sub('Tagesgeld')).toBe('an Tagesgeld · am 10.');
		expect(sub('Musikschule')).toBe('am 20.');
		const tax = accountFlows(flowBlocks(FIXTURE_ITEMS_2027), 'fixed').groups[0].items.find(
			(i) => i.name === 'Grundsteuer'
		)!;
		expect(itemSub(tax, () => '')).toBe('420,00 im Jahr');
		expect(dayText(null)).toBe('');
	});
});

describe('Abschnitte der schmalen Darstellung', () => {
	it('stellt ein Hauptkonto, das ein anderes füllt, davor', () => {
		const graph = flowGraph(
			flowBlocks(withSecondMain(FIXTURE_ITEMS_2027), ['main', 'ben']),
			accounts(FIXTURE_ACCOUNTS_TWO_MAIN)
		);
		const sections = flowSections(graph);
		expect(sections.map((s) => s.main?.id)).toEqual(['ben', 'main']);
		expect(sections[1].children.map((a) => a.id)).toEqual([
			'joint',
			'fixed',
			'savings',
			'etf',
			'tom',
			'mia'
		]);
	});

	it('ordnet ein Konto dem Hauptkonto zu, das am meisten überweist', () => {
		const items = [transfer('A', 'main', 'joint', 100), transfer('B', 'ben', 'joint', 300)];
		const graph = flowGraph(
			flowBlocks(items, ['main', 'ben']),
			accounts(FIXTURE_ACCOUNTS_TWO_MAIN)
		);
		expect(mainSource(graph, 'joint')).toBe('ben');
	});

	it('sammelt Konten ohne Geld von einem Hauptkonto am Ende', () => {
		const items = [transfer('Umschichtung', 'savings', 'etf', 5000)];
		const sections = flowSections(flowGraph(flowBlocks(items), accounts()));
		expect(sections.map((s) => [s.main?.id ?? null, s.children.map((a) => a.id)])).toEqual([
			['main', []],
			[null, ['savings', 'etf']]
		]);
	});
});

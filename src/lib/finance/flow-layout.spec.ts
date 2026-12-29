import { describe, expect, it } from 'vitest';
import type { AccountFlowItem, FlowGraph, TransferFlow } from './flow-graph.ts';
import {
	boxStyle,
	FLOW_MIN_WIDTH,
	inflowBands,
	inflowHeight,
	layoutAccount,
	layoutFlow,
	lineScale,
	spread,
	type Box
} from './flow-layout.ts';

const account = (id: string, isMain = false) => ({ id, name: id, description: 'Zweck', isMain });
const transfer = (from: string, to: string, cents = 10000): TransferFlow => ({
	from,
	to,
	cents,
	count: 1
});
const expense = (accountId: string, categoryId: string, cents: number) => ({
	accountId,
	categoryId,
	name: categoryId,
	cents,
	count: 1
});
const income = (id: string, accountId: string, cents: number) => ({
	id,
	name: id,
	accountId,
	cents,
	bookingDay: null
});
const GRAPH: FlowGraph = {
	accounts: [account('giro', true), account('haus'), account('fix'), account('spar')],
	incomes: [income('gehalt', 'giro', 500000), income('miete', 'haus', 20000)],
	expenses: [
		expense('giro', 'handy', 2500),
		expense('haus', 'kredit', 150000),
		expense('haus', 'essen', 100000),
		expense('fix', 'strom', 19000)
	],
	transfers: [
		transfer('giro', 'haus', 250000),
		transfer('giro', 'fix', 20000),
		transfer('giro', 'spar', 50000)
	]
};
const overlap = (a: Box, b: Box) =>
	a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
function expectNoOverlap(boxes: Box[]) {
	boxes.forEach((a, i) =>
		boxes
			.slice(i + 1)
			.forEach((b) => expect(overlap(a, b), `${boxStyle(a)} | ${boxStyle(b)}`).toBe(false))
	);
}
/** Austritt (y) einer Kante am Quellkonto. */
const exit = (line: string) => Number(/^M[\d.]+ ([\d.]+)/.exec(line)![1]);

describe('spread', () => {
	it('lässt Punkte an ihrer Wunschstelle, wenn Platz ist', () => {
		expect(spread([20, 60, 90], [4, 4, 4], 0, 100)).toEqual([20, 60, 90]);
	});

	it('hält den Abstand und die Reihenfolge am Rand', () => {
		const out = spread([95, 96, 97], [10, 10, 10], 0, 100);
		expect(out).toEqual([67, 81, 95]);
	});

	it('rückt alle gleichmäßig zusammen, wenn der Platz nicht reicht', () => {
		expect(spread([0, 0, 0], [20, 20, 20], 0, 40)).toEqual([10, 20, 30]);
		expect(spread([], [], 0, 10)).toEqual([]);
	});
});

describe('lineScale', () => {
	it('macht die Dicke proportional und kleine Beträge sichtbar', () => {
		const size = lineScale([1000, 500, 1], 30);
		expect([size(1000), size(500), size(1)]).toEqual([30, 15, 1.5]);
	});
});

describe('layoutFlow', () => {
	it('stellt Karten und Texte überschneidungsfrei in die Breite', () => {
		for (const width of [FLOW_MIN_WIDTH, 1168, 1600]) {
			const l = layoutFlow(GRAPH, width);
			expect(l.width).toBe(width);
			const boxes = [...l.accounts, ...l.incomes, ...l.expenses].map((e) => e.box);
			expectNoOverlap(boxes);
			for (const b of boxes) {
				expect(b.x + b.w).toBeLessThanOrEqual(width);
				expect(b.y + b.h).toBeLessThanOrEqual(l.height);
			}
		}
	});

	it('wird nie schmaler als die Mindestbreite', () => {
		expect(layoutFlow(GRAPH, 300).width).toBe(FLOW_MIN_WIDTH);
	});

	it('zeichnet jede Kante genau einmal', () => {
		const keys = layoutFlow(GRAPH, 1168).edges.map((e) => e.key);
		expect(new Set(keys).size).toBe(keys.length);
		expect(keys).toHaveLength(9);
	});

	it('lässt Kanten das Hauptkonto in der Reihenfolge ihrer Ziele verlassen', () => {
		const l = layoutFlow(GRAPH, 1168);
		const y = (key: string) => exit(l.edges.find((e) => e.key === key)!.line);
		const order = ['a-giro-handy', 'u-giro-haus', 'u-giro-fix', 'u-giro-spar'].map(y);
		expect(order).toEqual([...order].sort((a, b) => a - b));
	});

	it('führt eine Umbuchung zurück unter allen Konten entlang', () => {
		const l = layoutFlow(
			{ ...GRAPH, transfers: [...GRAPH.transfers, transfer('fix', 'giro')] },
			1168
		);
		const lowest = Math.max(...l.accounts.map((a) => a.box.y + a.box.h));
		expect(l.transfers.find((t) => t.from === 'fix')!.y).toBeGreaterThan(lowest);
		expect(l.height).toBeGreaterThan(lowest + 24);
		// Das Konto, das zurückgibt, steht unten: Seine Linie kreuzt keine Ausgaben.
		expect(l.accounts.at(-1)!.id).toBe('fix');
	});

	it('setzt den Betrag zwischen zwei weiteren Konten in die Lücke, nicht auf eine Karte', () => {
		const l = layoutFlow(
			{
				...GRAPH,
				transfers: [...GRAPH.transfers, transfer('fix', 'spar'), transfer('spar', 'haus')]
			},
			1168
		);
		for (const t of l.transfers.filter((t) => t.from !== 'giro')) {
			for (const { box } of l.accounts) {
				expect(t.y > box.y && t.y < box.y + box.h && t.x > box.x && t.x < box.x + box.w).toBe(
					false
				);
			}
		}
	});

	it('stellt mehrere Hauptkonten untereinander und verbindet sie', () => {
		const accounts = [account('a', true), account('b', true), account('c', true), account('fix')];
		const l = layoutFlow(
			{
				accounts,
				incomes: [income('lohn', 'b', 1000)],
				expenses: [expense('c', 'x', 100), expense('a', 'y', 100)],
				transfers: [
					transfer('b', 'a'),
					transfer('a', 'b'),
					transfer('a', 'c'),
					transfer('c', 'a'),
					transfer('a', 'fix'),
					transfer('fix', 'a'),
					transfer('fix', 'c')
				]
			},
			1168
		);
		expectNoOverlap(l.accounts.map((a) => a.box));
		expect(l.edges).toHaveLength(10);
		expect(l.edges.find((e) => e.key === 'u-b-a')!.line).toMatch(/^M[\d.]+ [\d.]+V[\d.]+$/);
		expect(l.edges.every((e) => !/NaN|undefined/.test(e.line + e.head))).toBe(true);
	});

	it('kommt ohne Kanten und ohne Hauptkonto zurecht', () => {
		const l = layoutFlow({ accounts: [], incomes: [], expenses: [], transfers: [] }, 1000);
		expect(l.edges).toEqual([]);
		expect(l.height).toBeGreaterThan(0);
	});
});

describe('layoutAccount', () => {
	const item = (id: string, cents: number, extra: Partial<AccountFlowItem> = {}) => ({
		id,
		name: id,
		kind: 'expense' as const,
		cents,
		bookingDay: null,
		yearCents: null,
		otherId: null,
		...extra
	});

	it('zeigt Quellen, Einnahmen und jeden Abgang ohne Überschneidung', () => {
		const l = layoutAccount(
			{
				incomes: [item('lohn', 5000, { kind: 'income' })],
				sources: [
					{
						accountId: 'giro',
						items: [item('da', 900, { kind: 'transfer', otherId: 'giro' }), item('db', 100)]
					}
				],
				groups: [
					{ id: 'g', name: 'Haus', cents: 300, items: [item('strom', 200), item('gas', 100)] },
					{ id: 'h', name: 'Auto', cents: 50, items: [item('steuer', 50)] }
				],
				inCents: 6000,
				outCents: 350
			},
			1168
		);
		expect(l.edges).toHaveLength(6);
		expectNoOverlap([
			l.card,
			...l.incomes.map((i) => i.box),
			...l.sources.flatMap((s) => [s.box, ...s.items.map((i) => i.box)]),
			...l.groups.flatMap((g) => [g.box, ...g.items.map((i) => i.box)])
		]);
	});

	it('nutzt wie die Ansicht aller Konten die ganze Breite', () => {
		const none = { incomes: [], sources: [], groups: [], inCents: 0, outCents: 0 };
		expect(layoutAccount(none, 1888).width).toBe(1888);
		expect(layoutFlow(GRAPH, 1888).width).toBe(1888);
	});

	it('zeigt ein Konto ohne Abgänge', () => {
		const l = layoutAccount({ incomes: [], sources: [], groups: [], inCents: 0, outCents: 0 }, 100);
		expect(l.width).toBe(FLOW_MIN_WIDTH);
		expect(l.card.y + l.card.h).toBeLessThanOrEqual(l.height);
	});
});

describe('inflowBands', () => {
	it('legt die Bänder nebeneinander und endet an der Karte', () => {
		const rows = [30, 10].map((width, i) => ({ key: `${i}`, kind: 'income' as const, width }));
		const b = inflowBands(rows);
		expect(b.edges).toHaveLength(2);
		expect(b.edges[0].head).toContain(` ${inflowHeight(2)}L`);
		expect(b.width).toBeLessThan(90);
		expect(inflowHeight(0)).toBe(0);
	});
});

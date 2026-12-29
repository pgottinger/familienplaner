import { describe, expect, it } from 'vitest';
import { toPlanItem } from './fixture.ts';
import { compare } from './plan.ts';
import {
	accountChange,
	cascadeSteps,
	blockFlow,
	filterBlocks,
	isOpposite,
	rowAccounts,
	rowAmount,
	usedAccounts,
	type ListBlock,
	type ListRow
} from './plan-list.ts';

const NAMES: Record<string, string> = { giro: 'Hauptgiro', fix: 'Fixkosten', tom: 'Giro Tom' };
const nameOf = (id: string) => NAMES[id] ?? '';
const euro = (cents: number) => `${cents / 100}`;

const row = (name: string, extra: Partial<ListRow> = {}): ListRow => ({
	id: name,
	name,
	kind: 'expense',
	active: true,
	monthly: { giro: -10_00 },
	...extra
});

const BLOCKS: ListBlock[] = [
	{
		id: 'k',
		name: 'Kinder',
		stage: 'other',
		sum: 60_00,
		rows: [
			row('Musikschule', { monthly: { fix: -45_00 } }),
			row('Café', { monthly: { giro: -15_00 } }),
			row('Kindergeld', { kind: 'income', monthly: { giro: 500_00 } }),
			row('Alt', { active: false, monthly: { fix: -99_00 } })
		]
	},
	{
		id: 'l',
		name: 'Laufende Kosten',
		stage: 'running',
		sum: 80_00,
		rows: [row('Dauerauftrag', { kind: 'transfer', monthly: { giro: -80_00, fix: 80_00 } })]
	}
];
const names = (blocks: ListBlock[]) => blocks.map((b) => b.rows.map((r) => r.name));

describe('filterBlocks', () => {
	it('lässt ohne Konto und Suche alles, wie es ist', () => {
		expect(filterBlocks(BLOCKS, { query: '  ' }, nameOf)).toBe(BLOCKS);
	});

	it('zeigt je Konto nur dessen Posten und die Veränderung ohne nicht gültige', () => {
		const out = filterBlocks(BLOCKS, { accountId: 'fix' }, nameOf);
		expect(names(out)).toEqual([['Musikschule', 'Alt'], ['Dauerauftrag']]);
		expect(out.map((b) => b.sum)).toEqual([-45_00, 80_00]);
	});

	it('sucht in Name, Kategorie und Konto, ohne Groß-/Kleinschreibung und Akzente', () => {
		expect(names(filterBlocks(BLOCKS, { query: 'cafe' }, nameOf))).toEqual([['Café']]);
		expect(names(filterBlocks(BLOCKS, { query: 'laufende' }, nameOf))).toEqual([['Dauerauftrag']]);
		expect(names(filterBlocks(BLOCKS, { query: 'KINDER fixk' }, nameOf))).toEqual([
			['Musikschule', 'Alt']
		]);
		expect(filterBlocks(BLOCKS, { query: 'gibtsnicht' }, nameOf)).toEqual([]);
	});

	it('summiert bei einer Suche nur die Treffer, bei allen Posten bleibt die Blocksumme', () => {
		expect(filterBlocks(BLOCKS, { query: 'musik' }, nameOf)[0].sum).toBe(45_00);
		expect(filterBlocks(BLOCKS, { query: 'kinder' }, nameOf)[0].sum).toBe(60_00);
	});
});

describe('blockFlow', () => {
	it('zeigt Ausgaben mit Minus, reine Umbuchungen ohne Vorzeichen', () => {
		expect(BLOCKS.map(blockFlow)).toEqual([
			{ kind: 'expense', cents: -60_00 },
			{ kind: 'transfer', cents: 80_00 }
		]);
	});

	it('zeigt Einnahmen mit Plus, auch wenn die Suche nur Kindergeld unter „Kinder“ findet', () => {
		const income = {
			stage: 'income' as const,
			sum: 90_00,
			rows: [row('Gehalt', { kind: 'income' })]
		};
		expect(blockFlow(income)).toEqual({ kind: 'income', cents: 90_00 });
		const [found] = filterBlocks(BLOCKS, { query: 'kindergeld' }, nameOf);
		expect(blockFlow(found)).toEqual({ kind: 'income', cents: 500_00 });
	});

	it('zählt gemischte Kategorien nach ihrer Richtung', () => {
		const rows = [row('Hort'), row('Taschengeld', { kind: 'transfer' })];
		expect(blockFlow({ stage: 'other', sum: 30_00, rows })).toEqual({
			kind: 'expense',
			cents: -30_00
		});
	});
});

describe('Beträge und Konten eines Postens', () => {
	it('nimmt den Abgang, bei Einnahmen den Eingang', () => {
		expect(rowAmount({ monthly: { giro: -80_00, fix: 80_00 } })).toBe(80_00);
		expect(rowAmount({ monthly: { giro: 500_00 } })).toBe(500_00);
	});

	it('erkennt Posten gegen die Richtung ihres Blocks', () => {
		expect(isOpposite('income', 'other')).toBe(true);
		expect(isOpposite('expense', 'income')).toBe(true);
		expect(isOpposite('income', 'income')).toBe(false);
		expect(isOpposite('transfer', 'saving')).toBe(false);
	});

	it('beschreibt eine Umbuchung mit Pfeil, bei mehreren Zielen mit Beträgen', () => {
		expect(rowAccounts({ monthly: { giro: -80_00, fix: 80_00 } }, nameOf, euro)).toBe(
			'Hauptgiro → Fixkosten'
		);
		expect(rowAccounts({ monthly: { giro: -50_00, fix: 30_00, tom: 20_00 } }, nameOf, euro)).toBe(
			'Hauptgiro → Fixkosten 30, Giro Tom 20'
		);
		expect(rowAccounts({ monthly: { giro: -5_00 } }, nameOf, euro)).toBe('Hauptgiro');
	});

	it('nennt aus Sicht eines Kontos nur die Gegenseite', () => {
		const monthly = { giro: -80_00, fix: 80_00 };
		expect(rowAccounts({ monthly }, nameOf, euro, 'giro')).toBe('an Fixkosten');
		expect(rowAccounts({ monthly }, nameOf, euro, 'fix')).toBe('von Hauptgiro');
		expect(rowAccounts({ monthly: { giro: -5_00 } }, nameOf, euro, 'giro')).toBe('');
	});
});

describe('accountChange', () => {
	const item = (kind: 'expense' | 'transfer', legs: [string, number][]) =>
		toPlanItem({ kind, name: 'X', category: 'misc', legs }, 0);
	const change = (a: ReturnType<typeof item>, b: ReturnType<typeof item>) =>
		accountChange(compare([a], [b]).changed[0], nameOf, euro);

	it('nennt bei einer Ausgabe das alte und das neue Konto', () => {
		expect(change(item('expense', [['giro', -10_00]]), item('expense', [['fix', -10_00]]))).toEqual(
			{ before: 'Hauptgiro', after: 'Fixkosten' }
		);
	});

	it('nennt bei einer Umbuchung Quelle und Ziel, bei anderer Aufteilung die Beträge', () => {
		const to = (...targets: [string, number][]) => item('transfer', [['giro', -50_00], ...targets]);
		expect(change(to(['fix', 50_00]), to(['tom', 50_00]))).toEqual({
			before: 'Hauptgiro → Fixkosten',
			after: 'Hauptgiro → Giro Tom'
		});
		expect(change(to(['fix', 30_00], ['tom', 20_00]), to(['fix', 25_00], ['tom', 25_00]))).toEqual({
			before: 'Hauptgiro → Fixkosten 30, Giro Tom 20',
			after: 'Hauptgiro → Fixkosten 25, Giro Tom 25'
		});
	});

	it('ist leer, wenn sich nur der Betrag ändert', () => {
		expect(
			change(item('expense', [['giro', -10_00]]), item('expense', [['giro', -12_00]]))
		).toBeNull();
	});
});

describe('usedAccounts', () => {
	it('lässt Konten ohne Buchung weg, Hauptkonten nie', () => {
		const accounts = [
			{ id: 'giro', isMain: true },
			{ id: 'fix', isMain: false },
			{ id: 'tom', isMain: false }
		];
		const totals = { fix: { in: 80_00, out: 0 }, tom: { in: 0, out: 0 } };
		expect(usedAccounts(accounts, totals).map((a) => a.id)).toEqual(['giro', 'fix']);
	});
});

describe('cascadeSteps', () => {
	const sums = (income: number, running: number, saving: number, other: number) => ({
		income,
		running,
		afterRunning: income + running,
		saving,
		afterSaving: income + running + saving,
		other,
		free: income + running + saving + other
	});
	const bars = (c: ReturnType<typeof sums>) => cascadeSteps(c).map((s) => [s.left, s.width]);

	it('lässt jede Stufe dort beginnen, wo die vorige endet', () => {
		expect(bars(sums(100, -50, -20, -10))).toEqual([
			[0, 100],
			[50, 50],
			[30, 20],
			[20, 10],
			[0, 20]
		]);
	});

	it('verschiebt die Nulllinie, wenn der Monat nicht aufgeht', () => {
		expect(bars(sums(80, -100, 0, 0))).toEqual([
			[20, 80],
			[0, 100],
			[0, 0],
			[0, 0],
			[0, 20]
		]);
	});

	it('teilt ohne Posten nicht durch null', () => {
		expect(bars(sums(0, 0, 0, 0)).flat()).toEqual(Array(10).fill(0));
	});
});

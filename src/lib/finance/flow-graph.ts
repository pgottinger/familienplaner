/**
 * Geldfluss eines Plans (Issue #216): Konten sind die Knoten, Einnahmen, Ausgaben und
 * Umbuchungen die Kanten. Hier entsteht aus den gerechneten Blöcken, *was* gezeigt wird;
 * *wo* es steht, rechnet `flow-layout.ts`. Rein, ohne Server-Abhängigkeiten.
 */
import { formatEuro } from './money.ts';
import type { ItemKind } from './plan.ts';
import type { ListBlock, ListRow } from './plan-list.ts';

export interface FlowRow extends ListRow {
	bookingDay: number | null;
	/** Jahresbetrag, wenn der Posten je Jahr eingegeben ist. */
	yearCents: number | null;
}

/** Konto, wie es der Geldfluss braucht. */
export interface FlowAccount {
	id: string;
	name: string;
	description: string;
	isMain: boolean;
}

/** Einnahme: jede für sich. */
export interface IncomeFlow {
	id: string;
	name: string;
	accountId: string;
	cents: number;
	bookingDay: number | null;
}

/** Ausgaben eines Kontos in einer Kategorie. */
export interface ExpenseFlow {
	accountId: string;
	categoryId: string;
	name: string;
	/** Ohne Vorzeichen. */
	cents: number;
	count: number;
}

/** Umbuchungen von einem Konto auf ein anderes, zusammengefasst. */
export interface TransferFlow {
	from: string;
	to: string;
	cents: number;
	count: number;
}

export interface FlowGraph {
	/** Konten mit mindestens einer Kante (Hauptkonten immer), in Spaltenreihenfolge. */
	accounts: FlowAccount[];
	incomes: IncomeFlow[];
	expenses: ExpenseFlow[];
	transfers: TransferFlow[];
}

/** Abgang und Eingänge einer Umbuchung aus den Monatsanteilen. */
function transferLegs(row: ListRow): { from: string; to: [string, number][] } | null {
	const entries = Object.entries(row.monthly);
	const source = entries.find(([, v]) => v < 0);
	return source ? { from: source[0], to: entries.filter(([, v]) => v > 0) } : null;
}

/** Alle Kanten der Version im gezeigten Monat; nicht gültige Posten und 0 € fehlen. */
export function flowGraph(blocks: ListBlock<FlowRow>[], accounts: FlowAccount[]): FlowGraph {
	const incomes: IncomeFlow[] = [];
	const expenses = new Map<string, ExpenseFlow>();
	const transfers = new Map<string, TransferFlow>();
	for (const block of blocks) {
		for (const row of block.rows) {
			if (!row.active) continue;
			if (row.kind === 'transfer') {
				const legs = transferLegs(row);
				for (const [to, cents] of legs?.to ?? []) {
					const from = legs!.from;
					const key = `${from}>${to}`;
					const flow = transfers.get(key) ?? { from, to, cents: 0, count: 0 };
					flow.cents += cents;
					flow.count++;
					transfers.set(key, flow);
				}
				continue;
			}
			for (const [accountId, value] of Object.entries(row.monthly)) {
				if (!value) continue;
				if (row.kind === 'income') {
					const { id, name, bookingDay } = row;
					incomes.push({ id, name, accountId, cents: value, bookingDay });
				} else {
					const key = `${accountId}|${block.id}`;
					const flow = expenses.get(key) ?? {
						accountId,
						categoryId: block.id,
						name: block.name,
						cents: 0,
						count: 0
					};
					flow.cents -= value;
					flow.count++;
					expenses.set(key, flow);
				}
			}
		}
	}
	const graph = {
		incomes,
		expenses: [...expenses.values()].sort((a, b) => b.cents - a.cents),
		transfers: [...transfers.values()]
	};
	const used = new Set([
		...incomes.map((e) => e.accountId),
		...graph.expenses.map((e) => e.accountId),
		...graph.transfers.flatMap((e) => [e.from, e.to])
	]);
	return { accounts: accounts.filter((a) => a.isMain || used.has(a.id)), ...graph };
}

/** Ein Posten aus Sicht eines Kontos. */
export interface AccountFlowItem {
	id: string;
	name: string;
	kind: ItemKind;
	/** Ohne Vorzeichen. */
	cents: number;
	bookingDay: number | null;
	yearCents: number | null;
	/** Gegenkonto einer Umbuchung. */
	otherId: string | null;
}

export interface AccountFlows {
	incomes: AccountFlowItem[];
	/** Eingehende Umbuchungen je Quellkonto. */
	sources: { accountId: string; items: AccountFlowItem[] }[];
	/** Abgänge je Kategorie, größte Beträge zuerst. */
	groups: { id: string; name: string; cents: number; items: AccountFlowItem[] }[];
	inCents: number;
	outCents: number;
}

/** Ein- und Abgänge eines Kontos, jeder Posten einzeln (Umbuchungen je Zielkonto). */
export function accountFlows(blocks: ListBlock<FlowRow>[], accountId: string): AccountFlows {
	const incomes: AccountFlowItem[] = [];
	const sources = new Map<string, AccountFlowItem[]>();
	const groups: AccountFlows['groups'] = [];
	for (const block of blocks) {
		const out: AccountFlowItem[] = [];
		for (const row of block.rows) {
			const own = row.monthly[accountId];
			if (!row.active || !own) continue;
			const item = (cents: number, otherId: string | null): AccountFlowItem => ({
				id: row.id,
				name: row.name,
				kind: row.kind,
				cents,
				bookingDay: row.bookingDay,
				yearCents: row.yearCents,
				otherId
			});
			const legs = row.kind === 'transfer' ? transferLegs(row) : null;
			if (legs && own > 0) {
				sources.set(legs.from, [...(sources.get(legs.from) ?? []), item(own, legs.from)]);
			} else if (legs) {
				out.push(...legs.to.map(([id, cents]) => item(cents, id)));
			} else if (own > 0) {
				incomes.push(item(own, null));
			} else {
				out.push(item(-own, null));
			}
		}
		if (out.length) {
			out.sort((a, b) => b.cents - a.cents);
			groups.push({ id: block.id, name: block.name, cents: total(out), items: out });
		}
	}
	const from = [...sources].map(([id, items]) => ({ accountId: id, items }));
	return {
		incomes,
		sources: from,
		groups,
		inCents: total(incomes) + total(from.flatMap((s) => s.items)),
		outCents: total(groups)
	};
}

const total = (list: { cents: number }[]) => list.reduce((s, e) => s + e.cents, 0);

/** Abschnitt der schmalen Darstellung: ein Hauptkonto und die Konten, die es vor allem füllt. */
export interface FlowSection {
	/** Fehlt nur bei Konten, die von keinem Hauptkonto Geld bekommen. */
	main: FlowAccount | null;
	children: FlowAccount[];
}

/** Hauptkonto, von dem ein Konto am meisten bekommt. */
export function mainSource(graph: FlowGraph, accountId: string): string | null {
	const mains = new Set(graph.accounts.filter((a) => a.isMain).map((a) => a.id));
	let best: TransferFlow | null = null;
	for (const t of graph.transfers) {
		if (t.to === accountId && mains.has(t.from) && (!best || t.cents > best.cents)) best = t;
	}
	return best?.from ?? null;
}

/**
 * Abschnitte von oben nach unten (Handy): je Hauptkonto seine Konten; ein Hauptkonto, das
 * andere Hauptkonten füllt, steht vor ihnen.
 */
export function flowSections(graph: FlowGraph): FlowSection[] {
	const mains = graph.accounts.filter((a) => a.isMain);
	const others = graph.accounts.filter((a) => !a.isMain);
	const isMain = new Set(mains.map((a) => a.id));
	const balance = (id: string) =>
		graph.transfers
			.filter((t) => isMain.has(t.from) && isMain.has(t.to))
			.reduce((s, t) => s + (t.from === id ? t.cents : t.to === id ? -t.cents : 0), 0);
	const sections: FlowSection[] = [...mains]
		.sort((a, b) => balance(b.id) - balance(a.id))
		.map((main) => ({
			main,
			children: others.filter((a) => mainSource(graph, a.id) === main.id)
		}));
	const rest = others.filter((a) => !mainSource(graph, a.id));
	return rest.length ? [...sections, { main: null, children: rest }] : sections;
}

/** „am 28.“, ohne Buchungstag leer. */
export const dayText = (day: number | null) => (day ? `am ${day}.` : '');

export const itemCount = (n: number) => (n === 1 ? '1 Posten' : `${n} Posten`);

/** Unterzeile eines Postens: Gegenkonto, Jahresbetrag oder Buchungstag. */
export function itemSub(item: AccountFlowItem, nameOf: (id: string) => string): string {
	return [
		item.otherId && `an ${nameOf(item.otherId)}`,
		item.yearCents
			? `${formatEuro(Math.abs(item.yearCents), { symbol: false })} im Jahr`
			: dayText(item.bookingDay)
	]
		.filter(Boolean)
		.join(' · ');
}

/** Summe einer Kategorie: mit Minus, nur bei reinen Umbuchungen ohne (wie in der Liste). */
export function groupAmount(group: AccountFlows['groups'][number]): string {
	const moved = group.items.every((i) => i.kind === 'transfer');
	return formatEuro(moved ? group.cents : -group.cents, { symbol: false });
}

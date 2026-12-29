/**
 * Anordnung des Geldflusses auf breiten Bildschirmen (Issue #216), in echten Pixeln: links
 * Einnahmen, dann Hauptkonten, weitere Konten, rechts Ausgaben. Jede Kante verlässt ihr Konto
 * in der Reihenfolge ihrer Ziele, damit sich möglichst keine Linien kreuzen. Was gegen die
 * Richtung läuft (Tagesgeld → Hauptgiro), führt rechts an den Konten vorbei unten zurück.
 */
import {
	mainSource,
	type AccountFlowItem,
	type AccountFlows,
	type ExpenseFlow,
	type FlowAccount,
	type FlowGraph,
	type IncomeFlow,
	type TransferFlow
} from './flow-graph.ts';
import type { ItemKind } from './plan.ts';

export interface Box {
	x: number;
	y: number;
	w: number;
	h: number;
}
export interface FlowEdge {
	key: string;
	kind: ItemKind;
	/** Linie und Pfeilspitze als SVG-Pfade. */
	line: string;
	head: string;
	width: number;
}
type Placed<T> = T & { box: Box };

/** Höhe einer Zeile mit Text: 44 px zum Tippen. */
export const FLOW_ROW = 44;
/** Darunter wird die Anordnung zu eng, dann gilt die schmale Darstellung. */
export const FLOW_MIN_WIDTH = 992;
/** Darüber würden die Linien nur noch länger (Bildschirme ab etwa 2500 px). */
const MAX_WIDTH = 2200;
const TOP = 44;
const PAD = 20;
const HEAD = 9;
const MAX_LINE = 32;

/** Liniendicke nach Betrag: der größte `max` px, kleine bleiben sichtbar. */
export function lineScale(amounts: number[], max = MAX_LINE): (cents: number) => number {
	const top = Math.max(1, ...amounts);
	return (cents) => Math.max(1.5, Math.round((cents / top) * max * 10) / 10);
}

/**
 * Verteilt Punkte mit Mindestabstand auf eine Strecke, jeder so nah wie möglich an seiner
 * Wunschstelle. Die Reihenfolge bleibt; passt es nicht, rücken alle gleichmäßig zusammen.
 */
export function spread(wanted: number[], sizes: number[], lo: number, hi: number, gap = 4) {
	const n = wanted.length;
	if (!n) return [];
	const steps = sizes.slice(1).map((s, i) => (s + sizes[i]) / 2 + gap);
	const first = lo + sizes[0] / 2;
	const last = hi - sizes[n - 1] / 2;
	const need = steps.reduce((s, x) => s + x, 0);
	if (need > last - first) {
		const factor = need ? Math.max(0, last - first) / need : 0;
		let y = first;
		return wanted.map((_, i) => (i ? (y += steps[i - 1] * factor) : y));
	}
	const out: number[] = [];
	wanted.forEach((w, i) =>
		out.push(i ? Math.max(w, out[i - 1] + steps[i - 1]) : Math.max(w, first))
	);
	for (let i = n - 1; i >= 0; i--) {
		out[i] = Math.min(out[i], i === n - 1 ? last : out[i + 1] - steps[i]);
	}
	return out;
}

const r = (n: number) => Math.round(n * 10) / 10;

/** Pfeilspitze mit der Spitze bei (x, y). */
function arrow(x: number, y: number, width: number, dir: 'left' | 'right' | 'up' | 'down'): string {
	const a = Math.max(5, width / 2 + 2);
	const [dx, dy] = { left: [1, 0], right: [-1, 0], up: [0, 1], down: [0, -1] }[dir];
	const bx = x + dx * HEAD;
	const by = y + dy * HEAD;
	return `M${r(bx + dy * a)} ${r(by + dx * a)}L${r(x)} ${r(y)}L${r(bx - dy * a)} ${r(by - dx * a)}Z`;
}

/** Kante nach rechts: Bogen bis `bend`, danach waagrecht, damit Beträge darauf Platz haben. */
function rightward(
	key: string,
	kind: ItemKind,
	from: [number, number],
	to: [number, number],
	width: number,
	bend: number
): FlowEdge {
	const [x1, y1] = from;
	const [x2, y2] = to;
	const mid = (x1 + bend) / 2;
	const curve =
		Math.abs(y1 - y2) < 0.5 ? '' : `C${r(mid)} ${r(y1)} ${r(mid)} ${r(y2)} ${r(bend)} ${r(y2)}`;
	return {
		key,
		kind,
		width,
		line: `M${r(x1)} ${r(y1)}${curve}H${r(x2 - HEAD + 1)}`,
		head: arrow(x2, y2, width, 'right')
	};
}

export interface FlowLayout {
	width: number;
	height: number;
	/** Linke Kante der Spalten für die Überschriften. */
	columns: { incomes: number; mains: number; accounts: number; expenses: number };
	accounts: Placed<FlowAccount>[];
	incomes: Placed<IncomeFlow>[];
	expenses: Placed<ExpenseFlow>[];
	/** Umbuchungen mit der Mitte ihres Betragsschilds. */
	transfers: (TransferFlow & { x: number; y: number })[];
	edges: FlowEdge[];
}

const centered = (count: number, size: number, center: number) =>
	Array.from({ length: count }, (_, i) => center + (i - (count - 1) / 2) * size);

/** Mindesthöhe einer Karte; lange Namen brauchen zwei Zeilen. */
const cardHeight = (a: FlowAccount) => (a.description ? 100 : 72) + (a.name.length > 18 ? 20 : 0);

export function layoutFlow(graph: FlowGraph, available: number): FlowLayout {
	const width = Math.min(MAX_WIDTH, Math.max(FLOW_MIN_WIDTH, Math.floor(available)));
	const extra = width - FLOW_MIN_WIDTH;
	const w = {
		income: 160 + extra * 0.15,
		main: 150 + extra * 0.12,
		account: 185 + extra * 0.18,
		expense: 172 + extra * 0.2
	};
	const xIncome = PAD;
	const xMain = xIncome + w.income + 36 + extra * 0.05;
	const xExpense = width - PAD - w.expense;
	const xAccount = xExpense - 56 - w.account;
	/** Bis hier sind die Bögen fertig, rechts davon liegen Beträge und Einnahmen. */
	const bend = Math.max(xMain + w.main + 40, xAccount - 150);

	const mains = graph.accounts.filter((a) => a.isMain);
	const mainIndex = new Map(mains.map((a, i) => [a.id, i]));
	const isMain = (id: string) => mainIndex.has(id);
	const returns = new Set(
		graph.transfers.filter((t) => !isMain(t.from) && isMain(t.to)).map((t) => t.from)
	);
	// Konten beim Hauptkonto, das sie füllt; was Geld zurückgibt, steht unten.
	const rank = new Map(
		graph.accounts.map((a, i) => {
			const source = mainSource(graph, a.id);
			const main = source ? mainIndex.get(source)! : mains.length;
			return [a.id, main * 1e6 + (returns.has(a.id) ? 1e5 : 0) + i];
		})
	);
	const others = graph.accounts
		.filter((a) => !isMain(a.id))
		.sort((a, b) => rank.get(a.id)! - rank.get(b.id)!);
	const lateral = graph.transfers.filter((t) => !isMain(t.from));
	const forward = graph.transfers.filter((t) => isMain(t.from) && !isMain(t.to));
	const between = graph.transfers.filter((t) => isMain(t.from) && isMain(t.to));
	const size = lineScale(
		[...graph.incomes, ...graph.expenses, ...graph.transfers].map((e) => e.cents)
	);
	const expensesOf = (id: string) => graph.expenses.filter((e) => e.accountId === id);
	const incomesOf = (id: string) => graph.incomes.filter((e) => e.accountId === id);

	const edges: FlowEdge[] = [];
	const boxes = new Map<string, Box>();
	const incomes: FlowLayout['incomes'] = [];
	const expenses: FlowLayout['expenses'] = [];
	const transfers: FlowLayout['transfers'] = [];
	/** Abgänge der Hauptkonten nach rechts, erst am Ende mit ihrem Austritt gezeichnet. */
	const outs: { from: string; y: number; cents: number; draw: (y: number) => FlowEdge }[] = [];

	// 1. Rechte Hälfte von oben nach unten. Ausgaben der Hauptkonten laufen über den Konten
	// vorbei, die des letzten von mehreren darunter.
	let y = TOP;
	const direct = (account: FlowAccount) => {
		const list = expensesOf(account.id);
		for (const e of list) {
			const cy = y + FLOW_ROW / 2;
			const width = size(e.cents);
			expenses.push({ ...e, box: { x: xExpense, y, w: w.expense, h: FLOW_ROW } });
			outs.push({
				from: account.id,
				y: cy,
				cents: e.cents,
				draw: (from) =>
					rightward(
						`a-${e.accountId}-${e.categoryId}`,
						'expense',
						[xMain + w.main, from],
						[xExpense - 8, cy],
						width,
						bend
					)
			});
			y += FLOW_ROW;
		}
		if (list.length) y += 16;
	};
	const below = mains.length > 1 ? mains[mains.length - 1] : null;
	for (const main of mains) if (main !== below) direct(main);
	const gap = lateral.some((t) => !isMain(t.to)) ? 32 : 16;
	for (const account of others) {
		const out = expensesOf(account.id);
		const into = forward
			.filter((t) => t.to === account.id)
			.sort((a, b) => mainIndex.get(a.from)! - mainIndex.get(b.from)!);
		const own = incomesOf(account.id);
		const inHeight = into.length * 36 + own.length * FLOW_ROW;
		const h = Math.max(cardHeight(account), out.length * FLOW_ROW, inHeight + 8);
		const box = { x: xAccount, y, w: w.account, h };
		boxes.set(account.id, box);
		const center = y + h / 2;
		centered(out.length, FLOW_ROW, center).forEach((cy, i) => {
			const e = out[i];
			expenses.push({
				...e,
				box: { x: xExpense, y: cy - FLOW_ROW / 2, w: w.expense, h: FLOW_ROW }
			});
			edges.push(
				rightward(
					`a-${e.accountId}-${e.categoryId}`,
					'expense',
					[xAccount + w.account, cy],
					[xExpense - 8, cy],
					size(e.cents),
					xExpense - 20
				)
			);
		});
		let port = center - inHeight / 2;
		for (const t of into) {
			const cy = port + 18;
			port += 36;
			transfers.push({ ...t, x: xAccount - 78, y: cy });
			outs.push({
				from: t.from,
				y: cy,
				cents: t.cents,
				draw: (from) =>
					rightward(
						`u-${t.from}-${t.to}`,
						'transfer',
						[xMain + w.main, from],
						[xAccount, cy],
						size(t.cents),
						bend
					)
			});
		}
		for (const e of own) {
			const cy = port + FLOW_ROW / 2;
			port += FLOW_ROW;
			incomes.push({
				...e,
				box: { x: xAccount - 146, y: cy - FLOW_ROW / 2, w: 116, h: FLOW_ROW }
			});
			edges.push(
				rightward(
					`e-${e.id}`,
					'income',
					[xAccount - 26, cy],
					[xAccount, cy],
					size(e.cents),
					xAccount - 20
				)
			);
		}
		y += h + gap;
	}
	if (below) direct(below);

	// 2. Hauptkonten untereinander über die ganze Höhe; mehr Platz bekommt, wo mehr abgeht.
	const linked = (a: string, b: string) =>
		between.some((t) => (t.from === a && t.to === b) || (t.from === b && t.to === a));
	const gaps = mains.slice(1).map((m, i) => (linked(mains[i].id, m.id) ? 84 : 24));
	const least = mains.map((m) =>
		Math.max(
			cardHeight(m) + 24,
			incomesOf(m.id).length * 52,
			outs.filter((o) => o.from === m.id).reduce((s, o) => s + size(o.cents) + 8, 16)
		)
	);
	const sum = (list: number[]) => list.reduce((s, x) => s + x, 0);
	const free = Math.max(0, y - 16 - TOP - sum(gaps) - sum(least));
	const weight = mains.map((m) => outs.filter((o) => o.from === m.id).length);
	let my = TOP;
	mains.forEach((m, i) => {
		const share = sum(weight) ? weight[i] / sum(weight) : 1 / mains.length;
		const h = least[i] + free * share;
		boxes.set(m.id, { x: xMain, y: my, w: w.main, h });
		const list = incomesOf(m.id);
		centered(list.length, 52, my + h / 2).forEach((cy, k) => {
			const e = list[k];
			incomes.push({
				...e,
				box: { x: xIncome, y: cy - FLOW_ROW / 2, w: w.income, h: FLOW_ROW }
			});
			edges.push(
				rightward(
					`e-${e.id}`,
					'income',
					[xIncome + w.income + 8, cy],
					[xMain, cy],
					size(e.cents),
					xMain - 20
				)
			);
		});
		const own = outs.filter((o) => o.from === m.id).sort((a, b) => a.y - b.y);
		const ports = spread(
			own.map((o) => o.y),
			own.map((o) => size(o.cents)),
			my + 12,
			my + h - 12
		);
		own.forEach((o, k) => edges.push(o.draw(ports[k])));
		my += h + (gaps[i] ?? 0);
	});
	let bottom = Math.max(y - 16, my);

	// 3. Zwischen Hauptkonten: benachbarte senkrecht, sonst links vorbei.
	let leftLane = 0;
	const intoMainLeft = (box: Box) => {
		const lane = leftLane++;
		return { x: xMain - 16 - (lane % 3) * 6, y: box.y + 12 + (lane % 3) * 12 };
	};
	for (const t of between) {
		const a = boxes.get(t.from)!;
		const b = boxes.get(t.to)!;
		const key = `u-${t.from}-${t.to}`;
		const width = size(t.cents);
		const down = b.y > a.y;
		if (Math.abs(mainIndex.get(t.from)! - mainIndex.get(t.to)!) === 1) {
			// Hin und zurück nebeneinander.
			const both = between.some((o) => o.from === t.to && o.to === t.from);
			const x = xMain + w.main * (both ? (down ? 0.25 : 0.75) : 0.5);
			const y1 = down ? a.y + a.h : a.y;
			const y2 = down ? b.y : b.y + b.h;
			edges.push({
				key,
				kind: 'transfer',
				width,
				line: `M${r(x)} ${r(y1)}V${r(y2 + (down ? 1 - HEAD : HEAD - 1))}`,
				head: arrow(x, y2, width, down ? 'down' : 'up')
			});
			transfers.push({ ...t, x, y: (y1 + y2) / 2 });
		} else {
			const lane = intoMainLeft(b);
			const y1 = a.y + a.h - 12;
			edges.push({
				key,
				kind: 'transfer',
				width: Math.min(width, 6),
				line: `M${r(xMain)} ${r(y1)}H${r(lane.x)}V${r(lane.y)}H${r(xMain - HEAD + 1)}`,
				head: arrow(xMain, lane.y, Math.min(width, 6), 'right')
			});
			transfers.push({ ...t, x: lane.x, y: down ? a.y + a.h + 12 : a.y - 12 });
		}
	}

	// 4. Von den weiteren Konten weg: rechts an ihnen vorbei zum anderen Konto oder unten zurück.
	const ports = new Map<string, number>();
	const back = new Map<string, number>();
	lateral.forEach((t, i) => {
		const a = boxes.get(t.from)!;
		const b = boxes.get(t.to)!;
		const key = `u-${t.from}-${t.to}`;
		const width = Math.min(size(t.cents), 8);
		const right = xAccount + w.account;
		const lane = right + 14 + (i % 4) * 9;
		const n = ports.get(t.from) ?? 0;
		ports.set(t.from, n + 1);
		const y1 = a.y + a.h - 10 - n * 9;
		if (!isMain(t.to)) {
			const m = ports.get(`>${t.to}`) ?? 0;
			ports.set(`>${t.to}`, m + 1);
			const y2 = b.y + 10 + m * 9;
			edges.push({
				key,
				kind: 'transfer',
				width,
				line: `M${r(right)} ${r(y1)}H${r(lane)}V${r(y2)}H${r(right + HEAD - 1)}`,
				head: arrow(right, y2, width, 'left')
			});
			// Der Betrag steht in der Lücke neben dem Quellkonto, nie auf einem Konto.
			transfers.push({ ...t, x: right - 20, y: b.y > a.y ? a.y + a.h + gap / 2 : a.y - gap / 2 });
			return;
		}
		const y2 = bottom + 24;
		bottom += 36;
		const start = `M${r(right)} ${r(y1)}H${r(lane)}V${r(y2)}`;
		if (mainIndex.get(t.to) === mains.length - 1) {
			const k = back.get(t.to) ?? 0;
			back.set(t.to, k + 1);
			const x = xMain + w.main * (0.5 + (k % 3) * 0.15);
			edges.push({
				key,
				kind: 'transfer',
				width,
				line: `${start}H${r(x)}V${r(b.y + b.h + HEAD - 1)}`,
				head: arrow(x, b.y + b.h, width, 'up')
			});
		} else {
			const left = intoMainLeft(b);
			edges.push({
				key,
				kind: 'transfer',
				width,
				line: `${start}H${r(left.x)}V${r(left.y)}H${r(xMain - HEAD + 1)}`,
				head: arrow(xMain, left.y, width, 'right')
			});
		}
		transfers.push({ ...t, x: (xMain + w.main + xAccount) / 2, y: y2 });
	});

	return {
		width,
		height: Math.ceil(bottom + 24),
		columns: { incomes: xIncome, mains: xMain, accounts: xAccount, expenses: xExpense },
		accounts: [...mains, ...others].map((a) => ({ ...a, box: boxes.get(a.id)! })),
		incomes,
		expenses,
		transfers,
		edges
	};
}

export interface AccountLayout {
	width: number;
	height: number;
	columns: { from: number; account: number; to: number };
	card: Box;
	incomes: Placed<AccountFlowItem>[];
	sources: { accountId: string; box: Box; items: Placed<AccountFlowItem>[] }[];
	groups: { id: string; name: string; cents: number; box: Box; items: Placed<AccountFlowItem>[] }[];
	edges: FlowEdge[];
}

/** Ein Konto in der Mitte, links woher das Geld kommt, rechts jeder Abgang einzeln. */
export function layoutAccount(flows: AccountFlows, available: number): AccountLayout {
	const width = Math.min(MAX_WIDTH, Math.max(FLOW_MIN_WIDTH, Math.floor(available)));
	const extra = width - FLOW_MIN_WIDTH;
	const wFrom = 170 + extra * 0.12;
	const wCard = 210 + extra * 0.1;
	const wTo = 270 + extra * 0.3;
	const xTo = width - PAD - wTo;
	const xCard = PAD + wFrom + (xTo - PAD - wFrom - wCard) * 0.6;
	const all = [
		...flows.incomes,
		...flows.sources.flatMap((s) => s.items),
		...flows.groups.flatMap((g) => g.items)
	];
	const size = lineScale(
		all.map((e) => e.cents),
		24
	);

	const rows = flows.groups.flatMap((g) => g.items).length;
	const toHeight = rows * FLOW_ROW + flows.groups.length * 44;
	const sourceHeight = (n: number) => Math.max(76, n * 56);
	const fromHeight =
		flows.incomes.length * 52 +
		flows.sources.reduce((s, x) => s + sourceHeight(x.items.length) + 16, 0);
	const middle = Math.max(210, rows * 14);
	const inner = Math.max(toHeight, fromHeight, middle);
	const center = TOP + inner / 2;
	const card = { x: xCard, y: center - middle / 2, w: wCard, h: middle };
	const edges: FlowEdge[] = [];

	let y = center - fromHeight / 2;
	const into: { y: number; item: AccountFlowItem; x: number; key: string }[] = [];
	const incomes = flows.incomes.map((item) => {
		const box = { x: PAD, y: y + 4, w: wFrom, h: FLOW_ROW };
		into.push({ y: y + 26, item, x: PAD + wFrom + 8, key: `e-${item.id}` });
		y += 52;
		return { ...item, box };
	});
	const sources = flows.sources.map((s) => {
		const h = sourceHeight(s.items.length);
		const box = { x: PAD, y: y + 8, w: wFrom, h };
		const items = centered(s.items.length, 56, box.y + h / 2).map((cy, i) => {
			const item = s.items[i];
			into.push({ y: cy, item, x: PAD + wFrom, key: `u-${item.id}` });
			const x = PAD + wFrom + 10;
			return { ...item, box: { x, y: cy - 22, w: xCard - x - 24, h: FLOW_ROW } };
		});
		y += h + 16;
		return { accountId: s.accountId, box, items };
	});
	const inPorts = spread(
		into.map((e) => e.y),
		into.map((e) => size(e.item.cents)),
		card.y + 14,
		card.y + card.h - 14
	);
	into.forEach((e, i) =>
		edges.push(
			rightward(e.key, e.item.kind, [e.x, e.y], [xCard, inPorts[i]], size(e.item.cents), xCard - 12)
		)
	);

	y = center - toHeight / 2;
	const out: Placed<AccountFlowItem>[] = [];
	const groups = flows.groups.map((g) => {
		const box = { x: xTo, y, w: wTo, h: 28 };
		y += 30;
		const items = g.items.map((item) => {
			const placed = { ...item, box: { x: xTo, y, w: wTo, h: FLOW_ROW } };
			out.push(placed);
			y += FLOW_ROW;
			return placed;
		});
		y += 14;
		return { ...g, box, items };
	});
	const targets = out.map((o) => o.box.y + FLOW_ROW / 2);
	const outPorts = spread(
		targets.map((t) => center + ((t - center) * (card.h - 40)) / inner),
		out.map((o) => size(o.cents)),
		card.y + 14,
		card.y + card.h - 14
	);
	out.forEach((o, i) =>
		edges.push(
			rightward(
				`a-${o.id}-${o.otherId ?? ''}`,
				o.kind,
				[xCard + wCard, outPorts[i]],
				[xTo - 8, targets[i]],
				size(o.cents),
				xTo - 24
			)
		)
	);
	return {
		width,
		height: Math.ceil(TOP + inner + 20),
		columns: { from: PAD, account: xCard, to: xTo },
		card,
		incomes,
		sources,
		groups,
		edges
	};
}

/** Lage als Stil für absolut gesetzte Elemente. */
export const boxStyle = (b: Box) =>
	`left: ${r(b.x)}px; top: ${r(b.y)}px; width: ${r(b.w)}px; height: ${r(b.h)}px`;

export const INFLOW_ROW = 44;

/** Höhe der Eingänge über einer Karte (schmale Darstellung), mit Platz für die Pfeile. */
export const inflowHeight = (count: number) => (count ? count * INFLOW_ROW + 18 : 0);

/** Bänder von den Zeilen nach links und hinunter in die Karte; das oberste liegt außen. */
export function inflowBands(rows: { key: string; kind: ItemKind; width: number }[]): {
	width: number;
	edges: FlowEdge[];
} {
	const bottom = inflowHeight(rows.length);
	const lanes: number[] = [];
	let x = 12;
	for (const row of rows) {
		const w = Math.max(12, row.width + 4);
		lanes.push(x + w / 2);
		x += w + 3;
	}
	const right = x + 14;
	return {
		width: right,
		edges: rows.map((row, i) => {
			const y = i * INFLOW_ROW + INFLOW_ROW / 2;
			const lane = lanes[i];
			return {
				key: row.key,
				kind: row.kind,
				width: row.width,
				line: `M${r(right)} ${y}H${r(lane + 10)}Q${r(lane)} ${y} ${r(lane)} ${y + 10}V${bottom - HEAD + 1}`,
				head: arrow(lane, bottom, row.width, 'down')
			};
		})
	};
}

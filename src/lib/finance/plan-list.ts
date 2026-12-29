/**
 * Liste und Tabelle des Finanzplans (Issue #184): Filter nach Konto, Suche, die Konten
 * eines Postens als Text und die Balken der Kaskade. Rein, ohne Server-Abhängigkeiten,
 * weil die Suche im Browser läuft. Gerechnet ist dann schon alles (`plan.ts`).
 */
import type { CascadeSums, ItemChange, ItemKind, PlanItem, Stage } from './plan.ts';

/** Posten eines Blocks, wie ihn die Seite bekommt. */
export interface ListRow {
	id: string;
	name: string;
	kind: ItemKind;
	active: boolean;
	/** Monatsanteil je Konto, die Quelle einer Umbuchung negativ. */
	monthly: Record<string, number>;
}

export interface ListBlock<R extends ListRow = ListRow> {
	id: string;
	name: string;
	stage: Stage;
	/** Blocksumme ohne Vorzeichen (siehe `Block.sum`). */
	sum: number;
	rows: R[];
}

export type NameOf = (accountId: string) => string;

/** Vergleichstext der Suche: klein, ohne Akzente („Café“ findet auch „cafe“). */
const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/**
 * Blöcke für die Liste: nur Posten, die auf `accountId` buchen, und nur Treffer der Suche.
 * Jedes Wort muss im Namen, in der Kategorie oder in einem Konto vorkommen. Leere Blöcke
 * entfallen. Mit Konto ist die Summe die Veränderung dieses Kontos (mit Vorzeichen), bei
 * einer Suche ohne Konto die Summe der gezeigten Beträge (negativ, wenn sie gegen die
 * Richtung des Blocks läuft, z. B. nur Kindergeld unter „Kinder“).
 */
export function filterBlocks<R extends ListRow, B extends ListBlock<R>>(
	blocks: B[],
	filter: { accountId?: string | null; query?: string },
	nameOf: NameOf
): B[] {
	const { accountId = null } = filter;
	const words = fold(filter.query ?? '')
		.split(/\s+/)
		.filter(Boolean);
	if (!accountId && words.length === 0) return blocks;
	return blocks
		.map((block) => {
			const rows = block.rows.filter((row) => {
				if (accountId && !row.monthly[accountId]) return false;
				const text = fold(
					[row.name, block.name, ...Object.keys(row.monthly).map(nameOf)].join(' ')
				);
				return words.every((w) => text.includes(w));
			});
			const counted = rows.filter((r) => r.active);
			const sum = accountId
				? counted.reduce((s, r) => s + r.monthly[accountId], 0)
				: rows.length === block.rows.length
					? block.sum
					: counted.reduce((s, r) => s + signedAmount(r, block.stage), 0);
			return { ...block, rows, sum };
		})
		.filter((b) => b.rows.length > 0);
}

/** Betrag eines Postens ohne Vorzeichen: was abgeht, bei Einnahmen was eingeht. */
export function rowAmount(row: Pick<ListRow, 'monthly'>): number {
	const values = Object.values(row.monthly);
	const out = values.reduce((s, v) => (v < 0 ? s - v : s), 0);
	return out || values.reduce((s, v) => s + v, 0);
}

/** Läuft der Posten gegen die Richtung seines Blocks, z. B. Kindergeld unter „Kinder“? */
export function isOpposite(kind: ItemKind, stage: Stage): boolean {
	return stage === 'income' ? kind === 'expense' : kind === 'income';
}

/**
 * Summe eines Blocks (ohne Kontofilter) als Einnahme, Ausgabe oder Umbuchung: mit Vorzeichen,
 * nur wenn alle Posten umbuchen, ohne. Gemischte Blöcke zählen nach ihrer Richtung.
 */
export function blockFlow(block: Pick<ListBlock, 'stage' | 'sum' | 'rows'>): {
	kind: ItemKind;
	cents: number;
} {
	if (block.rows.length > 0 && block.rows.every((r) => r.kind === 'transfer')) {
		return { kind: 'transfer', cents: block.sum };
	}
	const cents = block.stage === 'income' ? block.sum : 0 - block.sum;
	return { kind: cents > 0 ? 'income' : 'expense', cents };
}

const signedAmount = (row: ListRow, stage: Stage) =>
	isOpposite(row.kind, stage) ? -rowAmount(row) : rowAmount(row);

/**
 * Konten eines Postens als Text: „Hauptgiro → Tagesgeld“, bei mehreren Zielen mit Beträgen.
 * Aus Sicht eines Kontos nur die Gegenseite: „an Tagesgeld“ bzw. „von Hauptgiro“.
 */
export function rowAccounts(
	row: Pick<ListRow, 'monthly'>,
	nameOf: NameOf,
	format: (cents: number) => string,
	accountId: string | null = null
): string {
	const entries = Object.entries(row.monthly);
	const from = entries.filter(([, v]) => v < 0).map(([id]) => nameOf(id));
	const targets = entries.filter(([, v]) => v >= 0);
	const to =
		targets.length > 1
			? targets.map(([id, v]) => `${nameOf(id)} ${format(v)}`)
			: targets.map(([id]) => nameOf(id));
	if (accountId) {
		if (!from.length || !to.length) return '';
		return row.monthly[accountId] < 0 ? `an ${to.join(', ')}` : `von ${from.join(', ')}`;
	}
	if (from.length && to.length) return `${from.join(', ')} → ${to.join(', ')}`;
	return [...from, ...to].join(', ');
}

/**
 * Konten eines geänderten Postens vorher und jetzt als Text (Vergleich zweier Versionen),
 * Beträge wie eingegeben, nicht je Monat. `null`, wenn sich an den Konten nichts ändert.
 */
export function accountChange(
	change: Pick<ItemChange, 'before' | 'after' | 'fields'>,
	nameOf: NameOf,
	format: (cents: number) => string
): { before: string; after: string } | null {
	const { before, after, fields } = change;
	if (!before || !after || !fields.includes('accounts')) return null;
	const text = (item: PlanItem) =>
		rowAccounts(
			{ monthly: Object.fromEntries(item.legs.map((l) => [l.accountId, l.amountCents])) },
			nameOf,
			format
		);
	return { before: text(before), after: text(after) };
}

/** Konten mit Buchungen im gezeigten Monat; Hauptkonten immer. */
export function usedAccounts<A extends { id: string; isMain: boolean }>(
	accounts: A[],
	totals: Record<string, { in: number; out: number } | undefined>
): A[] {
	return accounts.filter((a) => a.isMain || !!totals[a.id]?.in || !!totals[a.id]?.out);
}

export type StepKey = 'income' | 'running' | 'saving' | 'other' | 'free';

export interface CascadeStep {
	key: StepKey;
	cents: number;
	/** Lage des Balkens in Prozent der Breite. */
	left: number;
	width: number;
}

/**
 * Balken der Kaskade („So geht der Monat auf“): Jede Stufe beginnt, wo die vorige endet. Die
 * Skala reicht vom kleinsten bis zum größten Zwischenstand und enthält immer die 0.
 */
export function cascadeSteps(c: CascadeSums): CascadeStep[] {
	const levels = [0, c.income, c.afterRunning, c.afterSaving, c.free];
	const lo = Math.min(...levels);
	const span = Math.max(...levels) - lo || 1;
	const step = (key: StepKey, cents: number, a: number, b: number): CascadeStep => ({
		key,
		cents,
		left: ((Math.min(a, b) - lo) / span) * 100,
		width: (Math.abs(a - b) / span) * 100
	});
	return [
		step('income', c.income, 0, c.income),
		step('running', c.running, c.income, c.afterRunning),
		step('saving', c.saving, c.afterRunning, c.afterSaving),
		step('other', c.other, c.afterSaving, c.free),
		step('free', c.free, 0, c.free)
	];
}

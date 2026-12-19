/**
 * Fertig gerechnete Sicht auf eine Version des Plans (Issue #114, Bilder 1–3, 14, 16):
 * Daten einmal je Tabelle laden, dann im Speicher mit der reinen Logik aus
 * `src/lib/finance/` rechnen (T-252). Für Seiten und Export gemeinsam.
 */
import type { Db } from '../auth/db-type.ts';
import { dayInMonth, monthOfDate } from '../../finance/months.ts';
import {
	accountTotals,
	blocks,
	cascade,
	flows,
	planColumns,
	referenceMonth,
	uncertainItems,
	type AccountTotal,
	type Block,
	type Cascade,
	type Category,
	type Flow
} from '../../finance/plan.ts';
import {
	cycle,
	liquidity,
	isStaleStart,
	pickStartBalance,
	startFromBalance,
	type Liquidity,
	type LiquidityStart
} from '../../finance/liquidity.ts';
import { balancesByAccount } from './balances.ts';
import { listAccounts, type Account } from './accounts.ts';
import { listCategories } from './categories.ts';
import { listItems, listVersions, type FinItem, type VersionWithState } from './plans.ts';

export interface PlanView {
	version: VersionWithState;
	/** Monat, für den gerechnet wird (typischer Monat, Gültigkeit der Posten). */
	month: string;
	items: FinItem[];
	categories: Category[];
	/** Spalten = Konten dieser Version (E-23). */
	columns: Account[];
	/** Hauptkonten der Version in Spaltenreihenfolge (E-21); leer = keine Kaskade. */
	mains: Account[];
	cascade: Cascade | null;
	blocks: Block[];
	totals: Map<string, AccountTotal>;
	flows: Flow[];
	uncertain: FinItem[];
	/** Liquiditätsverlauf je Konto mit eingeschaltetem Verlauf (US-22). */
	liquidity: { account: Account; result: Liquidity; start: LiquidityStart }[];
}

/** Monatsstände je Konto, soweit der Verlauf sie braucht (Startstand, Stufe 2). */
export type BalancesForLiquidity = Map<string, { month: string; balanceCents: number }[]>;

export function buildPlanView(
	version: VersionWithState,
	items: FinItem[],
	accounts: Account[],
	categories: Category[],
	now: Date,
	balances: BalancesForLiquidity = new Map()
): PlanView {
	const month = referenceMonth(version.state, version.validFrom, monthOfDate(now));
	const columns: Account[] = planColumns(
		accounts,
		{ validFrom: version.validFrom, lockedSince: version.state.lockedSince },
		items
	);
	// Hauptkonten der Version (nicht die heutigen am Konto): alte Versionen bleiben stabil.
	const mains = accounts
		.filter((a) => version.mainAccountIds.includes(a.id))
		.sort((a, b) => a.position - b.position);
	for (const main of mains) if (!columns.includes(main)) columns.push(main);
	columns.sort((a, b) => a.position - b.position);
	return {
		version,
		month,
		items,
		categories,
		columns,
		mains,
		cascade: cascade(
			items,
			categories,
			mains.map((a) => a.id),
			month
		),
		blocks: blocks(
			items,
			categories,
			month,
			mains.map((a) => a.id)
		),
		totals: accountTotals(
			items,
			columns.map((a) => a.id),
			month
		),
		flows: flows(items, month),
		uncertain: uncertainItems(items, month),
		liquidity: columns
			.filter((a) => a.liquidity)
			.map((account) => {
				const input = {
					items,
					accountId: account.id,
					month,
					startDay: account.cycleStartDay,
					bufferCents: account.bufferCents
				};
				// Startstand aus dem letzten Monatsstand bis zum Zyklusende (US-22), sonst von Hand.
				const range = cycle(month, account.cycleStartDay);
				const picked = account.startFromBalance
					? pickStartBalance(balances.get(account.id) ?? [], range.end)
					: null;
				const date = picked ? dayInMonth(picked.month, 31) : '';
				const start: LiquidityStart = picked
					? {
							kind: 'balance',
							month: picked.month,
							date,
							balanceCents: picked.balanceCents,
							stale: isStaleStart(date, range.start)
						}
					: { kind: 'manual' };
				const startCents =
					start.kind === 'balance'
						? startFromBalance(input, start.date, start.balanceCents)
						: account.startBalanceCents;
				return { account, start, result: liquidity({ ...input, startCents }) };
			})
	};
}

/**
 * Sicht auf die gewünschte Version (sonst die, die jetzt gilt, sonst die neueste).
 * null, wenn es noch keine Version gibt.
 */
export function loadPlanView(
	db: Db,
	versionId: string | null,
	now = new Date()
): {
	versions: VersionWithState[];
	view: PlanView | null;
} {
	const versions = listVersions(db, now);
	const version =
		versions.find((v) => v.id === versionId) ??
		versions.find((v) => v.state.status === 'current') ??
		versions[0];
	if (!version) return { versions, view: null };
	return {
		versions,
		view: buildPlanView(
			version,
			listItems(db, version.id),
			listAccounts(db),
			listCategories(db),
			now,
			balancesByAccount(db)
		)
	};
}

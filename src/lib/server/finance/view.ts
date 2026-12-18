/**
 * Fertig gerechnete Sicht auf eine Version des Plans (Issue #114, Bilder 1–3, 14, 16):
 * Daten einmal je Tabelle laden, dann im Speicher mit der reinen Logik aus
 * `src/lib/finance/` rechnen (T-252). Für Seiten und Export gemeinsam.
 */
import type { Db } from '../auth/db-type.ts';
import { monthOfDate } from '../../finance/months.ts';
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
import { liquidity, type Liquidity } from '../../finance/liquidity.ts';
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
	main: Account | null;
	cascade: Cascade | null;
	blocks: Block[];
	totals: Map<string, AccountTotal>;
	flows: Flow[];
	uncertain: FinItem[];
	/** Liquiditätsverlauf je Konto mit eingeschaltetem Verlauf (US-22). */
	liquidity: { account: Account; result: Liquidity }[];
}

export function buildPlanView(
	version: VersionWithState,
	items: FinItem[],
	accounts: Account[],
	categories: Category[],
	now: Date
): PlanView {
	const month = referenceMonth(version.state, version.validFrom, monthOfDate(now));
	const columns: Account[] = planColumns(
		accounts,
		{ validFrom: version.validFrom, lockedSince: version.state.lockedSince },
		items
	);
	// Hauptkonto der Version (nicht das heutige am Konto): alte Versionen bleiben stabil.
	const main = accounts.find((a) => a.id === version.mainAccountId) ?? null;
	if (main && !columns.includes(main)) {
		columns.push(main);
		columns.sort((a, b) => a.position - b.position);
	}
	return {
		version,
		month,
		items,
		categories,
		columns,
		main,
		cascade: cascade(items, categories, main?.id ?? null, month),
		blocks: blocks(items, categories, month),
		totals: accountTotals(
			items,
			columns.map((a) => a.id),
			month
		),
		flows: flows(items, month),
		uncertain: uncertainItems(items, month),
		liquidity: columns
			.filter((a) => a.liquidity)
			.map((account) => ({
				account,
				result: liquidity({
					items,
					accountId: account.id,
					month,
					startDay: account.cycleStartDay,
					startCents: account.startBalanceCents,
					bufferCents: account.bufferCents
				})
			}))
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
			now
		)
	};
}

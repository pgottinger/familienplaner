import { db } from '#lib/server/db/index.ts';
import {
	loadLoanViews,
	loadPlanView,
	loansOverview,
	loadPensionViews,
	loadRetirement,
	loadSavings,
	pensionOverview,
	savingsOverview
} from '#lib/server/finance/index.ts';
import { groupAccounts } from '#lib/finance/accounts.ts';
import { spending } from '#lib/finance/plan.ts';
import { inPrices, verdict } from '#lib/finance/retirement.ts';
import { requireFinance } from './shared.server.ts';
import type { PageServerLoad } from './$types';

/**
 * Übersicht (Issue #184): vier Kennzahlen (frei im Monat, Vermögen, Restschuld, Rente), wohin
 * das Geld geht, Vermögen nach Kontoart und was zu erledigen ist.
 */
export const load: PageServerLoad = (event) => {
	requireFinance(event);
	event.depends('live:finance');
	const { versions, view } = loadPlanView(db, null);
	const now = new Date();
	const savings = loadSavings(db, now);
	const retirement = loadRetirement(db, now);
	return {
		hasVersions: versions.length > 0,
		plan: view && {
			versionId: view.version.id,
			name: view.version.name,
			status: view.version.state.status,
			month: view.month,
			cascade: view.cascade && {
				income: view.cascade.income,
				free: view.cascade.free,
				// Frei verfügbar je Hauptkonto, nur bei mehreren gezeigt.
				perAccount:
					view.mains.length > 1
						? view.mains.map((a) => ({
								id: a.id,
								name: a.name,
								free: view.cascade?.accounts.get(a.id)?.free ?? 0
							}))
						: []
			},
			spending: view.cascade && spending(view.blocks, view.cascade),
			short: view.columns
				.filter((a) => (view.totals.get(a.id)?.net ?? 0) < 0)
				.map((a) => ({ id: a.id, name: a.name, missingCents: -(view.totals.get(a.id)?.net ?? 0) })),
			uncertain: view.uncertain.map((i) => ({ id: i.id, name: i.name, validTo: i.validTo })),
			liquidity: view.liquidity
				.filter((l) => l.result.min < l.result.bufferCents || l.result.min < 0)
				.map((l) => ({
					accountId: l.account.id,
					account: l.account.name,
					min: l.result.min,
					minDate: l.result.minDate,
					buffer: l.result.bufferCents
				}))
		},
		savings: savingsOverview(savings, now),
		groups: groupAccounts(
			savings
				.filter((s) => !s.account.archivedAt)
				.map((s) => ({
					kind: s.account.kind,
					latest: s.latest && { cents: s.latest.balanceCents }
				}))
		).map((g) => ({ ...g, accounts: g.accounts.length })),
		// Wie auf der Seite „Rente“: mittleres Szenario in heutiger Kaufkraft.
		retirement: retirement && {
			from: retirement.main.from,
			roundedCents: verdict(
				inPrices(
					retirement.main.saldoCents ?? 0,
					retirement.main.from,
					retirement.now,
					retirement.settings.inflationMilliPct,
					false
				)
			).roundedCents
		},
		loans: loansOverview(loadLoanViews(db)),
		pensions: pensionOverview(loadPensionViews(db, now), now)
			.filter((p) => p.open.length)
			.map((p) => ({ id: p.id, name: p.name, open: p.open }))
	};
};

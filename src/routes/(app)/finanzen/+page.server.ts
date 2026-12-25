import { db } from '#lib/server/db/index.ts';
import {
	listAudit,
	loadLoanViews,
	loadPlanView,
	loansOverview,
	loadPensionViews,
	loadSavings,
	pensionOverview,
	savingsOverview
} from '#lib/server/finance/index.ts';
import { requireFinance } from './shared.server.ts';
import type { PageServerLoad } from './$types';

/**
 * Übersicht (Bild 1): Kaskade der geltenden Version, Hinweise, Vermögen aus den Monatsständen
 * (Stufe 2), Restschuld der Kredite (Stufe 3), erwartete Zulagen der Altersvorsorge (Stufe 4),
 * Export und Protokoll.
 */
export const load: PageServerLoad = (event) => {
	requireFinance(event);
	event.depends('live:finance');
	const { versions, view } = loadPlanView(db, null);
	const lastExport = listAudit(db, 500).find((e) => e.action === 'export') ?? null;
	const now = new Date();
	const savings = loadSavings(db, now);
	return {
		hasVersions: versions.length > 0,
		plan: view && {
			versionId: view.version.id,
			name: view.version.name,
			status: view.version.state.status,
			month: view.month,
			cascade: view.cascade && {
				income: view.cascade.income,
				afterRunning: view.cascade.afterRunning,
				afterSaving: view.cascade.afterSaving,
				saving: -view.cascade.saving,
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
			short: view.columns.filter((a) => (view.totals.get(a.id)?.net ?? 0) < 0).map((a) => a.name),
			uncertain: view.uncertain.length,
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
		loans: loansOverview(loadLoanViews(db)),
		pensions: pensionOverview(
			loadPensionViews(db, now),
			now,
			new Map(
				savings.map((s) => [
					s.account.id,
					s.latest && { month: s.latest.month, balanceCents: s.latest.balanceCents }
				])
			)
		),
		lastExport: lastExport && { at: lastExport.at, by: lastExport.personName }
	};
};

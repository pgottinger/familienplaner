import { db } from '#lib/server/db/index.ts';
import { listAudit, loadPlanView } from '#lib/server/finance/index.ts';
import { requireFinance } from './shared.server.ts';
import type { PageServerLoad } from './$types';

/** Übersicht (Bild 1): Kaskade der geltenden Version, Hinweise, Export und Protokoll. */
export const load: PageServerLoad = (event) => {
	requireFinance(event);
	event.depends('live:finance');
	const { versions, view } = loadPlanView(db, null);
	const lastExport = listAudit(db, 500).find((e) => e.action === 'export') ?? null;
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
				free: view.cascade.free
			},
			mainName: view.main?.name ?? null,
			short: view.columns.filter((a) => (view.totals.get(a.id)?.net ?? 0) < 0).map((a) => a.name),
			uncertain: view.uncertain.length,
			liquidity: view.liquidity
				.filter((l) => l.result.min < l.result.bufferCents || l.result.min < 0)
				.map((l) => ({
					account: l.account.name,
					min: l.result.min,
					minDate: l.result.minDate,
					buffer: l.result.bufferCents
				}))
		},
		lastExport: lastExport && { at: lastExport.at, by: lastExport.personName }
	};
};

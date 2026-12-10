import { db } from '#lib/server/db/index.ts';
import { parsePeriod, shoppingStats, STATS_PERIODS } from '#lib/server/shopping/index.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ url, depends }) => {
	depends('live:shopping');
	const period = parsePeriod(url.searchParams.get('zeitraum'));
	return {
		period,
		periods: STATS_PERIODS.map((p) => ({ key: p.key, label: p.label })),
		stats: shoppingStats(db, period)
	};
};

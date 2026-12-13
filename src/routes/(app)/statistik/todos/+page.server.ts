import { db } from '#lib/server/db/index.ts';
import { todayInBerlin } from '#lib/server/todos/index.ts';
import { todoStats } from '#lib/server/todos/stats.ts';
import { parsePeriod, periodOptions } from '#lib/server/stats/common.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ url, depends }) => {
	depends('live:todos');
	const period = parsePeriod(url.searchParams.get('zeitraum'));
	return { period, periods: periodOptions(), stats: todoStats(db, period, todayInBerlin()) };
};

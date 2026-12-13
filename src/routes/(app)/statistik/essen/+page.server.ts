import { db } from '#lib/server/db/index.ts';
import { todayInBerlin } from '#lib/server/todos/index.ts';
import { mealStats } from '#lib/server/meals/stats.ts';
import { parsePeriod, periodOptions } from '#lib/server/stats/common.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ url, depends }) => {
	depends('live:meals');
	const period = parsePeriod(url.searchParams.get('zeitraum'));
	return { period, periods: periodOptions(), stats: mealStats(db, period, todayInBerlin()) };
};

import { db } from '#lib/server/db/index.ts';
import { todayInBerlin } from '#lib/server/todos/index.ts';
import { KIND_LABELS, leaderboard, POINTS } from '#lib/server/score/index.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ depends }) => {
	// Punkte entstehen in allen Bereichen.
	depends('live:todos');
	depends('live:shopping');
	depends('live:meals');
	depends('live:chores');
	return {
		board: leaderboard(db, todayInBerlin()),
		points: POINTS,
		kindLabels: KIND_LABELS
	};
};

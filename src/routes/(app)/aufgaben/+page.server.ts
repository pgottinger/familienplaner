import { db } from '#lib/server/db/index.ts';
import { listWeek } from '#lib/server/chores/index.ts';
import { todayInBerlin } from '#lib/server/todos/index.ts';
import { addDays, mondayOf } from '#lib/chores/periods.ts';
import { isoWeek } from '#lib/calendar/month-view.ts';
import { choreDoneAction, choreTakeAction, requirePerson } from './shared.server.ts';
import type { Actions, PageServerLoad } from './$types';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export const load: PageServerLoad = ({ locals, url, depends }) => {
	depends('live:chores');
	const me = requirePerson(locals);
	const today = todayInBerlin();
	const requested = url.searchParams.get('woche');
	const monday = mondayOf(
		requested && DATE_RE.test(requested) && !Number.isNaN(Date.parse(requested)) ? requested : today
	);
	const onlyMine = url.searchParams.has('meine');
	const chores = listWeek(db, monday, me.id).filter(
		(c) => !onlyMine || c.occurrences.some((o) => o.mine)
	);
	return {
		today,
		monday,
		sunday: addDays(monday, 6),
		days: Array.from({ length: 7 }, (_, i) => addDays(monday, i)),
		kw: isoWeek(monday),
		currentMonday: mondayOf(today),
		onlyMine,
		chores
	};
};

export const actions: Actions = {
	done: choreDoneAction,
	take: choreTakeAction
};

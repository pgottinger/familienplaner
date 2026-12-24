import { db } from '#lib/server/db/index.ts';
import { todayInBerlin } from '#lib/server/todos/index.ts';
import { childrenWithPlans, daysFor, listChildren, planFor } from '#lib/server/school/index.ts';
import { focusDate } from '#lib/school/focus.ts';
import { isDate } from '#lib/school/time.ts';
import { schoolWeek } from '#lib/school/view.ts';
import { chooseChild, requirePerson } from './shared.server.ts';
import type { PageServerLoad } from './$types';

/** Stundenplan eines Kindes: ein Tag (Standard) oder die Woche (`?ansicht=woche`). */
export const load: PageServerLoad = ({ locals, url, cookies, depends }) => {
	depends('live:school');
	requirePerson(locals);
	const children = childrenWithPlans(db);
	const child = chooseChild(children, url, cookies, locals);
	const today = todayInBerlin();
	const focus = focusDate(new Date());
	const requested = url.searchParams.get('tag');
	const date = requested && isDate(requested) ? requested : focus;
	const week = url.searchParams.get('ansicht') === 'woche';
	const dates = week ? schoolWeek(date) : [date];
	return {
		children,
		// Gibt es überhaupt Kinder? Sonst erklärt der leere Zustand die Rolle „Kind“.
		anyChild: children.length > 0 || listChildren(db).length > 0,
		child,
		today,
		focus,
		date,
		week,
		days: child ? daysFor(db, child.id, dates) : [],
		// Zeilen der Wochenansicht: Zeitraster des am Tag gültigen Plans.
		periods: child ? (planFor(db, child.id, date)?.periods ?? []) : []
	};
};

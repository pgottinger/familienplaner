import { db } from '#lib/server/db/index.ts';
import { daysBetween, myTodos, todayInBerlin } from '#lib/server/todos/index.ts';
import { listLists as listShoppingLists, listSuggestions } from '#lib/server/shopping/index.ts';
import { requirePerson, toggleAction } from './todos/shared';
import type { Actions, PageServerLoad } from './$types';

/** Todos mit Fälligkeit innerhalb dieser Tage (oder überfällig) stehen auf der Startseite. */
const TODO_HORIZON_DAYS = 7;

export const load: PageServerLoad = ({ locals, depends }) => {
	depends('live:todos');
	depends('live:shopping');
	const me = requirePerson(locals);
	const today = todayInBerlin();

	const mine = myTodos(db, me.id, today);
	const upcoming = mine.filter(
		(t) => t.dueDate !== null && daysBetween(today, t.dueDate) <= TODO_HORIZON_DAYS
	);

	const now = new Date();
	const shopping = listShoppingLists(db).map((list) => ({
		...list,
		suggestionCount: listSuggestions(db, list.id, now).length
	}));

	return {
		today,
		todos: upcoming,
		todosLaterCount: mine.length - upcoming.length,
		todoHorizonDays: TODO_HORIZON_DAYS,
		shopping
	};
};

export const actions: Actions = {
	// Abhaken direkt auf der Startseite (gleiche Logik wie unter /todos).
	toggle: toggleAction
};

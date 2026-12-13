import { db } from '#lib/server/db/index.ts';
import { listPersons } from '#lib/server/auth/index.ts';
import { daysBetween, myTodos, todayInBerlin } from '#lib/server/todos/index.ts';
import { listLists as listShoppingLists, listSuggestions } from '#lib/server/shopping/index.ts';
import {
	getCalendarStatus,
	listEvents,
	listEventsForPerson,
	syncIfStale
} from '#lib/server/calendar/index.ts';
import { listPlan } from '#lib/server/meals/index.ts';
import { myChores } from '#lib/server/chores/index.ts';
import { requirePerson, toggleAction } from './todos/shared';
import { choreDoneAction } from './aufgaben/shared.server.ts';
import type { Actions, PageServerLoad } from './$types';

/** Todos mit Fälligkeit innerhalb dieser Tage (oder überfällig) stehen auf der Startseite. */
const TODO_HORIZON_DAYS = 7;
/** Eigene Termine: heute plus so viele weitere Tage. */
const EVENT_HORIZON_DAYS = 7;

/** Eigene Termine (heute + 7 Tage) und heutige „Familie“-Termine; null = Kalender nicht eingerichtet. */
async function loadCalendar(personId: string, today: string) {
	if (!getCalendarStatus(db).configured) return null;
	await syncIfStale(5 * 60_000, 1_500);
	const mine = listEventsForPerson(db, personId, today, EVENT_HORIZON_DAYS + 1);
	const family = listEvents(db, today, today).filter((e) => e.personIds.length === 0);
	// Für die Farben gemeinsamer Termine.
	const persons = listPersons(db).map(({ id, name, kuerzel, farbe }) => ({
		id,
		name,
		kuerzel,
		farbe
	}));
	return { mine, family, persons, horizonDays: EVENT_HORIZON_DAYS };
}

export const load: PageServerLoad = async ({ locals, depends }) => {
	depends('live:todos');
	depends('live:shopping');
	depends('live:calendar');
	depends('live:meals');
	depends('live:chores');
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
		calendar: await loadCalendar(me.id, today),
		todos: upcoming,
		todosLaterCount: mine.length - upcoming.length,
		todoHorizonDays: TODO_HORIZON_DAYS,
		shopping,
		// Aufgaben im aktuellen Zeitraum (täglich: heute, wöchentlich: diese Woche …)
		chores: myChores(db, today, me.id),
		// Essen heute und morgen
		meals: listPlan(db, today, 2)
	};
};

export const actions: Actions = {
	// Abhaken direkt auf der Startseite (gleiche Logik wie unter /todos).
	toggle: toggleAction,
	choreDone: choreDoneAction
};

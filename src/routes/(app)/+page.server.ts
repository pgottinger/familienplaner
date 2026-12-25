import { db } from '#lib/server/db/index.ts';
import { listPersons } from '#lib/server/auth/index.ts';
import { familyTodos, myTodos } from '#lib/server/todos/index.ts';
import { addDays, daysBetween, todayInBerlin } from '#lib/dates.ts';
import { listLists as listShoppingLists, listSuggestions } from '#lib/server/shopping/index.ts';
import {
	getCalendarStatus,
	listEvents,
	listEventsForPerson,
	syncIfStale
} from '#lib/server/calendar/index.ts';
import { listPlan } from '#lib/server/meals/index.ts';
import { listCurrent, myChores } from '#lib/server/chores/index.ts';
import { overview } from '#lib/server/school/index.ts';
import { groupUpcoming } from '#lib/calendar/upcoming.ts';
import { sortByFrequency } from '#lib/chores/periods.ts';
import { requirePerson, toggleAction } from './todos/shared.server.ts';
import { choreDoneAction } from './aufgaben/shared.server.ts';
import type { Actions, PageServerLoad } from './$types';

/** Todos mit Fälligkeit innerhalb dieser Tage (oder überfällig) stehen auf der Startseite. */
const TODO_HORIZON_DAYS = 7;
/** Eigene Termine (am Familiengerät: alle Termine): heute plus so viele weitere Tage. */
const EVENT_HORIZON_DAYS = 7;
/**
 * Schule (Issue #66): so viele Werktage je Kind. Der Browser wählt daraus den gemeinten Tag,
 * damit die Karte nach 15 Uhr und offline aus dem Seiten-Cache noch stimmt.
 */
const SCHOOL_DAYS = 3;
/** Essen am Familiengerät: so viele Tage ab heute. */
const KIOSK_MEAL_DAYS = 5;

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

/**
 * Familiengerät (Kioskmodus): Überblick für alle statt „Mein Tag“ – Termine aller
 * heute und die nächsten 7 Tage, Essen der nächsten 5 Tage, fällige Todos aller und die aktuellen Aufgaben mit Zuständigen.
 */
function loadKiosk(today: string, viewerId: string, hasCalendar: boolean) {
	const lastDay = addDays(today, EVENT_HORIZON_DAYS);
	return {
		days: hasCalendar
			? groupUpcoming(listEvents(db, today, lastDay), [], today).filter((d) => d.date <= lastDay)
			: null,
		meals: listPlan(db, today, KIOSK_MEAL_DAYS),
		todos: familyTodos(db, today, TODO_HORIZON_DAYS),
		// Nach Wiederholung sortiert: täglich, wöchentlich, monatlich …
		chores: sortByFrequency(listCurrent(db, today, viewerId)).map(({ occurrences, ...c }) => ({
			id: c.id,
			name: c.name,
			frequency: c.frequency,
			occurrence: occurrences[0]
		}))
	};
}

export const load: PageServerLoad = async ({ locals, depends }) => {
	depends('live:todos');
	depends('live:shopping');
	depends('live:calendar');
	depends('live:meals');
	depends('live:chores');
	depends('live:school');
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

	const calendar = await loadCalendar(me.id, today);

	return {
		today,
		/** Zeitpunkt dieses Stands – offline zeigt die Startseite „Stand von …“. */
		loadedAt: now.toISOString(),
		calendar,
		kiosk: locals.device ? loadKiosk(today, me.id, calendar !== null) : null,
		todos: upcoming,
		todosLaterCount: mine.length - upcoming.length,
		todoHorizonDays: TODO_HORIZON_DAYS,
		shopping,
		// Aufgaben im aktuellen Zeitraum (täglich: heute, wöchentlich: diese Woche …)
		chores: myChores(db, today, me.id),
		// Essen heute und morgen
		meals: listPlan(db, today, 2),
		// Schule heute/morgen: je Kind mit Plan die nächsten Werktage
		school: overview(db, today, SCHOOL_DAYS)
	};
};

export const actions: Actions = {
	// Abhaken direkt auf der Startseite (gleiche Logik wie unter /todos).
	toggle: toggleAction,
	choreDone: choreDoneAction
};

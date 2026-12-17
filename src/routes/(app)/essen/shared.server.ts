import { error } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { publish } from '#lib/server/events.ts';
import {
	getRecipeDetail,
	listPlan,
	PLAN_DAYS,
	setRating,
	toggleRating
} from '#lib/server/meals/index.ts';
import { parseRating } from '#lib/meals/ratings.ts';
import { todayInBerlin } from '#lib/server/todos/index.ts';

/**
 * Angemeldete Person für Form Actions. Actions laufen ohne das `load` des
 * (app)-Layouts, deshalb hier selbst prüfen.
 */
export function requirePerson(locals: App.Locals): CurrentPerson {
	if (!locals.person) error(401, 'Bitte zuerst anmelden.');
	return locals.person;
}

/** Änderung im Bereich Essen an alle offenen Geräte melden. */
export function notify(person: CurrentPerson) {
	publish({ topic: 'meals', personId: person.id });
}

/** Rezept mit allen Details laden oder 404. */
export function requireRecipe(id: string) {
	const recipe = getRecipeDetail(db, id);
	if (!recipe) error(404, 'Rezept nicht gefunden.');
	return recipe;
}

/** Die Tage des Plans (heute + 13) mit Belegung – für Datumsauswahlen. */
export function planChoices() {
	const today = todayInBerlin();
	return {
		today,
		days: listPlan(db, today, PLAN_DAYS).map((d) => ({ date: d.date, title: d.title }))
	};
}

/** Zurück zum Plan, mit Sprung zum Tag. */
export const planUrl = (date?: string) => `/essen${date ? `#tag-${date}` : ''}`;

/**
 * Form Action „rate“ (Essensplan und Rezeptseite): Bewertung der handelnden Person –
 * am Familiengerät die bei „Wer bist du?“ gewählte. `toggle` schickt das Gerät mit:
 * dieselbe Stufe noch einmal nimmt die Bewertung zurück (Issue #68).
 */
export function rateRecipe(locals: App.Locals, form: FormData, recipeId: string) {
	const me = requirePerson(locals);
	const rating = parseRating(form.get('rating'));
	const saved =
		rating && form.get('toggle') === '1'
			? toggleRating(db, recipeId, me.id, rating)
			: setRating(db, recipeId, me.id, rating);
	if (!saved) error(404, 'Rezept nicht gefunden.');
	notify(me);
	return { rated: true };
}

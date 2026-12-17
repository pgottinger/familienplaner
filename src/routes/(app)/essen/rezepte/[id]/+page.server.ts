import { error, fail, redirect } from '@sveltejs/kit';
import { and, asc, eq, gte } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import { actingPersonId } from '#lib/server/auth/index.ts';
import { mealPlanEntry } from '#lib/server/db/schema.ts';
import { formDate, lastCookedByRecipe, setEntry } from '#lib/server/meals/index.ts';
import {
	notify,
	planChoices,
	planUrl,
	rateRecipe,
	requirePerson,
	requireRecipe
} from '../../shared.server.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params, locals, depends }) => {
	depends('live:meals');
	const recipe = requireRecipe(params.id);
	const { today, days } = planChoices();
	const upcoming = db
		.select({ date: mealPlanEntry.date })
		.from(mealPlanEntry)
		.where(and(eq(mealPlanEntry.recipeId, recipe.id), gte(mealPlanEntry.date, today)))
		.orderBy(asc(mealPlanEntry.date))
		.all()
		.map((e) => e.date);
	// Am Familiengerät ist nichts „meins“: alle Bewertungen stehen in der Liste (Issue #68).
	const me = locals.device ? null : (locals.person?.id ?? null);
	return {
		recipe,
		myRating: recipe.ratings.find((r) => r.personId === me)?.rating ?? null,
		others: recipe.ratings.filter((r) => r.personId !== me),
		today,
		days,
		upcoming,
		lastCooked: lastCookedByRecipe(db, today).get(recipe.id) ?? null
	};
};

export const actions: Actions = {
	rate: async ({ request, locals, params }) =>
		rateRecipe(locals, await request.formData(), params.id),
	/** Auf einen Tag des Plans setzen (ersetzt, was dort steht). */
	plan: async ({ request, locals, params }) => {
		const me = requirePerson(locals);
		const date = formDate(await request.formData(), 'date');
		if (!date) return fail(400, { planError: 'Bitte einen Tag wählen.' });
		if (!setEntry(db, date, { recipeId: params.id }, actingPersonId(locals)))
			error(404, 'Rezept nicht gefunden.');
		notify(me);
		redirect(303, planUrl(date));
	}
};

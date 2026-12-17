import { error, fail, redirect } from '@sveltejs/kit';
import { and, asc, eq, gte } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import { actingPersonId } from '#lib/server/auth/index.ts';
import { mealPlanEntry } from '#lib/server/db/schema.ts';
import { formDate, lastCookedByRecipe, setEntry, setRating } from '#lib/server/meals/index.ts';
import { parseRating } from '#lib/meals/ratings.ts';
import { notify, planChoices, planUrl, requirePerson, requireRecipe } from '../../shared.server.ts';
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
	return {
		recipe,
		myRating: recipe.ratings.find((r) => r.personId === locals.person?.id)?.rating ?? null,
		others: recipe.ratings.filter((r) => r.personId !== locals.person?.id),
		today,
		days,
		upcoming,
		lastCooked: lastCookedByRecipe(db, today).get(recipe.id) ?? null
	};
};

export const actions: Actions = {
	rate: async ({ request, locals, params }) => {
		const me = requirePerson(locals);
		const form = await request.formData();
		const rating = parseRating(form.get('rating'));
		if (!setRating(db, params.id, me.id, rating)) error(404, 'Rezept nicht gefunden.');
		notify(me);
		return { rated: true };
	},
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

import { fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { actingPersonId } from '#lib/server/auth/index.ts';
import { createRecipe, listTags, parseRecipeForm } from '#lib/server/meals/index.ts';
import { addToQuery, keepQuery, RECIPE_FILTER } from '#lib/keep-query.ts';
import { notify, requirePerson } from '../../shared.server.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = () => ({ tags: listTags(db) });

export const actions: Actions = {
	default: async ({ request, locals, url }) => {
		const me = requirePerson(locals);
		const { values, raw, errors } = parseRecipeForm(await request.formData());
		if (Object.keys(errors).length > 0) return fail(400, { values: raw, errors });
		const recipe = createRecipe(db, values, actingPersonId(locals));
		notify(me);
		const query = keepQuery(url.searchParams, RECIPE_FILTER);
		redirect(303, `/essen/rezepte/${recipe.id}${addToQuery(query, 'angelegt')}`);
	}
};

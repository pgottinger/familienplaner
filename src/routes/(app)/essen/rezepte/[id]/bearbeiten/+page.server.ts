import { error, fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { deleteRecipe, listTags, parseRecipeForm, updateRecipe } from '#lib/server/meals/index.ts';
import { formatIngredientLine } from '#lib/meals/ingredients.ts';
import { notify, requirePerson, requireRecipe } from '../../../shared.server.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params }) => {
	const recipe = requireRecipe(params.id);
	return {
		id: recipe.id,
		title: recipe.title,
		values: {
			title: recipe.title,
			sourceUrl: recipe.sourceUrl ?? '',
			ingredients: recipe.ingredients.map(formatIngredientLine).join('\n'),
			instructions: recipe.instructions ?? '',
			tags: recipe.tags.join(', ')
		},
		tags: listTags(db)
	};
};

export const actions: Actions = {
	save: async ({ request, locals, params }) => {
		const me = requirePerson(locals);
		const { values, raw, errors } = parseRecipeForm(await request.formData());
		if (Object.keys(errors).length > 0) return fail(400, { values: raw, errors });
		if (!updateRecipe(db, params.id, values)) error(404, 'Rezept nicht gefunden.');
		notify(me);
		redirect(303, `/essen/rezepte/${params.id}?gespeichert`);
	},
	delete: ({ locals, params }) => {
		const me = requirePerson(locals);
		deleteRecipe(db, params.id);
		notify(me);
		redirect(303, '/essen/rezepte');
	}
};

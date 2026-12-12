import { error, fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import {
	clearEntry,
	formDate,
	getEntry,
	getRecipe,
	listRecipes,
	listTags,
	moveEntry,
	parsePlanText,
	planRandom,
	setEntry
} from '#lib/server/meals/index.ts';
import { formText } from '#lib/server/shopping/index.ts';
import { isValidDate } from '#lib/server/todos/index.ts';
import { notify, planChoices, planUrl, requirePerson } from '../../shared.server.ts';
import type { Actions, PageServerLoad } from './$types';

function requireDate(value: string): string {
	if (!isValidDate(value)) error(404, 'Unbekannter Tag.');
	return value;
}

export const load: PageServerLoad = ({ params, locals, url, depends }) => {
	depends('live:meals');
	const date = requireDate(params.date);
	const { today, days } = planChoices();
	const entry = getEntry(db, date);
	const recipe = entry?.recipeId ? getRecipe(db, entry.recipeId) : undefined;
	return {
		date,
		today,
		days,
		entry: entry
			? {
					recipeId: entry.recipeId,
					title: recipe?.title ?? entry.text ?? '',
					isText: !entry.recipeId
				}
			: null,
		recipes: listRecipes(db, locals.person?.id ?? null, today),
		tags: listTags(db),
		q: url.searchParams.get('q') ?? ''
	};
};

export const actions: Actions = {
	setRecipe: async ({ request, locals, params }) => {
		const me = requirePerson(locals);
		const date = requireDate(params.date);
		const recipeId = formText(await request.formData(), 'recipeId');
		if (!setEntry(db, date, { recipeId }, me.id)) error(404, 'Rezept nicht gefunden.');
		notify(me);
		redirect(303, planUrl(date));
	},
	setText: async ({ request, locals, params }) => {
		const me = requirePerson(locals);
		const date = requireDate(params.date);
		const { text, error: textError } = parsePlanText(await request.formData());
		if (textError) return fail(400, { text, textError });
		setEntry(db, date, { text }, me.id);
		notify(me);
		redirect(303, planUrl(date));
	},
	random: ({ locals, params }) => {
		const me = requirePerson(locals);
		const date = requireDate(params.date);
		if (planRandom(db, [date], [], me.id) === 0) {
			return fail(400, { randomError: 'Noch keine passenden Rezepte.' });
		}
		notify(me);
		return { randomized: true };
	},
	move: async ({ request, locals, params }) => {
		const me = requirePerson(locals);
		const date = requireDate(params.date);
		const to = formDate(await request.formData(), 'to');
		if (!to) return fail(400, { moveError: 'Bitte einen Tag wählen.' });
		if (!moveEntry(db, date, to, me.id)) {
			return fail(409, { moveError: 'An diesem Tag ist nichts geplant.' });
		}
		notify(me);
		redirect(303, planUrl(to));
	},
	clear: ({ locals, params }) => {
		const me = requirePerson(locals);
		const date = requireDate(params.date);
		clearEntry(db, date);
		notify(me);
		redirect(303, planUrl(date));
	}
};

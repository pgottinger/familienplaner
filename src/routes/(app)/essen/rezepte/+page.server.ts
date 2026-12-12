import { db } from '#lib/server/db/index.ts';
import { listRecipes, listTags } from '#lib/server/meals/index.ts';
import { todayInBerlin } from '#lib/server/todos/index.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, url, depends }) => {
	depends('live:meals');
	const today = todayInBerlin();
	return {
		today,
		// Alle Rezepte; gefiltert wird in der Seite (ohne JavaScript beim Rendern auf dem Server).
		recipes: listRecipes(db, locals.person?.id ?? null, today),
		tags: listTags(db),
		q: url.searchParams.get('q') ?? '',
		selectedTags: url.searchParams.getAll('tag')
	};
};

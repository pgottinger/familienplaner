import { error, fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import {
	deleteArticle,
	getArticle,
	isArticleNameTaken,
	listCatalog,
	listLists,
	parseArticleFields,
	pickStartList,
	updateArticle
} from '#lib/server/shopping/index.ts';
import { checkListChoice, lastListId, notify, requirePerson } from '../../shared.server.ts';
import type { Actions, PageServerLoad } from './$types';

function requireArticle(id: string) {
	const a = getArticle(db, id);
	if (!a) error(404, 'Artikel nicht gefunden.');
	return a;
}

export const load: PageServerLoad = ({ params, cookies }) => {
	const a = requireArticle(params.articleId);
	const entry = listCatalog(db).find((c) => c.id === a.id);
	const lists = listLists(db).map((l) => ({ id: l.id, name: l.name }));
	const startList = a.listId ?? pickStartList(lists, lastListId(cookies));
	return {
		article: {
			id: a.id,
			name: a.name,
			defaultQuantity: a.defaultQuantity,
			recurring: a.recurring,
			intervalDays: a.intervalDays,
			// Katalogartikel → Stammartikel: Standard ist die zuletzt benutzte Liste.
			listId: a.recurring ? (a.listId ?? '') : (startList ?? ''),
			daysSince: entry?.daysSince ?? null
		},
		lists
	};
};

export const actions: Actions = {
	save: async ({ request, params, locals }) => {
		const me = requirePerson(locals);
		const a = requireArticle(params.articleId);
		const { values, raw, errors } = parseArticleFields(await request.formData(), 'edit');
		const listError = checkListChoice(values.listId);
		if (listError) errors.listId = listError;
		if (!errors.name && isArticleNameTaken(db, values.name, a.id)) {
			errors.name = 'Einen Artikel mit diesem Namen gibt es schon.';
		}
		if (Object.keys(errors).length > 0) {
			return fail(400, { values: { ...values, intervalDays: raw.intervalDays }, errors });
		}
		updateArticle(db, a.id, values);
		notify(me);
		redirect(303, '/einkauf/stammartikel');
	},

	delete: ({ params, locals }) => {
		const me = requirePerson(locals);
		const a = requireArticle(params.articleId);
		deleteArticle(db, a.id);
		notify(me);
		redirect(303, '/einkauf/stammartikel');
	}
};

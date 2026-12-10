import { error, fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import {
	deleteItem,
	getArticle,
	getItem,
	listArticleNames,
	parseItemFields,
	updateItem
} from '#lib/server/shopping/index.ts';
import { notify, requireList, requirePerson } from '../../../shared.server.ts';
import type { Actions, PageServerLoad } from './$types';

function requireItem(listId: string, itemId: string) {
	const item = getItem(db, listId, itemId);
	if (!item) error(404, 'Eintrag nicht gefunden.');
	return item;
}

export const load: PageServerLoad = ({ params }) => {
	const list = requireList(params.id);
	const item = requireItem(list.id, params.itemId);
	const art = item.articleId ? getArticle(db, item.articleId) : undefined;
	return {
		list: { id: list.id, name: list.name },
		item: { id: item.id, name: item.name, quantity: item.quantity },
		article: art ? { id: art.id, recurring: art.recurring, intervalDays: art.intervalDays } : null,
		articleNames: listArticleNames(db)
	};
};

export const actions: Actions = {
	update: async ({ request, params, locals }) => {
		const me = requirePerson(locals);
		const list = requireList(params.id);
		requireItem(list.id, params.itemId);
		const { values, errors } = parseItemFields(await request.formData());
		if (Object.keys(errors).length > 0) return fail(400, { values, errors });
		updateItem(db, list.id, params.itemId, values);
		notify(me, list.id);
		redirect(303, `/einkauf/${list.id}?bearbeiten`);
	},

	delete: ({ params, locals }) => {
		const me = requirePerson(locals);
		const list = requireList(params.id);
		requireItem(list.id, params.itemId);
		deleteItem(db, list.id, params.itemId);
		notify(me, list.id);
		redirect(303, `/einkauf/${list.id}?bearbeiten`);
	}
};

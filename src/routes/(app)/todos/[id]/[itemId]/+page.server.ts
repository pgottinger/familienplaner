import { fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { publish } from '#lib/server/events.ts';
import {
	deleteItem,
	getItem,
	getList,
	listLists,
	listPersonRefs,
	moveItem,
	parseItemFields,
	todayInBerlin,
	updateItem
} from '#lib/server/todos/index.ts';
import { findItem, findList, requirePerson, toggleAction } from '../../shared';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params, depends, locals }) => {
	depends('live:todos');
	requirePerson(locals);
	const list = findList(params.id);
	const row = findItem(params.itemId, list.id);
	return {
		list: { id: list.id, name: list.name },
		item: getItem(db, row.id, todayInBerlin())!,
		lists: listLists(db).map(({ id, name }) => ({ id, name })),
		persons: listPersonRefs(db)
	};
};

export const actions: Actions = {
	update: async ({ request, params, locals }) => {
		const me = requirePerson(locals);
		const list = findList(params.id);
		const item = findItem(params.itemId, list.id);
		const form = await request.formData();
		const { values, errors } = parseItemFields(db, form);
		const targetId = form.get('listId');
		const target = typeof targetId === 'string' && targetId ? getList(db, targetId) : list;
		const listError = target ? undefined : 'Diese Liste gibt es nicht mehr.';
		if (Object.keys(errors).length > 0 || listError) {
			return fail(400, { update: { values, errors, listError } });
		}
		updateItem(db, item.id, values);
		if (target!.id !== list.id) moveItem(db, item.id, target!.id);
		publish({ topic: 'todos', listId: list.id, personId: me.id });
		if (target!.id !== list.id) publish({ topic: 'todos', listId: target!.id, personId: me.id });
		redirect(303, `/todos/${target!.id}`);
	},

	toggle: toggleAction,

	delete: ({ params, locals }) => {
		const me = requirePerson(locals);
		const list = findList(params.id);
		const item = findItem(params.itemId, list.id);
		deleteItem(db, item.id);
		publish({ topic: 'todos', listId: list.id, personId: me.id });
		redirect(303, `/todos/${list.id}`);
	}
};

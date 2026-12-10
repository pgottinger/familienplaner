import { fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { publish } from '#lib/server/events.ts';
import {
	createList,
	ensureDefaultList,
	listLists,
	myTodos,
	parseListName,
	todayInBerlin
} from '#lib/server/todos/index.ts';
import { requirePerson, toggleAction } from './shared';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, depends }) => {
	depends('live:todos');
	const me = requirePerson(locals);
	if (ensureDefaultList(db)) publish({ topic: 'todos', personId: me.id });
	return {
		lists: listLists(db),
		mine: myTodos(db, me.id, todayInBerlin())
	};
};

export const actions: Actions = {
	createList: async ({ request, locals }) => {
		const me = requirePerson(locals);
		const { name, error } = parseListName(await request.formData());
		if (error) return fail(400, { createList: { name, error } });
		const id = createList(db, name);
		publish({ topic: 'todos', listId: id, personId: me.id });
		redirect(303, `/todos/${id}`);
	},

	toggle: toggleAction
};

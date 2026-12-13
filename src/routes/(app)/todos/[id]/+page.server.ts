import { fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { publish } from '#lib/server/events.ts';
import {
	addItem,
	clearDone,
	deleteItemWithUndo,
	deleteList,
	listItems,
	listPersonRefs,
	parseItemFields,
	parseListName,
	renameList,
	restoreItem,
	todayInBerlin
} from '#lib/server/todos/index.ts';
import { findItem, findList, requirePerson, toggleAction } from '../shared';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params, depends, locals }) => {
	depends('live:todos');
	requirePerson(locals);
	const list = findList(params.id);
	return {
		list: { id: list.id, name: list.name },
		...listItems(db, list.id, todayInBerlin()),
		persons: listPersonRefs(db)
	};
};

export const actions: Actions = {
	add: async ({ request, params, locals }) => {
		const me = requirePerson(locals);
		const list = findList(params.id);
		const { values, errors } = parseItemFields(db, await request.formData());
		if (Object.keys(errors).length > 0) return fail(400, { add: { values, errors } });
		addItem(db, list.id, values, me.id);
		publish({ topic: 'todos', listId: list.id, personId: me.id });
		return { added: true };
	},

	toggle: toggleAction,

	/** Löschen (von der Eintragsseite): sofort, mit „Rückgängig“ auf dieser Seite. */
	deleteItem: async ({ request, params, locals }) => {
		const me = requirePerson(locals);
		const list = findList(params.id);
		const id = (await request.formData()).get('id');
		const item = findItem(typeof id === 'string' ? id : '', list.id);
		const deleted = deleteItemWithUndo(db, item.id);
		publish({ topic: 'todos', listId: list.id, personId: me.id });
		return { deleted };
	},

	/** „Rückgängig“ nach dem Löschen: Eintrag an alter Stelle wieder anlegen. */
	restore: async ({ request, params, locals }) => {
		const me = requirePerson(locals);
		const list = findList(params.id);
		const form = await request.formData();
		const { values, errors } = parseItemFields(db, form);
		if (Object.keys(errors).length > 0) return fail(400, { restoreError: true });
		const position = Number(form.get('position'));
		restoreItem(
			db,
			list.id,
			values,
			{ position: Number.isFinite(position) ? position : null, done: form.get('done') === '1' },
			me.id
		);
		publish({ topic: 'todos', listId: list.id, personId: me.id });
		return { restored: true };
	},

	clearDone: ({ params, locals }) => {
		const me = requirePerson(locals);
		const list = findList(params.id);
		clearDone(db, list.id);
		publish({ topic: 'todos', listId: list.id, personId: me.id });
		return { cleared: true };
	},

	rename: async ({ request, params, locals }) => {
		const me = requirePerson(locals);
		const list = findList(params.id);
		const { name, error } = parseListName(await request.formData());
		if (error) return fail(400, { rename: { name, error } });
		renameList(db, list.id, name);
		publish({ topic: 'todos', listId: list.id, personId: me.id });
		return { renamed: true };
	},

	deleteList: ({ params, locals }) => {
		const me = requirePerson(locals);
		const list = findList(params.id);
		deleteList(db, list.id);
		publish({ topic: 'todos', listId: list.id, personId: me.id });
		redirect(303, '/todos');
	}
};

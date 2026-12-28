import { error, fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { publish } from '#lib/server/events.ts';
import {
	allTodos,
	createList,
	deleteList,
	getList,
	ensureDefaultList,
	myTodos,
	parseListName,
	renameList,
	reorderLists
} from '#lib/server/todos/index.ts';
import { todayInBerlin } from '#lib/dates.ts';
import { requirePerson, toggleAction } from './shared.server.ts';
import type { Actions, PageServerLoad } from './$types';

function formId(form: FormData): string {
	const v = form.get('id');
	return typeof v === 'string' ? v : '';
}

export const load: PageServerLoad = ({ locals, depends, url }) => {
	depends('live:todos');
	const me = requirePerson(locals);
	const { lists, created } = ensureDefaultList(db);
	if (created) publish({ topic: 'todos', personId: me.id });
	const today = todayInBerlin();
	return {
		lists,
		// Am Familiengerät ist nichts „meins“: dort alle offenen Todos.
		todos: locals.device ? allTodos(db, today) : myTodos(db, me.id, today),
		// `?bearbeiten` schaltet Umbenennen, Löschen und Sortieren per ↑↓ ein.
		editing: url.searchParams.has('bearbeiten')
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

	/** Ziehen und Ablegen: alle Listen-IDs in neuer Reihenfolge (Feld `order`, mehrfach). */
	reorderLists: async ({ request, locals }) => {
		const me = requirePerson(locals);
		const ids = (await request.formData()).getAll('order').filter((v) => typeof v === 'string');
		if (reorderLists(db, ids)) publish({ topic: 'todos', personId: me.id });
	},

	renameList: async ({ request, locals }) => {
		const me = requirePerson(locals);
		const form = await request.formData();
		const id = formId(form);
		if (!getList(db, id)) error(404, 'Liste nicht gefunden.');
		const { name, error: nameError } = parseListName(form);
		if (nameError) return fail(400, { rename: { id, name, error: nameError } });
		renameList(db, id, name);
		publish({ topic: 'todos', listId: id, personId: me.id });
		return { renamed: id };
	},

	deleteList: async ({ request, locals }) => {
		const me = requirePerson(locals);
		const id = formId(await request.formData());
		if (!getList(db, id)) error(404, 'Liste nicht gefunden.');
		deleteList(db, id);
		publish({ topic: 'todos', listId: id, personId: me.id });
		return { deleted: true };
	},

	toggle: toggleAction
};

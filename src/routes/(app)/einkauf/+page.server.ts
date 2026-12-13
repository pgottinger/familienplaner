import { fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import {
	createList,
	deleteList,
	ensureDefaultList,
	formText,
	listLists,
	moveList,
	parseListName,
	renameList,
	reorderLists
} from '#lib/server/shopping/index.ts';
import { notify, requireList, requirePerson } from './shared.server.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ url, depends, locals }) => {
	depends('live:shopping');
	const { lists, created } = ensureDefaultList(db);
	if (created && locals.person) notify(locals.person);

	// Der Tab „Einkauf“ zeigt immer zuerst alle Listen (Wunsch der Familie).
	// `?bearbeiten` schaltet Umbenennen, Löschen und Sortieren ein.
	return { lists, editing: url.searchParams.has('bearbeiten') };
};

export const actions: Actions = {
	create: async ({ request, locals }) => {
		const me = requirePerson(locals);
		const form = await request.formData();
		const { values, errors } = parseListName(form);
		if (errors.name) return fail(400, { create: { values, errors } });
		const list = createList(db, values.name);
		notify(me, list.id);
		redirect(303, `/einkauf/${list.id}`);
	},

	rename: async ({ request, locals }) => {
		const me = requirePerson(locals);
		const form = await request.formData();
		const id = formText(form, 'id');
		requireList(id);
		const { values, errors } = parseListName(form);
		if (errors.name) return fail(400, { rename: { id, values, errors } });
		renameList(db, id, values.name);
		notify(me, id);
		return { renamed: id };
	},

	move: async ({ request, locals }) => {
		const me = requirePerson(locals);
		const form = await request.formData();
		const id = formText(form, 'id');
		requireList(id);
		if (moveList(db, id, formText(form, 'dir') === 'up' ? 'up' : 'down')) notify(me, id);
	},

	/** Ziehen und Ablegen: alle IDs in neuer Reihenfolge (Feld `order`, mehrfach). */
	reorder: async ({ request, locals }) => {
		const me = requirePerson(locals);
		const ids = (await request.formData()).getAll('order').filter((v) => typeof v === 'string');
		if (reorderLists(db, ids)) notify(me);
	},

	delete: async ({ request, locals }) => {
		const me = requirePerson(locals);
		const form = await request.formData();
		const id = formText(form, 'id');
		requireList(id);
		if (listLists(db).length <= 1) {
			return fail(400, { deleteError: 'Die letzte Liste kann nicht gelöscht werden.' });
		}
		deleteList(db, id);
		notify(me, id);
		return { deleted: true };
	}
};

import { fail } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { actingPersonId } from '#lib/server/auth/index.ts';
import { publish } from '#lib/server/events.ts';
import {
	addItem,
	clearDone,
	deleteItemWithUndo,
	listItems,
	listPersonRefs,
	parseItemFields,
	restoreItem,
	todayInBerlin
} from '#lib/server/todos/index.ts';
import { detachTodoAttachments, reattachTodoAttachments } from '#lib/server/attachments/index.ts';
import { findItem, findList, requirePerson, toggleAction } from '../shared.server.ts';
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
		addItem(db, list.id, values, actingPersonId(locals));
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
		// Fotos (Issue #67) erst lösen, damit „Rückgängig“ sie zurückholen kann.
		const deleted = db.transaction((tx) => {
			const attachmentIds = detachTodoAttachments(tx, item.id);
			const row = deleteItemWithUndo(tx, item.id);
			return row ? { ...row, attachmentIds } : undefined;
		});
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
		db.transaction((tx) => {
			const id = restoreItem(
				tx,
				list.id,
				values,
				{ position: Number.isFinite(position) ? position : null, done: form.get('done') === '1' },
				actingPersonId(locals)
			);
			const attachmentIds = form.getAll('attachmentId').filter((v) => typeof v === 'string');
			reattachTodoAttachments(tx, id, attachmentIds);
		});
		publish({ topic: 'todos', listId: list.id, personId: me.id });
		return { restored: true };
	},

	clearDone: ({ params, locals }) => {
		const me = requirePerson(locals);
		const list = findList(params.id);
		clearDone(db, list.id);
		publish({ topic: 'todos', listId: list.id, personId: me.id });
		return { cleared: true };
	}
};

import { fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { publish } from '#lib/server/events.ts';
import {
	getItem,
	getList,
	listLists,
	moveItem,
	parseItemFields,
	updateItem
} from '#lib/server/todos/index.ts';
import { actingPersonId, listPersonRefs } from '#lib/server/auth/index.ts';
import { notifyAssigned } from '#lib/server/push/index.ts';
import { todayInBerlin } from '#lib/dates.ts';
import {
	MAX_PER_TARGET,
	getRetentionDays,
	listAttachments
} from '#lib/server/attachments/index.ts';
import { attachmentActions } from '../../../attachment-actions.server.ts';
import { findItem, findList, requirePerson, toggleAction } from '../../shared.server.ts';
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
		persons: listPersonRefs(db),
		attachments: listAttachments(db, { kind: 'todo', id: row.id }, getRetentionDays(db)),
		retentionDays: getRetentionDays(db),
		maxAttachments: MAX_PER_TARGET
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
		const assigned = updateItem(db, item.id, values);
		notifyAssigned(item.id, assigned, actingPersonId(locals));
		if (target!.id !== list.id) moveItem(db, item.id, target!.id);
		publish({ topic: 'todos', listId: list.id, personId: me.id });
		if (target!.id !== list.id) publish({ topic: 'todos', listId: target!.id, personId: me.id });
		redirect(303, `/todos/${target!.id}`);
	},

	toggle: toggleAction,

	// Fotos (Issue #67): das Todo kommt aus der URL.
	...attachmentActions(({ params }) => {
		const list = findList(params.id!);
		return { kind: 'todo', id: findItem(params.itemId!, list.id).id };
	})
};

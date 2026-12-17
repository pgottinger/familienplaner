import { fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { actingPersonId } from '#lib/server/auth/index.ts';
import {
	addItem,
	addSuggestion,
	createList,
	deleteItemWithUndo,
	finishShopping,
	formFlag,
	formText,
	listArticleNames,
	listItems,
	listLists,
	listOtherRecurring,
	listSuggestions,
	moveItem,
	parseItemFields,
	parseAmount,
	parseListName,
	reorderItem,
	restoreItem,
	setChecked,
	updateItem,
	type CatalogEntry
} from '#lib/server/shopping/index.ts';
import { notify, rememberList, requireList, requirePerson } from '../shared.server.ts';
import type { Actions, PageServerLoad } from './$types';

function toSuggestion(a: CatalogEntry) {
	return { id: a.id, name: a.name, quantity: a.defaultQuantity, status: a.status };
}

export const load: PageServerLoad = ({ params, url, depends, cookies }) => {
	depends('live:shopping');
	const list = requireList(params.id);
	rememberList(cookies, list.id);
	const now = new Date();
	return {
		/** Serverzeit des Stands – der Offline-Speicher nimmt jeweils den neueren. */
		loadedAt: now.getTime(),
		list: { id: list.id, name: list.name },
		items: listItems(db, list.id).map((i) => ({
			id: i.id,
			name: i.name,
			quantity: i.quantity,
			checkedAt: i.checkedAt?.getTime() ?? null
		})),
		suggestions: listSuggestions(db, list.id, now).map(toSuggestion),
		otherRecurring: listOtherRecurring(db, list.id, now).map(toSuggestion),
		articleNames: listArticleNames(db),
		lists: listLists(db),
		editing: url.searchParams.has('bearbeiten'),
		creatingList: url.searchParams.has('neu')
	};
};

export const actions: Actions = {
	createList: async ({ request, locals }) => {
		const me = requirePerson(locals);
		const { values, errors } = parseListName(await request.formData());
		if (errors.name) return fail(400, { createList: { values, errors } });
		const created = createList(db, values.name);
		notify(me, created.id);
		redirect(303, `/einkauf/${created.id}`);
	},

	add: async ({ request, params, locals }) => {
		const me = requirePerson(locals);
		const list = requireList(params.id);
		const form = await request.formData();
		const { values, errors } = parseItemFields(form);
		if (Object.keys(errors).length > 0) return fail(400, { add: { values, errors } });
		const { item, duplicate } = addItem(db, {
			listId: list.id,
			...values,
			personId: actingPersonId(locals)
		});
		notify(me, list.id);
		return { added: { name: item.name, duplicate } };
	},

	check: async ({ request, params, locals }) => {
		const me = requirePerson(locals);
		const list = requireList(params.id);
		const form = await request.formData();
		const ok = setChecked(
			db,
			list.id,
			formText(form, 'id'),
			formFlag(form, 'checked'),
			actingPersonId(locals)
		);
		// Eintrag schon weg (z. B. von anderer Person gelöscht): einfach neu laden.
		if (ok) notify(me, list.id);
	},

	suggest: async ({ request, params, locals }) => {
		const me = requirePerson(locals);
		const list = requireList(params.id);
		const form = await request.formData();
		// Am Familiengerät ohne Auswahl ohne Person speichern (die Platzhalter-ID ist keine Person).
		const added = addSuggestion(db, list.id, formText(form, 'articleId'), actingPersonId(locals));
		if (added) notify(me, list.id);
	},

	move: async ({ request, params, locals }) => {
		const me = requirePerson(locals);
		const list = requireList(params.id);
		const form = await request.formData();
		const dir = formText(form, 'dir') === 'up' ? 'up' : 'down';
		if (moveItem(db, list.id, formText(form, 'id'), dir)) notify(me, list.id);
	},

	/** Ziehen und Ablegen: Eintrag vor `beforeId` setzen (leer = ans Ende der offenen). */
	reorder: async ({ request, params, locals }) => {
		const me = requirePerson(locals);
		const list = requireList(params.id);
		const form = await request.formData();
		const beforeId = formText(form, 'beforeId') || null;
		if (reorderItem(db, list.id, formText(form, 'id'), beforeId)) notify(me, list.id);
	},

	/** Name und Menge direkt in der Liste ändern. */
	update: async ({ request, params, locals }) => {
		const me = requirePerson(locals);
		const list = requireList(params.id);
		const form = await request.formData();
		const id = formText(form, 'id');
		const { values, errors } = parseItemFields(form);
		if (Object.keys(errors).length > 0) return fail(400, { update: { id, values, errors } });
		if (updateItem(db, list.id, id, values)) notify(me, list.id);
		return { updated: id };
	},

	delete: async ({ request, params, locals }) => {
		const me = requirePerson(locals);
		const list = requireList(params.id);
		const form = await request.formData();
		const deleted = deleteItemWithUndo(db, list.id, formText(form, 'id'));
		if (deleted !== undefined) notify(me, list.id);
		// Für „Rückgängig“: Name, Menge und Nachbar (nur bei offenen Einträgen).
		if (deleted) return { deleted };
	},

	/** „Rückgängig“ nach dem Löschen: Artikel wieder an seiner alten Stelle eintragen. */
	restore: async ({ request, params, locals }) => {
		const me = requirePerson(locals);
		const list = requireList(params.id);
		const form = await request.formData();
		const { values, errors } = parseItemFields(form);
		if (Object.keys(errors).length > 0) return fail(400, { add: { values, errors } });
		restoreItem(
			db,
			list.id,
			{ ...values, beforeId: formText(form, 'beforeId') || null },
			actingPersonId(locals)
		);
		notify(me, list.id);
		return { restored: values.name };
	},

	finish: async ({ params, locals, request }) => {
		const me = requirePerson(locals);
		const list = requireList(params.id);
		const raw = formText(await request.formData(), 'amount');
		const amountCents = parseAmount(raw);
		if (amountCents === undefined) {
			return fail(400, { finish: { amount: raw, error: 'Bitte einen Betrag wie 42,50 angeben.' } });
		}
		const removed = finishShopping(db, list.id, me.id, new Date(), amountCents);
		if (removed > 0) notify(me, list.id);
		return { finished: removed, amountCents: removed > 0 ? amountCents : null };
	}
};

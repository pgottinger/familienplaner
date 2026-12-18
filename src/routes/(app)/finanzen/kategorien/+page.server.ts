import { fail } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import {
	categoryUsage,
	createCategory,
	deleteCategory,
	listCategories,
	parseCategoryForm,
	reorderCategory,
	updateCategory
} from '#lib/server/finance/index.ts';
import { formId, notifyFinance, requireFinance } from '../shared.server.ts';
import type { Actions, PageServerLoad } from './$types';

/** Kategorien = Blöcke des Plans mit Kaskadenstufe (E-9, AN-4). */
export const load: PageServerLoad = (event) => {
	requireFinance(event);
	event.depends('live:finance');
	const usage = categoryUsage(db);
	return {
		categories: listCategories(db).map((c) => ({
			id: c.id,
			label: c.name,
			stage: c.stage,
			items: usage.get(c.id) ?? 0
		}))
	};
};

export const actions: Actions = {
	create: async (event) => {
		const actor = requireFinance(event);
		const { values, fields, errors } = parseCategoryForm(await event.request.formData());
		if (!fields) return fail(400, { create: { values, errors } });
		const result = createCategory(db, fields, actor);
		if (!result.ok) return fail(409, { create: { values, errors: { name: result.error } } });
		notifyFinance();
		return { saved: `„${fields.name}“ angelegt.` };
	},
	update: async (event) => {
		const actor = requireFinance(event);
		const form = await event.request.formData();
		const id = formId(form, 'id') ?? '';
		const { fields, errors } = parseCategoryForm(form);
		if (!fields) return fail(400, { update: { id, errors } });
		const result = updateCategory(db, id, fields, actor);
		if (!result.ok) return fail(409, { update: { id, errors: { name: result.error } } });
		notifyFinance();
		return { saved: 'Gespeichert.' };
	},
	delete: async (event) => {
		const actor = requireFinance(event);
		const result = deleteCategory(db, formId(await event.request.formData(), 'id') ?? '', actor);
		if (!result.ok) return fail(409, { deleteError: result.error });
		notifyFinance();
	},
	reorder: async (event) => {
		const actor = requireFinance(event);
		const form = await event.request.formData();
		const id = formId(form, 'id');
		if (id && reorderCategory(db, id, formId(form, 'beforeId'), formId(form, 'afterId'), actor)) {
			notifyFinance();
		}
	}
};

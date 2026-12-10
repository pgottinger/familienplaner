import { fail } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import {
	listCatalog,
	listLists,
	parseArticleFields,
	pickStartList,
	saveRecurringArticle
} from '#lib/server/shopping/index.ts';
import { checkListChoice, lastListId, notify, requirePerson } from '../shared.server.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ depends, cookies }) => {
	depends('live:shopping');
	const catalog = listCatalog(db).map((a) => ({
		id: a.id,
		name: a.name,
		defaultQuantity: a.defaultQuantity,
		recurring: a.recurring,
		intervalDays: a.intervalDays,
		listId: a.listId,
		daysSince: a.daysSince,
		suggested: a.suggested,
		status: a.status,
		onList: a.onList
	}));
	const lists = listLists(db).map((l) => ({ id: l.id, name: l.name }));
	return {
		lists,
		// Standard beim Anlegen: die zuletzt auf diesem Gerät benutzte Liste.
		defaultListId: pickStartList(lists, lastListId(cookies)) ?? '',
		recurring: catalog.filter((a) => a.recurring),
		others: catalog.filter((a) => !a.recurring)
	};
};

export const actions: Actions = {
	create: async ({ request, locals }) => {
		const me = requirePerson(locals);
		const { values, raw, errors } = parseArticleFields(await request.formData(), 'create');
		const listError = checkListChoice(values.listId);
		if (listError) errors.listId = listError;
		if (Object.keys(errors).length > 0) {
			return fail(400, {
				create: { values: { ...values, intervalDays: raw.intervalDays }, errors }
			});
		}
		const saved = saveRecurringArticle(db, {
			name: values.name,
			defaultQuantity: values.defaultQuantity,
			intervalDays: values.intervalDays!,
			listId: values.listId
		});
		notify(me);
		return { created: saved.name };
	}
};

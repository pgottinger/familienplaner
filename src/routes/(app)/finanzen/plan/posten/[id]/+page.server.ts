import { error, fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import {
	getItem,
	getVersion,
	itemValues,
	parseItemForm,
	readItemValues,
	updateItem
} from '#lib/server/finance/index.ts';
import { planBlockHash, planQuery } from '#lib/finance/plan-links.ts';
import { isUuid } from '#lib/server/finance/parse.ts';
import { itemFormOptions, notifyFinance, requireFinance } from '../../../shared.server.ts';
import type { Actions, PageServerLoad } from './$types';

function loadItem(id: string) {
	const item = isUuid(id) ? getItem(db, id) : null;
	if (!item) error(404, 'Posten nicht gefunden');
	return item;
}

/** Posten bearbeiten (US-4, Bild 5). Löschen sendet an die Action des Plans (Rückgängig dort). */
export const load: PageServerLoad = (event) => {
	requireFinance(event);
	event.depends('live:finance');
	const item = loadItem(event.params.id);
	const version = getVersion(db, item.planId)!;
	return {
		id: item.id,
		version: { id: version.id, name: version.name, locked: version.state.locked },
		values: itemValues(item),
		...itemFormOptions(item.legs.map((l) => l.accountId))
	};
};

export const actions: Actions = {
	default: async (event) => {
		const actor = requireFinance(event);
		const item = loadItem(event.params.id);
		const values = readItemValues(await event.request.formData());
		const options = itemFormOptions(item.legs.map((l) => l.accountId));
		const { fields, errors } = parseItemForm(
			values,
			options.categories.map((c) => c.id),
			options.accounts.map((a) => a.id),
			options.loans.map((l) => l.id)
		);
		if (!fields) return fail(400, { values, errors });
		const result = updateItem(db, item.id, fields, actor);
		if (!result.ok) return fail(409, { values, errors: { form: result.error } });
		notifyFinance();
		const from = event.url.searchParams;
		redirect(
			303,
			`/finanzen/plan${planQuery(item.planId, from)}${planBlockHash(from, fields.categoryId)}`
		);
	}
};

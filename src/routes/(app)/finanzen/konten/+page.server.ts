import { db } from '#lib/server/db/index.ts';
import { loadSavings, reorderAccount } from '#lib/server/finance/index.ts';
import { ACCOUNT_KIND_LABELS } from '#lib/finance/accounts.ts';
import { formId, notifyFinance, ownerOptions, requireFinance } from '../shared.server.ts';
import type { Actions, PageServerLoad } from './$types';

/**
 * Konten (US-3, Stufe 2): Reihenfolge = Spalten des Plans, archivierte darunter; je Konto
 * der letzte Stand und die Abweichung zum Soll.
 */
export const load: PageServerLoad = (event) => {
	requireFinance(event);
	event.depends('live:finance');
	const owners = new Map(ownerOptions().map((p) => [p.id, p.name]));
	const accounts = loadSavings(db).map(({ account: a, latest, deviation }) => ({
		id: a.id,
		label: a.name,
		kind: ACCOUNT_KIND_LABELS[a.kind],
		bank: a.bank,
		owner: a.ownerPersonId ? (owners.get(a.ownerPersonId) ?? '') : 'gemeinsam',
		isMain: a.isMain,
		liquidity: a.liquidity,
		archived: !!a.archivedAt,
		latest: latest && { month: latest.month, cents: latest.balanceCents },
		deviation
	}));
	return {
		active: accounts.filter((a) => !a.archived),
		archived: accounts.filter((a) => a.archived)
	};
};

export const actions: Actions = {
	reorder: async (event) => {
		const actor = requireFinance(event);
		const form = await event.request.formData();
		const id = formId(form, 'id');
		if (id && reorderAccount(db, id, formId(form, 'beforeId'), formId(form, 'afterId'), actor)) {
			notifyFinance();
		}
	}
};

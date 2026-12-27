import { error, fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import {
	getAccount,
	getDeposit,
	parseDepositForm,
	updateDeposit
} from '#lib/server/finance/index.ts';
import { isUuid } from '#lib/server/finance/parse.ts';
import { euroInput } from '#lib/finance/money.ts';
import { notifyFinance, requireFinance } from '../../../../../shared.server.ts';
import type { Actions, PageServerLoad } from './$types';

function findDeposit(id: string, depositId: string) {
	const a = isUuid(id) ? getAccount(db, id) : null;
	const d = a && isUuid(depositId) ? getDeposit(db, depositId) : null;
	if (!a || !d || d.accountId !== a.id) error(404, 'Einmalzahlung nicht gefunden');
	return { a, d };
}

/** Einmalzahlung bearbeiten; Löschen sendet an die Sparplan-Seite (Rückgängig dort). */
export const load: PageServerLoad = (event) => {
	requireFinance(event);
	event.depends('live:finance');
	const { a, d } = findDeposit(event.params.id, event.params.zid);
	return {
		account: { id: a.id, name: a.name },
		id: d.id,
		values: {
			month: d.month,
			every: String(d.everyMonths),
			toMonth: d.toMonth ?? '',
			amount: euroInput(d.amountCents),
			comment: d.comment,
			loaded: String(d.updatedAt.getTime())
		}
	};
};

export const actions: Actions = {
	save: async (event) => {
		const actor = requireFinance(event);
		const { a, d } = findDeposit(event.params.id, event.params.zid);
		const { values, fields, loadedAt, errors } = parseDepositForm(await event.request.formData());
		if (!fields) return fail(400, { values, errors });
		const result = updateDeposit(db, d.id, fields, loadedAt, actor);
		if (!result.ok) return fail(409, { values, errors: { form: result.error } });
		notifyFinance();
		redirect(303, `/finanzen/konten/${a.id}/sparplan`);
	}
};

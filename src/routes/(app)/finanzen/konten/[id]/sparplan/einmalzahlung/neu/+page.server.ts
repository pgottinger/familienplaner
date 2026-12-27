import { error, fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { createDeposit, getAccount, parseDepositForm } from '#lib/server/finance/index.ts';
import { isUuid } from '#lib/server/finance/parse.ts';
import { monthOfDate } from '#lib/finance/months.ts';
import { notifyFinance, requireFinance } from '../../../../../shared.server.ts';
import type { Actions, PageServerLoad } from './$types';

function depot(id: string) {
	const a = isUuid(id) ? getAccount(db, id) : null;
	if (!a || a.kind !== 'depot') error(404, 'Depot nicht gefunden');
	return a;
}

/** Neue Einmalzahlung in ein Depot, vorbelegt mit dem laufenden Monat. */
export const load: PageServerLoad = (event) => {
	requireFinance(event);
	const a = depot(event.params.id);
	return {
		account: { id: a.id, name: a.name },
		values: {
			month: monthOfDate(new Date()),
			every: '0',
			toMonth: '',
			amount: '',
			comment: '',
			loaded: ''
		}
	};
};

export const actions: Actions = {
	save: async (event) => {
		const actor = requireFinance(event);
		const a = depot(event.params.id);
		const { values, fields, errors } = parseDepositForm(await event.request.formData());
		if (!fields) return fail(400, { values, errors });
		const result = createDeposit(db, a.id, fields, actor);
		if (!result.ok) return fail(409, { values, errors: { form: result.error } });
		notifyFinance();
		redirect(303, `/finanzen/konten/${a.id}/sparplan`);
	}
};

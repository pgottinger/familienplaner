import { fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { createSpecial, parseSpecialForm } from '#lib/server/finance/index.ts';
import { addMonths, monthOfDate } from '#lib/finance/months.ts';
import { notifyFinance, requireFinance } from '../../../../shared.server.ts';
import { loanOr404 } from '../../../loans.server.ts';
import type { Actions, PageServerLoad } from './$types';

/** Neue Sondertilgung (US-14). */
export const load: PageServerLoad = (event) => {
	requireFinance(event);
	const loan = loanOr404(event.params.id);
	return {
		loan: { id: loan.id, name: loan.name },
		values: {
			kind: 'monthly',
			amount: '',
			fromMonth: addMonths(monthOfDate(new Date()), 1),
			toMonth: '',
			month: '',
			comment: '',
			loaded: ''
		}
	};
};

export const actions: Actions = {
	save: async (event) => {
		const actor = requireFinance(event);
		const loan = loanOr404(event.params.id);
		const { values, fields, errors } = parseSpecialForm(await event.request.formData());
		if (!fields) return fail(400, { values, errors });
		const result = createSpecial(db, loan.id, fields, actor);
		if (!result.ok) {
			return fail(409, { values, errors: { [result.field ?? 'form']: result.error } });
		}
		notifyFinance();
		redirect(303, `/finanzen/kredite/${loan.id}/sondertilgungen`);
	}
};

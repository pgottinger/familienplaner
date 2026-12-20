import { error, fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { getSpecial, parseSpecialForm, updateSpecial } from '#lib/server/finance/index.ts';
import { isUuid } from '#lib/server/finance/parse.ts';
import { euroInput } from '#lib/finance/money.ts';
import { notifyFinance, requireFinance } from '../../../../shared.server.ts';
import { deletePart, loanOr404 } from '../../../loans.server.ts';
import type { Actions, PageServerLoad } from './$types';

function find(id: string, childId: string) {
	const loan = loanOr404(id);
	const x = isUuid(childId) ? getSpecial(db, childId) : null;
	if (!x || x.loanId !== loan.id) error(404, 'Sondertilgung nicht gefunden');
	return { loan, x };
}

/** Sondertilgung bearbeiten (US-14); Löschen leitet zur Liste (Rückgängig dort). */
export const load: PageServerLoad = (event) => {
	requireFinance(event);
	event.depends('live:finance');
	const { loan, x } = find(event.params.id, event.params.sid);
	return {
		loan: { id: loan.id, name: loan.name },
		id: x.id,
		values: {
			kind: x.kind,
			amount: euroInput(x.amountCents),
			fromMonth: x.fromMonth,
			toMonth: x.toMonth ?? '',
			month: x.month === null ? '' : String(x.month),
			comment: x.comment,
			loaded: String(x.updatedAt.getTime())
		}
	};
};

export const actions: Actions = {
	delete: (event) => {
		requireFinance(event);
		const { x } = find(event.params.id, event.params.sid);
		return deletePart(event, 'loan_special', x.id);
	},
	save: async (event) => {
		const actor = requireFinance(event);
		const { loan, x } = find(event.params.id, event.params.sid);
		const { values, fields, loadedAt, errors } = parseSpecialForm(await event.request.formData());
		if (!fields) return fail(400, { values, errors });
		const result = updateSpecial(db, x.id, fields, loadedAt, actor);
		if (!result.ok) {
			return fail(409, { values, errors: { [result.field ?? 'form']: result.error } });
		}
		notifyFinance();
		redirect(303, `/finanzen/kredite/${loan.id}/sondertilgungen`);
	}
};

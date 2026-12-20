import { error, fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { getActual, parseActualForm, updateActual } from '#lib/server/finance/index.ts';
import { isUuid } from '#lib/server/finance/parse.ts';
import { euroInput } from '#lib/finance/money.ts';
import { notifyFinance, requireFinance } from '../../../../shared.server.ts';
import { deletePart, loanOr404 } from '../../../loans.server.ts';
import type { Actions, PageServerLoad } from './$types';

function find(id: string, childId: string) {
	const loan = loanOr404(id);
	const x = isUuid(childId) ? getActual(db, childId) : null;
	if (!x || x.loanId !== loan.id) error(404, 'Restschuld nicht gefunden');
	return { loan, x };
}

/** Restschuld bearbeiten (US-15); Löschen leitet zur Liste (Rückgängig dort). */
export const load: PageServerLoad = (event) => {
	requireFinance(event);
	event.depends('live:finance');
	const { loan, x } = find(event.params.id, event.params.aid);
	return {
		loan: { id: loan.id, name: loan.name },
		id: x.id,
		values: {
			date: x.date,
			residual: euroInput(x.residualCents),
			comment: x.comment,
			loaded: String(x.updatedAt.getTime())
		}
	};
};

export const actions: Actions = {
	delete: (event) => {
		requireFinance(event);
		const { x } = find(event.params.id, event.params.aid);
		return deletePart(event, 'loan_actual', x.id);
	},
	save: async (event) => {
		const actor = requireFinance(event);
		const { loan, x } = find(event.params.id, event.params.aid);
		const { values, fields, loadedAt, errors } = parseActualForm(await event.request.formData());
		if (!fields) return fail(400, { values, errors });
		const result = updateActual(db, x.id, fields, loadedAt, actor);
		if (!result.ok) {
			return fail(409, { values, errors: { [result.field ?? 'form']: result.error } });
		}
		notifyFinance();
		redirect(303, `/finanzen/kredite/${loan.id}/bank`);
	}
};

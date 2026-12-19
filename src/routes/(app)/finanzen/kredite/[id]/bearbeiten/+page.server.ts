import { fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { deleteLoan, loanUsage, parseLoanForm, updateLoan } from '#lib/server/finance/index.ts';
import { formId, notifyFinance, requireFinance } from '../../../shared.server.ts';
import { accountOptions, loanOr404, loanValues, loanErrorField } from '../../loans.server.ts';
import type { Actions, PageServerLoad } from './$types';

/** Kredit bearbeiten oder mit Rückfrage löschen (US-12, US-21). */
export const load: PageServerLoad = (event) => {
	requireFinance(event);
	event.depends('live:finance');
	const loan = loanOr404(event.params.id);
	return {
		id: loan.id,
		values: loanValues(loan),
		accounts: accountOptions(loan.accountId),
		usage: loanUsage(db, loan.id)
	};
};

export const actions: Actions = {
	save: async (event) => {
		const actor = requireFinance(event);
		const loan = loanOr404(event.params.id);
		const accounts = accountOptions(loan.accountId);
		const { values, fields, loadedAt, errors } = parseLoanForm(
			await event.request.formData(),
			accounts.map((a) => a.id)
		);
		if (!fields) return fail(400, { values, errors });
		const result = updateLoan(db, loan.id, fields, loadedAt, actor);
		if (!result.ok) {
			return fail(409, {
				values,
				errors: { [loanErrorField(result.field, values)]: result.error }
			});
		}
		notifyFinance();
		redirect(303, `/finanzen/kredite/${loan.id}`);
	},
	delete: async (event) => {
		const actor = requireFinance(event);
		const loan = loanOr404(event.params.id);
		const loaded = Number(formId(await event.request.formData(), 'loaded') ?? '');
		const result = deleteLoan(
			db,
			loan.id,
			Number.isSafeInteger(loaded) && loaded > 0 ? loaded : null,
			actor
		);
		if (!result.ok) return fail(409, { deleteError: result.error });
		notifyFinance();
		redirect(303, '/finanzen/kredite');
	}
};

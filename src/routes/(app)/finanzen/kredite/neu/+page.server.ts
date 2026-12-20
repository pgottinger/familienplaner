import { fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { createLoan, parseLoanForm, type LoanValues } from '#lib/server/finance/index.ts';
import { addMonths, monthOfDate } from '#lib/finance/months.ts';
import { notifyFinance, requireFinance } from '../../shared.server.ts';
import { accountOptions, loanErrorField } from '../loans.server.ts';
import type { Actions, PageServerLoad } from './$types';

/** Kredit anlegen (US-12, Bild 10): Eckdaten aus dem Vertrag der Bank. */
export const load: PageServerLoad = (event) => {
	requireFinance(event);
	const values: LoanValues = {
		name: '',
		bank: '',
		accountId: '',
		principal: '',
		disbursedOn: '',
		firstPaymentMonth: addMonths(monthOfDate(new Date()), 1),
		ratePct: '',
		paymentMode: 'rate',
		payment: '',
		repaymentPct: '',
		fixedUntil: '',
		specialLimitPct: '',
		convention: 'monthly_30_360',
		description: '',
		loaded: ''
	};
	return { values, accounts: accountOptions() };
};

export const actions: Actions = {
	save: async (event) => {
		const actor = requireFinance(event);
		const accounts = accountOptions();
		const { values, fields, errors } = parseLoanForm(
			await event.request.formData(),
			accounts.map((a) => a.id)
		);
		if (!fields) return fail(400, { values, errors });
		const result = createLoan(db, fields, actor);
		if (!result.ok) {
			return fail(409, {
				values,
				errors: { [loanErrorField(result.field, values)]: result.error }
			});
		}
		notifyFinance();
		redirect(303, `/finanzen/kredite/${result.id}`);
	}
};

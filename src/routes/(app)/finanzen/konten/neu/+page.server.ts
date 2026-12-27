import { fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { createAccount, listAccounts, parseAccountForm } from '#lib/server/finance/index.ts';
import { notifyFinance, ownerOptions, requireFinance } from '../../shared.server.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = (event) => {
	requireFinance(event);
	const first = listAccounts(db).length === 0;
	return {
		persons: ownerOptions(),
		values: {
			name: '',
			kind: 'giro',
			bank: '',
			ownerPersonId: '',
			powerOfAttorney: '',
			description: '',
			isMain: first,
			liquidity: first,
			cycleStartDay: '1',
			startBalance: '',
			// Startstand des Verlaufs aus dem letzten Monatsstand, solange es einen gibt (US-22).
			startFromBalance: true,
			buffer: '',
			taxAllowance: '',
			partialExemption: '3000',
			churchTax: '0',
			vlStart: '',
			vlAvailable: ''
		}
	};
};

export const actions: Actions = {
	save: async (event) => {
		const actor = requireFinance(event);
		const persons = ownerOptions();
		const form = await event.request.formData();
		const { values, fields, errors } = parseAccountForm(
			form,
			persons.map((p) => p.id)
		);
		if (!fields) return fail(400, { values, errors });
		const result = createAccount(db, fields, actor, undefined, {
			liquidityChosen: form.get('liquidityChosen') === '1'
		});
		if (!result.ok) return fail(409, { values, errors: { form: result.error } });
		notifyFinance();
		redirect(303, '/finanzen/konten');
	}
};

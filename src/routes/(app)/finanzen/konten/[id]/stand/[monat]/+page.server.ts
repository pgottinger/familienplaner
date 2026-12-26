import { error, fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import {
	BALANCE_CLEARED,
	entryMonthError,
	getAccount,
	getBalance,
	listSections,
	planSections,
	loadInflows,
	parseBalanceForm,
	saveBalances
} from '#lib/server/finance/index.ts';
import { isUuid } from '#lib/server/finance/parse.ts';
import { euroInput } from '#lib/finance/money.ts';
import { addMonths, isMonth } from '#lib/finance/months.ts';
import { targetAt, targetCurve } from '#lib/finance/savings.ts';
import { notifyFinance, requireFinance } from '../../../../shared.server.ts';
import type { Actions, PageServerLoad } from './$types';

function target(id: string, month: string) {
	const a = isUuid(id) ? getAccount(db, id) : null;
	if (!a || !isMonth(month)) error(404, 'Monat nicht gefunden');
	// Laufender Monat erst ab dem 25., künftige nie (E2).
	const monthError = entryMonthError(month, new Date());
	if (monthError) error(404, monthError);
	return a;
}

/** Stand eines Monats bearbeiten, anlegen (Lücke füllen) oder löschen (US-9, US-21). */
export const load: PageServerLoad = (event) => {
	requireFinance(event);
	event.depends('live:finance');
	const a = target(event.params.id, event.params.monat);
	const month = event.params.monat;
	const b = getBalance(db, a.id, month);
	const prev = getBalance(db, a.id, addMonths(month, -1));
	const inflows = loadInflows(db, new Date()).get(a.id);
	const soll = targetAt(
		targetCurve(planSections(a, listSections(db, a.id)), month, inflows),
		month
	);
	return {
		account: { id: a.id, name: a.name },
		month,
		exists: !!b,
		previous: prev?.balanceCents ?? null,
		soll,
		updated: b && { by: b.updatedByName, at: b.updatedAt },
		values: {
			accountId: a.id,
			balance: b ? euroInput(b.balanceCents) : '',
			contribution: b?.contributionCents != null ? euroInput(b.contributionCents) : '',
			comment: b?.comment ?? '',
			loaded: b ? String(b.updatedAt.getTime()) : ''
		}
	};
};

export const actions: Actions = {
	default: async (event) => {
		const actor = requireFinance(event);
		const a = target(event.params.id, event.params.monat);
		const form = await event.request.formData();
		form.set('month', event.params.monat);
		const { values, rows, errors } = parseBalanceForm(form, [a.id]);
		const key = `balance-${a.id}`;
		if (errors[key] === BALANCE_CLEARED)
			errors[key] = 'Bitte einen Stand eingeben (Löschen geht unten).';
		if (!rows) return fail(400, { values: values[0], errors });
		if (rows.length === 0) {
			return fail(400, {
				values: values[0],
				errors: { [`balance-${a.id}`]: 'Bitte einen Stand eingeben (Löschen geht unten).' }
			});
		}
		const result = saveBalances(db, event.params.monat, rows, actor);
		if (!result.ok) return fail(409, { values: values[0], errors: { form: result.error } });
		notifyFinance();
		redirect(303, `/finanzen/konten/${a.id}`);
	}
};
